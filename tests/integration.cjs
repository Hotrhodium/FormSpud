const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const { start } = require('../examples/integration/server.cjs');
const book = require('../examples/integration/BookROI.formspud.json');
const dir = path.resolve('build/test');
fs.mkdirSync(dir, { recursive: true });
const file = (name) => path.join(dir, name);
const origin = 'http://127.0.0.1:8121';
const child = 'http://127.0.0.1:8122';
const wrong = 'http://127.0.0.1:8123';

async function publish(page) {
  const act = (a) =>
    page
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .click();
  const submit = () => page.locator('#dialog footer .primary').click();
  const download = async (name, task) => {
    const event = page.waitForEvent('download');
    await task();
    await (await event).saveAs(file(name));
  };
  const requests = [];
  page.on('request', (r) => {
    if (/^http/.test(r.url())) requests.push(r.url());
  });
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  const pick = page.waitForEvent('filechooser');
  await act('open');
  await (await pick).setFiles('examples/integration/BookROI.formspud.json');
  await page.locator('.sidebar').waitFor();
  assert.deepEqual(
    await page.evaluate(() => [
      typeof parentPort,
      typeof runPublished,
      typeof website,
      typeof playerCommand,
      typeof FormSpud,
    ]),
    ['undefined', 'undefined', 'undefined', 'undefined', 'undefined'],
  );
  await act('publishing');
  const dialog = page.locator('#dialog');
  await dialog.screenshot({ path: file('publishing.png') });
  await download('sdk.js', () => act('apiSDK'));
  await download('integration.md', () => act('apiGuide'));
  assert.deepEqual(fs.readFileSync(file('sdk.js')), fs.readFileSync('web/formspud.js'));
  assert.deepEqual(fs.readFileSync(file('integration.md')), fs.readFileSync('docs/integration.md'));
  for (const bad of [
    '//localhost/api',
    'https://example.org/',
    '/api/../private',
    '/foo?bar',
    '/api\\foo',
  ]) {
    await dialog.locator('[name=path]').fill(bad);
    await submit();
    assert.match(await dialog.locator('.error').innerText(), /path/);
  }
  await dialog.locator('[name=path]').fill('/api/books');
  await submit();
  await act('preview');
  await act('save');
  assert.match(await page.locator('#toast').innerText(), /Preview only/);
  await act('back');
  await act('publish');
  await download('rest.html', submit);
  assert.match(fs.readFileSync(file('rest.html'), 'utf8'), /connect-src 'self'/);
  await act('publishing');
  await dialog.locator('[value=parent]').check();
  await dialog.locator('[name=origin]').fill('*');
  await submit();
  assert.match(await dialog.locator('.error').innerText(), /origin/);
  await dialog.locator('[name=origin]').fill(origin);
  await dialog.locator('[name=transparent]').check();
  for (const label of [
    'Profile · Publisher',
    'Input · Book ROI / 1 Summary · Scenario',
    'Output · Book ROI / 1 Summary · PublisherName',
    'Output · Book ROI / 1 Summary · TotalProfit',
  ]) {
    await act('binding');
    await dialog.locator('.pub-mapping select').last().selectOption({ label });
  }
  await dialog.screenshot({ path: file('publishing-parent.png') });
  await submit();
  await download('parent.json', () => act('save'));
  const config = JSON.parse(fs.readFileSync(file('parent.json'))).publishing;
  assert.deepEqual(
    config.fields.map((f) => f.key),
    ['Publisher', 'Scenario', 'PublisherName', 'TotalProfit'],
  );
  await act('preview');
  await page.getByLabel('Copies', { exact: true }).fill('900');
  await act('back');
  await act('publish');
  assert.match(await dialog.innerText(), /Parent application/);
  await download('parent.html', submit);
  await act('publishing');
  await dialog.locator('[value=rest]').check();
  await dialog.locator('[name=path]').fill('/api/books');
  await dialog.locator('[name=autosave]').check();
  await submit();
  await act('publish');
  await download('auto.html', submit);
  assert.deepEqual(requests, []);
  const html = fs.readFileSync(file('parent.html'), 'utf8');
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(
    html,
    /function publishingForm|function replaceProject|modelContext|registerTool/,
  );
  console.log('Studio isolation, mappings, destination checks, previews and publish review passed');
}
async function accounts(browser) {
  const { server, passwords } = start(file('rest.html'), 0);
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext();
  ctx.setDefaultTimeout(3500);
  try {
    const home = await ctx.newPage();
    home.on('dialog', (d) => d.accept());
    const app = home.frameLocator('iframe');
    const copies = (x) => x.getByLabel('Copies', { exact: true }).first();
    const status = (x) => x.locator('#save-status span');
    const save = async (x) => {
      await (x === app ? home : x).bringToFront();
      await x.locator('[data-act=save]').click();
    };
    const login = async (name) => {
      await home.bringToFront();
      await home.goto(base);
      await home.locator('select').selectOption(name);
      await home.locator('input').fill(passwords[name]);
      await home.locator('button').click();
      await copies(app).waitFor();
    };
    const unauthorized = await ctx.newPage();
    await unauthorized.goto(base + '/app.html');
    assert.match(await unauthorized.locator('[role=alert]').innerText(), /Sign in/);
    assert.equal(await unauthorized.locator('input').count(), 0);
    await login('Alex');
    assert.equal(await app.locator('[data-act=retry]').isVisible(), false);
    assert.equal(await app.locator('[data-act=html],[data-act=open],.app-name,nav').count(), 0);
    await home.screenshot({ path: file('books.png') });
    const stale = await ctx.newPage();
    stale.on('dialog', (d) => d.accept());
    await stale.goto(base + '/app.html');
    await copies(stale).waitFor();
    await copies(app).fill('1790');
    await save(app);
    await app.getByText('Up to date').waitFor();
    await stale.bringToFront();
    await copies(stale).fill('21');
    await save(stale);
    await status(stale)
      .filter({ hasText: /Another copy/ })
      .waitFor();
    assert.equal(await copies(stale).inputValue(), '21');
    await stale.reload();
    assert.equal(await copies(stale).inputValue(), '1790');
    await home.bringToFront();
    await app.locator('[data-act^="add:"]').click();
    await app.locator('[data-act^="choose:"]').click();
    await save(app);
    await app.getByText('Up to date').waitFor();
    await stale.bringToFront();
    await copies(stale).fill('88');
    await save(stale);
    await status(stale)
      .filter({ hasText: /Another copy/ })
      .waitFor();
    await home.bringToFront();
    await home.getByText('Sign out').click();
    await save(stale);
    await status(stale)
      .filter({ hasText: /Sign in again/ })
      .waitFor();
    await login('Sam');
    assert.equal(await copies(app).inputValue(), '1000');
    await save(stale);
    await status(stale)
      .filter({ hasText: /Access denied/ })
      .waitFor();
    await copies(app).fill('400');
    await save(app);
    await app.getByText('Up to date').waitFor();
    await home.bringToFront();
    await home.getByText('Sign out').click();
    await login('Alex');
    assert.equal(await copies(app).inputValue(), '1790');
    assert.equal(await app.getByLabel('Copies', { exact: true }).count(), 2);
    assert.equal(await status(app).textContent(), 'Up to date');
    console.log(
      'Two sessions, reopen, new and stale ETags, expired sessions and account switch passed',
    );
  } finally {
    await ctx.close();
    server.close();
  }
}
async function test() {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  try {
    const page = await b.newPage({ viewport: { width: 1280, height: 950 } });
    page.on('pageerror', (e) => console.log(e.message));
    page.setDefaultTimeout(3500);
    await publish(page);
    await accounts(b);
    await sdk(b);
    await failures(b);
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

async function sdk(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  let frame = 'parent.html';
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/sdk.js')
      return route.fulfill({ path: path.resolve('build/site/downloads/formspud.js') });
    if (url.pathname === '/frame') {
      const html =
        frame === 'studio'
          ? 'build/site/index.html'
          : frame === 'local'
            ? 'examples/HouseEstimator.html'
            : file(frame);
      return route.fulfill({ path: path.resolve(html), contentType: 'text/html' });
    }
    if (url.pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: `<script src="/sdk.js"></script>
      <iframe title="Calculator" src="${child}/frame" style="width:800px"></iframe>`,
      });
    await route.fulfill({ status: 404 });
  });
  const connect = () =>
    page.evaluate((id) => {
      window.events = [];
      window.loads = 0;
      window.app = FormSpud.connect('iframe', {
        projectId: id,
        inputs: { Publisher: 'Small Press' },
        load: async () => {
          loads++;
          return null;
        },
        save: async (doc) => {
          window.snapshot = doc;
          return !window.rejectSave;
        },
      });
      app.ready.catch(() => {});
      for (const name of [
        'ready',
        'change',
        'pageChange',
        'save',
        'saved',
        'error',
        'resize',
        'inputsChanged',
      ])
        app.on(name, () => events.push(name));
    }, book.id);
  for (const [host, mode] of [
    [wrong, 'parent.html'],
    [origin, 'local'],
    [origin, 'studio'],
    [origin, 'rest.html'],
  ]) {
    frame = mode;
    await page.goto(host);
    await connect();
    await page.waitForTimeout(140);
    assert.equal(await page.evaluate(() => loads), 0);
    await page.evaluate(() => app.disconnect());
  }
  frame = 'parent.html';
  await page.goto(origin);
  // A sibling window on the approved origin is not the direct parent.
  await page.evaluate(() => {
    const sibling = document.createElement('iframe');
    sibling.name = 'sibling';
    document.body.append(sibling);
    window.bad = FormSpud.connect('iframe', {
      projectId: crypto.randomUUID(),
      readOnly: true,
      load: () => {
        window.unexpected = true;
        return null;
      },
    });
    bad.ready.catch(() => {});
  });
  await page.frame({ name: 'sibling' }).evaluate(
    ([projectId, target]) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        parent.unexpected = true;
      };
      parent.frames[0].postMessage(
        {
          type: 'connect',
          protocol: 'formspud.player.v1',
          nonce: crypto.randomUUID(),
          projectId,
        },
        target,
        [channel.port2],
      );
    },
    [book.id, child],
  );
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => Boolean(window.unexpected)), false);
  await page.evaluate(() => {
    bad.disconnect();
    document.querySelectorAll('iframe')[1].remove();
  });
  await connect();
  await page.waitForFunction(() => events.includes('ready'));
  const call = (method, ...args) =>
    page.evaluate(([method, ...args]) => app[method](...args), [method, ...args]);
  const initial = await call('getDocument');
  assert.equal(await call('getOutput', 'PublisherName'), 'Small Press');
  assert.equal(await call('getOutput', 'TotalProfit'), 5800);
  await call('setInputs', { Publisher: 'Next Press' });
  assert.equal(await call('getValue', 'PublisherName'), 'Next Press');
  await assert.rejects(call('setInputs', { Publisher: 45 }), /input/);
  await assert.rejects(call('getValue', 'Copies'), /Unknown/);
  await assert.rejects(call('setValue', 'TotalProfit', 1), /unavailable/);
  await assert.rejects(call('load', { ...initial, version: 9 }), /Incompatible/);
  await call('setValue', 'Scenario', 'Second printing');
  assert.equal(await call('getValue', 'Scenario'), 'Second printing');
  assert.equal((await call('validate')).valid, true);
  await call('goToPage', book.pages[0].id);
  await assert.rejects(call('reset'), /discard/);
  await page.evaluate(() => (window.rejectSave = true));
  await assert.rejects(call('save'), /confirm/);
  await page.evaluate(() => (window.rejectSave = false));
  await call('save');
  const saved = await page.evaluate(() => snapshot);
  assert.ok(!JSON.stringify(saved).includes('Next Press'));
  await call('reset');
  await call('load', saved, { discard: true });
  assert.equal(await call('getValue', 'Scenario'), 'Second printing');
  await call('setReadOnly', true);
  await assert.rejects(call('setValue', 'Scenario', 'no'), /unavailable/);
  assert.equal(await page.frameLocator('iframe').getByLabel('Scenario').isDisabled(), true);
  await call('setReadOnly', false);
  const events = await page.evaluate(() => window.events);
  for (const name of [
    'ready',
    'change',
    'pageChange',
    'save',
    'saved',
    'error',
    'resize',
    'inputsChanged',
  ])
    assert.ok(events.includes(name), name);
  assert.ok(await page.locator('iframe').evaluate((f) => f.clientHeight > 250));
  await page.evaluate(() => app.disconnect());
  await assert.rejects(call('save'), /disconnect/);
  // Connect immediately after mounting, as in the integration guide.
  await page.evaluate(
    ([id, src]) => {
      document.querySelector('iframe').remove();
      const el = document.createElement('iframe');
      el.src = src;
      document.body.appendChild(el);
      window.app = FormSpud.connect(el, { projectId: id, readOnly: true });
    },
    [book.id, child + '/frame'],
  );
  await page.frameLocator('iframe').getByLabel('Scenario').waitFor();
  await assert.rejects(call('setReadOnly', false), /callback/);
  await page.evaluate(() => app.disconnect());
  await page.goto(origin);
  const reason = await page.evaluate((id) => {
    const bad = FormSpud.connect('iframe', {
      projectId: id,
      readOnly: true,
      load() {
        throw Error('Session expired');
      },
    });
    return bad.ready.then(
      () => '',
      (e) => e.message,
    );
  }, book.id);
  assert.equal(reason, 'Session expired');
  await page.frameLocator('iframe').locator('[role=alert]').waitFor();
  assert.equal(await page.frameLocator('iframe').locator('.player').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    'SDK isolation, cross-origin handshake, fields, events, validation, save failure and read-only mode passed',
  );
}

async function failures(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on('dialog', (d) => d.accept());
  let mode = '401',
    writes = [];
  const headers = { 'FormSpud-Scope': 'opaque_scope' };
  let release;
  const wait = new Promise((done) => (release = done));
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname === '/') return route.fulfill({ path: file('auto.html') });
    if (url.pathname !== '/api/books') return route.abort();
    if (req.method() === 'GET') {
      if (mode === 'redirect')
        return route.fulfill({ status: 302, headers: { Location: '/other' } });
      if (mode === 'malformed')
        return route.fulfill({ status: 200, headers, json: { projectId: book.id } });
      return route.fulfill({ status: Number(mode), headers });
    }
    writes.push(req.postDataJSON());
    if (writes.length === 1) await wait;
    assert.equal(req.headers()['formspud-scope'], 'opaque_scope');
    assert.equal(
      req.headers()[writes.length === 1 ? 'if-none-match' : 'if-match'],
      writes.length === 1 ? '*' : '"r1"',
    );
    return route.fulfill({ status: 204, headers: { ETag: '"r' + writes.length + '"' } });
  });
  for (mode of ['401', '500', 'redirect', 'malformed']) {
    await page.goto(origin);
    await page.locator('[role=alert]').waitFor();
    assert.equal(await page.locator('.player').count(), 0);
  }
  assert.equal(writes.length, 0);
  mode = '204';
  await page.goto(origin);
  const title = page.getByLabel('Scenario');
  await title.fill('Earlier');
  await page.getByText('Saving…').waitFor();
  await title.fill('Latest');
  release();
  await page.getByText('Unsaved changes').waitFor();
  await page.getByText('Up to date').waitFor();
  assert.equal(writes.length, 2);
  assert.ok(JSON.stringify(writes[1]).includes('Latest'));
  await page.close();
  console.log('Failed loads stay closed. Autosave preserves edits made during an in-flight save.');
}
