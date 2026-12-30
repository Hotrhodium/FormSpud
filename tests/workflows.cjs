const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const out = path.resolve('build/test');
fs.mkdirSync(out, { recursive: true });
const file = (name) => path.join(out, name);
const read = (name) => fs.readFileSync(file(name), 'utf8');
const local = (name) => pathToFileURL(path.resolve(name)).href;

async function test() {
  const errors = [],
    requests = [],
    received = [];
  let status = 201;
  const server = http.createServer(async (req, res) => {
    requests.push([req.method, req.url]);
    if (req.url === '/app' && req.method === 'GET') {
      res.setHeader('Content-Type', 'text/html');
      res.end(read('connected.html'));
      return;
    }
    if (req.url !== '/responses') {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({ body, headers: req.headers });
    if (status === 307) res.setHeader('Location', '/escaped');
    setTimeout(() => res.writeHead(status).end('not displayed'), 80);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + '/responses';
  const demoAnswers = [];
  const receiver = require('../examples/local-receiver.cjs')((data) => demoAnswers.push(data));
  await new Promise((r) => receiver.listen(0, '127.0.0.1', r));
  const demoOrigin = 'http://127.0.0.1:' + receiver.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: [
      '--no-sandbox',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    ],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1250, height: 810 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && ![origin, demoOrigin].includes(new URL(r.url()).origin))
        errors.push(r.url());
    });
    page.setDefaultTimeout(3200);
    const loc = (q) => page.locator(q);
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
    const act = (a) =>
      loc('[data-act="' + a + '"]:visible')
        .first()
        .click();
    const save = async (name, fn) => {
      const task = page.waitForEvent('download');
      await fn();
      await (await task).saveAs(file(name));
    };
    const studio = () => page.goto(local('dist/index.html'));
    const review = () => click('Review answers');
    const field = (name) => loc('[aria-label="' + name + '"]:visible');
    const open = async (name) => {
      const task = page.waitForEvent('filechooser');
      await act('open');
      await (await task).setFiles(file(name));
    };
    const answer = async () => {
      await field('Experience').selectOption('Good');
      await field('Comments').fill('More shade <b>please</b> & café');
    };
    const expected = {
      Feedback: [{ Experience: 'Good', Comments: 'More shade <b>please</b> & café', FollowUp: false }],
    };
    await studio();
    await act('use:visitor-survey');
    await save('survey.html', () => act('publish'));
    assert.match(read('survey.html'), /connect-src 'none'/);
    await page.goto(local(file('survey.html')));
    await review();
    assert.match(await loc('#toast').innerText(), /Experience/);
    await answer();
    await field('FollowUp').click();
    await review();
    assert.match(await loc('#toast').innerText(), /Email/);
    await field('Email').fill('hidden@example.org');
    await field('FollowUp').click();
    await review();
    assert.deepEqual(JSON.parse(await loc('dialog pre').innerText()), expected);
    assert.equal(await loc('dialog pre b').count(), 0);
    await save('answers.json', () => act('deliver'));
    assert.deepEqual(JSON.parse(read('answers.json')), expected);
    assert.equal(requests.length, 0);
    console.log('Survey required fields, conditional visibility, offline download passed');

    await studio();
    await act('use:visitor-survey');
    await act('section:Workflows');
    await click('Edit');
    const delivery = loc('dialog [name=delivery]');
    await delivery.selectOption('Webhook');
    const endpoint = loc('dialog [name=url]');
    for (const bad of [
      'http://example.org/upload',
      'https://key@example.org/',
      'https://*.example.org/',
      'https://example.org/a?key=bad',
      'https://example.org/#key',
      'https://example.org/a;script-src',
      'data:text/html,ok',
    ]) {
      await endpoint.fill(bad);
      await click('Save workflow');
      assert.match(await loc('dialog .error').innerText(), /HTTPS/);
    }
    await endpoint.fill(url);
    assert.ok(JSON.parse(await loc('.flow-editor pre').innerText()).Feedback);
    await click('Save workflow');
    await save('connected.json', () => act('save'));
    const project = JSON.parse(read('connected.json'));
    assert.deepEqual(project.workflows[0].delivery, { kind: 'Webhook', url });
    await studio();
    await open('connected.json');
    await loc('.project button').filter({ hasText: 'Visitor Survey' }).waitFor();
    await act('preview');
    await answer();
    await review();
    assert.match(await loc('.response-review').innerText(), /Nothing will be sent/);
    assert.equal(await loc('[data-act=deliver]').count(), 0);
    await click('Done');
    await act('html');
    assert.match(await loc('dialog').innerText(), /live destinations/);
    await click('Cancel');
    await act('back');
    await act('publish');
    assert.ok((await loc('dialog').innerText()).includes(url));
    await click('Cancel');
    await act('publish');
    await save('connected.html', () => click('Publish HTML'));
    assert.ok(read('connected.html').includes('connect-src ' + url + ';'));
    assert.deepEqual(requests, []);
    await page.goto(local(file('connected.html')));
    await answer();
    await review();
    await click('Cancel');
    assert.deepEqual(requests, []);
    await review();
    const payload = await loc('dialog pre').innerText();
    assert.deepEqual(JSON.parse(payload), expected);
    await page.evaluate(() => {
      const button = document.querySelector('[data-act=deliver]');
      button.click();
      button.click();
    });
    await page.getByText('Response accepted', { exact: true }).waitFor();
    assert.equal(received.length, 1);
    assert.equal(received[0].body, payload);
    assert.equal(received[0].headers['content-type'], 'application/json');
    assert.equal(received[0].headers.cookie, undefined);
    assert.equal(received[0].headers.referer, undefined);
    assert.equal(received[0].headers.origin, 'null');
    assert.ok(requests.some(([method]) => method === 'OPTIONS'));
    await click('Done');
    await save('connected-filled.html', () => act('html'));
    assert.ok(read('connected-filled.html').includes('connect-src ' + url + ';'));
    await page.goto(local(file('connected-filled.html')));
    await review();
    assert.equal(await loc('dialog pre').innerText(), payload);
    status = 503;
    await act('deliver');
    await page.getByText('Delivery unconfirmed').waitFor();
    assert.match(await loc('dialog').innerText(), /503/);
    await save('backup.json', () => act('localResponse'));
    assert.deepEqual(JSON.parse(read('backup.json')), expected);
    await click('Back to form');
    assert.equal(await field('Comments').inputValue(), expected.Feedback[0].Comments);
    assert.equal(received.length, 2);
    status = 307;
    await review();
    await act('deliver');
    await page.getByText('Delivery unconfirmed').waitFor();
    assert.equal(received.length, 3);
    assert.ok(!requests.some(([, path]) => path === '/escaped'));
    status = 200;
    await context.addCookies([{ name: 'existing', value: 'secret', url: origin }]);
    await page.goto(origin + '/app');
    await answer();
    await review();
    await act('deliver');
    await page.getByText('Response accepted', { exact: true }).waitFor();
    assert.equal(received.length, 4);
    assert.equal(received.at(-1).headers.cookie, undefined);
    assert.equal(received.at(-1).headers.referer, undefined);
    console.log(
      'Preview, publish review, CORS, confirmation, single POST, filled copy, failure recovery, redirect refusal and static hosting passed',
    );

    await studio();
    await act('use:house-estimator');
    await act('section:Workflows');
    await click('New workflow');
    await loc('dialog [name=name]').fill('Room totals');
    await click('Save workflow');
    assert.match(await loc('dialog .error').innerText(), /Select at least/);
    const kitchen = loc('.mapping details').filter({ hasText: 'Kitchen' });
    await kitchen.locator('summary').click();
    await kitchen.locator('label').filter({ hasText: 'SqrFt' }).click();
    await kitchen.getByLabel('Output name for SqrFt').fill('area');
    await click('Save workflow');
    await click('Add button');
    await loc('dialog .primary').click();
    await save('areas.json', () => act('save'));
    const areas = JSON.parse(read('areas.json'));
    assert.equal(areas.workflows[0].sources[0].fields.length, 1);
    await act('preview');
    await click('Rooms');
    await click('Add Room');
    await click('Kitchen');
    await click('House info');
    await click('Room totals');
    const rows = JSON.parse(await loc('dialog pre').innerText());
    assert.deepEqual(rows, { Kitchen: [{ area: 180 }, { area: 180 }] });
    await click('Cancel');
    await act('back');
    await click('Edit');
    await loc('[name=format]').selectOption('Text');
    await delivery.selectOption('Email');
    await loc('dialog [name=recipient]').fill('hello@example.org');
    await click('Save workflow');
    await act('preview');
    await click('Room totals');
    assert.match(await loc('dialog').innerText(), /hello@example.org/);
    assert.match(await loc('dialog pre').innerText(), /area: 180/);
    assert.equal(await loc('[data-act=deliver]').count(), 0);
    await save('email.txt', () => act('localResponse'));
    assert.match(read('email.txt'), /area: 180/);
    await click('Done');
    await act('back');
    await act('publish');
    await save('email.html', () => click('Publish HTML'));
    assert.match(read('email.html'), /connect-src 'none'/);
    await page.goto(local(file('email.html')));
    await click('Room totals');
    await page.getByRole('button', { name: 'Open email app' }).waitFor();
    assert.equal(
      await page.evaluate(() => emailDraft({ name: 'Test?' }, 'test@example.org', 'one&two\nthree')),
      'mailto:test@example.org?subject=Test%3F&body=one%26two%0Athree',
    );
    console.log(
      'New workflow, button placement, repeating computed values, custom output names, text and email draft review passed',
    );

    // Try the documented receiver with a renamed cell, an excluded field, and
    // an unused workflow. Neither the unused address nor the omitted values belong in the POST.
    await studio();
    const fixture = structuredClone(project);
    fixture.workflows[0].delivery.url = demoOrigin + '/responses';
    fixture.schemas[0].cells.find((c) => c.name === 'Comments').name = 'Note';
    fixture.workflows[0].sources[0].fields = fixture.workflows[0].sources[0].fields.filter(
      (f) => f.key !== 'Experience',
    );
    const extra = structuredClone(fixture.workflows[0]);
    extra.id = require('node:crypto').randomUUID();
    extra.name = 'Inactive';
    extra.delivery.url = 'https://unused.example.org/receiver';
    fixture.workflows.push(extra);
    fs.writeFileSync(file('renamed.json'), JSON.stringify(fixture));
    await open('renamed.json');
    await loc('.project button').filter({ hasText: 'Visitor Survey' }).waitFor();
    await act('section:Pages');
    await loc('.slot [title="Edit slot"]').last().click();
    assert.equal(await loc('dialog [name=kind]').inputValue(), 'Button');
    await loc('dialog [value=right]+span').click();
    await click('Save slot');
    await act('publish');
    assert.doesNotMatch(await loc('dialog').innerText(), /unused.example/);
    await save('receiver.html', () => click('Publish HTML'));
    await page.goto(local(file('receiver.html')));
    assert.equal(await page.evaluate(() => project.workflows.length), 1);
    await loc('[data-kind=Button][data-align=right]').waitFor();
    await field('Experience').selectOption('Good');
    await field('Note').fill('Local test');
    await review();
    await act('deliver');
    await page.getByText('Response accepted', { exact: true }).waitFor();
    assert.deepEqual(demoAnswers, [{ Feedback: [{ Comments: 'Local test', FollowUp: false }] }]);
    console.log(
      'Example receiver, slot editor, UUID rename, field selection and unused endpoint omission passed',
    );

    await studio();
    const checks = await page.evaluate((project) => {
      const check = (change) => {
        const copy = structuredClone(project);
        change(copy.workflows[0]);
        try {
          checkStructure(copy);
          return inspect(copy).errors.join(' ');
        } catch (e) {
          return e.message;
        }
      };
      return [
        check((w) => (w.delivery.url = 'javascript:alert(1)')),
        check((w) => (w.delivery.kind = 'Script')),
        check((w) => (w.sources[0].fields[1].key = 'Experience')),
        check((w) => (w.sources[0].fields[1].cellId = crypto.randomUUID())),
        check((w) => (w.id = project.id)),
        check((w) => (w.delivery = { kind: 'Email', recipient: 'a@example.org?bcc=x@example.org' })),
      ];
    }, project);
    for (const message of checks) assert.ok(message);
    assert.match(checks[3], /source was removed/);
    assert.deepEqual(errors, []);
    console.log('Malformed workflows, unsafe destinations and broken links refused');
  } finally {
    await browser.close();
    receiver.closeAllConnections();
    receiver.close();
    server.closeAllConnections();
    server.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
