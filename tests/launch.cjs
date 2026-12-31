const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  http = require('node:http'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const site = path.resolve('build/site'),
  out = path.resolve('build/test');
fs.mkdirSync(out, { recursive: true });
const requests = [],
  errors = [];
const entries = JSON.parse(fs.readFileSync('examples/catalog.json'));
let failCatalog = false,
  extended = false;
const server = http.createServer((req, res) => {
  const url = req.url === '/' ? '/index.html' : req.url;
  requests.push(url);
  const filename = path.resolve(site, '.' + url);
  if (
    !filename.startsWith(site + path.sep) ||
    !fs.existsSync(filename) ||
    !fs.statSync(filename).isFile()
  )
    return res.writeHead(404).end();
  res.setHeader('Content-Type', url.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8');
  if (failCatalog && url.endsWith('/catalog.json')) return res.end('[]');
  if (extended && url.endsWith('/catalog.json'))
    return res.end(
      JSON.stringify([
        ...entries,
        { ...entries[0], id: 'another-example', name: 'Additional template' },
      ]),
    );
  res.end(fs.readFileSync(filename));
});
async function test() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  try {
    const page = await b.newPage({ viewport: { width: 1280, height: 910 } });
    const loc = (q) => page.locator(q),
      act = (a) =>
        loc('[data-act="' + a + '"]:visible')
          .first()
          .click(),
      click = (label) => page.getByRole('button', { name: label, exact: true }).first().click();
    page.on('dialog', (d) => d.accept());
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== origin) errors.push(r.url());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text());
    });
    page.setDefaultTimeout(3500);
    const save = async (file, fn) => {
      const task = page.waitForEvent('download');
      await fn();
      await (await task).saveAs(path.join(out, file));
    };
    const go = (file) => page.goto(pathToFileURL(path.join(out, file)).href);
    const checkArtwork = async () => {
      for (const selector of ['.wordmark img', '.hero-art']) {
        const image = loc(selector);
        await image.evaluate((el) => el.decode());
        assert.match(await image.getAttribute('src'), /^data:image\/svg\+xml;base64,/);
      }
    };
    await page.goto(origin);
    await loc('[data-template=invoice]').waitFor();
    assert.equal(await loc('.template').count(), entries.length);
    assert.equal(requests.filter((u) => u.endsWith('.formspud.json')).length, 0);
    assert.ok(await loc('a[download]').evaluate((el) => el.clientWidth >= el.scrollWidth));
    await checkArtwork();
    await page.screenshot({ path: path.join(out, 'home.png') });
    await save('offline.html', () => page.click('a[download]'));
    assert.ok(
      fs.readFileSync(path.join(out, 'offline.html')).equals(fs.readFileSync('dist/index.html')),
    );
    await go('offline.html');
    await checkArtwork();
    await page.goto(origin);
    await loc('[data-template=invoice]').waitFor();
    await page.setViewportSize({ width: 390, height: 820 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await loc('.search input').fill('charts');
    assert.ok(await loc('[data-template=budget]').isVisible());
    await loc('.filters select').selectOption('Advanced');
    assert.ok(await loc('[data-template=house-estimator]').isVisible());
    assert.equal(await loc('[data-template=budget]').count(), 0);
    await loc('.search input').fill('qqq');
    await act('reset');
    await click('Forms');
    assert.equal(await loc('.template').count(), entries.filter((t) => t.category === 'Forms').length);
    await click('All templates');
    await page.setViewportSize({ width: 1280, height: 820 });
    for (const t of entries) {
      await act('try:' + t.id);
      await loc('#trialPlayer article').waitFor();
      assert.equal(
        await loc('#trialPlayer .bad,#trialPlayer .warning').count(),
        t.id === 'visitor-survey' ? 1 : 0,
        t.name,
      );
      await act('trialClose');
    }
    assert.equal(requests.filter((u) => u.endsWith('.formspud.json')).length, entries.length);
    await page.goto(origin + '/index.html#try/tip');
    await loc('#trialPlayer article').waitFor();
    await loc('[aria-label=Bill]').fill('200');
    assert.match(await loc('#trialPlayer article').innerText(), /60.00/);
    await act('templateUse');
    assert.equal(
      await page.evaluate(() => p.schemas[0].cells.find((c) => c.name === 'Bill').value),
      120,
    );
    const id = await page.evaluate(() => p.id);
    await act('home');
    await act('resume');
    await act('home');
    await act('use:tip');
    await loc('#root .listpage').waitFor();
    assert.notEqual(await page.evaluate(() => p.id), id);
    await act('menu');
    await act('recovery');
    await click('Enable recovery');
    await page.waitForFunction(() => draft?.id === p.id);
    await act('menu');
    await act('metadata');
    await loc('dialog [name=name]').fill('My editable draft');
    await loc('dialog footer .primary').click();
    await page.waitForFunction(() => draft?.name === 'My editable draft');
    await page.goto(origin);
    await act('recover');
    assert.equal(await page.evaluate(() => p.name), 'My editable draft');
    await act('menu');
    await act('recovery');
    await click('Turn off & delete');
    await page.waitForFunction(() => draft === undefined);
    extended = true;
    await page.reload();
    await act('try:another-example');
    await loc('#trialPlayer article').waitFor();
    await act('trialClose');
    extended = false;
    failCatalog = true;
    await page.reload();
    await loc('#notice [data-act=reload]').waitFor();
    assert.equal(await loc('.template').count(), 2);
    failCatalog = false;
    await act('reload');
    await loc('[data-template=invoice]').waitFor();
    console.log(
      'Static hosting, all template trials, filters, links, clone identity, recovery and fallback passed',
    );
    const count = requests.length;
    await page.context().setOffline(true);
    await go('offline.html');
    assert.equal(await loc('.template').count(), entries.length);
    await act('use:house-estimator');
    await act('branding');
    const png = await loc('dialog h2').screenshot();
    const upload = () =>
      loc('[data-upload=Picture]').setInputFiles({ name: 'bg.png', mimeType: 'image/png', buffer: png });
    await upload();
    await loc('.mock .picture-layer').waitFor();
    for (const [fit, css] of Object.entries({
      Cover: 'cover',
      Contain: 'contain',
      Stretch: '100% 100%',
      Original: 'auto',
      Tile: 'auto',
    })) {
      await loc('dialog [name=fit]').selectOption(fit);
      assert.equal(await loc('.mock .picture-layer').evaluate((el) => el.style.backgroundSize), css);
    }
    await loc('dialog [name=fixed]').check();
    await loc('dialog [name=opacity]').fill('35');
    await loc('dialog [name=anchor]').selectOption('right');
    await click('Save branding');
    const bg = (i) => loc('[data-act^="background:"]').nth(i).click();
    await bg(1);
    await loc('dialog [name=pictureMode]').selectOption('No picture');
    await loc('dialog footer .primary').click();
    await bg(2);
    await loc('dialog [name=pictureMode]').selectOption('Custom picture');
    await upload();
    await loc('.picture-sample .picture-layer').waitFor();
    await loc('dialog [name=fit]').selectOption('Stretch');
    await loc('dialog footer .primary').click();
    await save('backdrop.json', () => act('save'));
    const data = JSON.parse(fs.readFileSync(path.join(out, 'backdrop.json')));
    assert.equal(data.pages[1].picture, null);
    assert.equal(data.branding.picture.fixed, true);
    assert.equal(data.pages[2].picture.fit, 'Stretch');
    assert.equal(data.sourceTemplate.id, 'house-estimator');
    assert.notEqual(data.id, JSON.parse(fs.readFileSync('examples/HouseEstimator.formspud.json')).id);
    const task = page.waitForEvent('filechooser');
    await act('open');
    await (await task).setFiles(path.join(out, 'backdrop.json'));
    await loc('.canvas').waitFor();
    const picture = loc('.player .picture-layer');
    const check = async () => {
      await picture.waitFor();
      const settings = await picture.evaluate((e) => {
        const s = getComputedStyle(e);
        return [
          s.backgroundAttachment,
          s.opacity,
          s.backgroundRepeat,
          s.backgroundPosition,
          s.backgroundImage.startsWith('url("data:image/png'),
        ];
      });
      assert.deepEqual(settings, ['fixed', '0.35', 'repeat', '100% 50%', true]);
      await click('Rooms');
      assert.equal(await picture.count(), 0);
      await click('Estimate');
      assert.deepEqual(
        await picture.evaluate((el) => [el.style.backgroundSize, el.style.backgroundAttachment]),
        ['100% 100%', 'scroll'],
      );
      await click('House info');
    };
    await act('preview');
    await check();
    await act('back');
    await save('backdrop.html', () => act('publish'));
    await act('branding');
    await act('clearPicture');
    await click('Save branding');
    assert.equal(await page.evaluate(() => p.branding.picture), undefined);
    data.branding.picture.src = 'https://example.org/photo.jpg';
    assert.equal(
      await page.evaluate((data) => {
        try {
          checkStructure(data);
          return false;
        } catch {
          return true;
        }
      }, data),
      true,
    );
    await go('backdrop.html');
    await check();
    await save('filled-picture.html', () => act('html'));
    await go('filled-picture.html');
    await check();
    assert.equal(requests.length, count);
    assert.deepEqual(errors, []);
    console.log(
      'Image upload, five fits, opacity, anchoring, page overrides, scrolling, JSON and offline nested exports passed',
    );
  } finally {
    await b.close();
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    server.closeAllConnections();
    server.close();
  });
