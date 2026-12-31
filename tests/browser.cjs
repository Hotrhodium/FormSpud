const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const out = path.resolve('build/test');
fs.mkdirSync(out, { recursive: true });
const errors = [];
async function test() {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  const context = await b.newContext({ offline: true, viewport: { width: 1280, height: 820 } });
  const pg = await context.newPage();
  pg.on('pageerror', (e) => {
    console.log(e);
    errors.push(e);
  });
  pg.on('console', (m) => {
    if (m.type() === 'error') {
      console.log(m.text());
      errors.push(m.text());
    }
  });
  pg.on('request', (req) => {
    if (req.url().startsWith('http')) errors.push(req.url());
  });
  pg.on('dialog', (d) => d.accept());
  pg.setDefaultTimeout(2400);
  const loc = (q) => pg.locator(q),
    act = (a) =>
      loc('[data-act="' + a + '"]:visible')
        .first()
        .click();
  const click = (label) => pg.getByRole('button', { name: label, exact: true }).first().click();
  const goto = async (f) => pg.goto(pathToFileURL(path.resolve(f)).href);
  const download = async (a, file) => {
    let task = pg.waitForEvent('download');
    await act(a);
    await (await task).saveAs(path.join(out, file));
  };
  const upload = async (a, file) => {
    let task = pg.waitForEvent('filechooser');
    await act(a);
    await (await task).setFiles(path.join(out, file));
    await pg.waitForTimeout(130);
  };
  const enter = async (q, v) => {
    await loc(q).fill(v);
    await loc(q).press('Enter');
  };
  const submit = () => loc('#dialog footer .primary').click();
  try {
    await goto('dist/index.html');
    await act('use:house-estimator');
    await click('Kitchen');
    await download('save', 'project.json');
    await download('publish', 'estimate.html');
    const doc = JSON.parse(fs.readFileSync(path.join(out, 'project.json')));
    assert.equal(doc.schemas.length, 6);
    await act('preview');
    await click('Rooms');
    await click('Add Room');
    await click('Kitchen');
    await pg.getByLabel('Length', { exact: true }).first().fill('20');
    await click('Estimate');
    assert.match(await loc('article').innerText(), /500/);
    await act('back');
    console.log('Preview, collection, aggregate passed');
    await loc('[data-xy="1,3"]').click();
    await enter('[data-prop=name]', 'NewLength');
    await enter('#formula', '20');
    assert.equal(await loc('[data-xy="1,7"]').innerText(), '240');
    await act('undo');
    assert.equal(await loc('[data-xy="1,7"]').innerText(), '180');
    await loc('[data-xy="1,7"]').click();
    await enter('#formula', '=IF(NewLength>0, NewLength * D4, 0)');
    assert.equal(await loc('[data-xy="1,7"]').innerText(), '180');
    await enter('#formula', '=INDIRECT("A1")');
    assert.match(await loc('#toast').innerText(), /Unsupported/);
    assert.equal(await loc('[data-xy="1,7"]').innerText(), '#UNSUPPORTED!');
    await act('undo');
    await act('fx:color');
    await loc('#dialog textarea').fill('=IF(Value > 100, "#ffbbbb", "#ffffff")');
    await submit();
    assert.match(await loc('[data-xy="1,7"]').getAttribute('style'), /#ffbbbb/);
    await click('Estimate');
    await loc('[data-xy="1,3"]').click();
    await enter('#formula', '=SUM(ALL(Rooms.Kitchen.SqrFt))+SUM(ALL(Rooms.Bathroom.SqrFt))');
    assert.equal(await loc('[data-xy="1,3"]').innerText(), '260');
    await loc('[data-xy="5,6"]').click();
    await act('color:#fff1cb');
    await download('save', 'formatted.json');
    const fmt = JSON.parse(fs.readFileSync(path.join(out, 'formatted.json')));
    const decoration = fmt.schemas.at(-1).cells.find((c) => c.x === 5 && c.y === 6);
    assert.equal(decoration.color, '#fff1cb');
    assert.equal(decoration.id, undefined);
    await upload('open', 'project.json');
    assert.equal(await loc('h1').innerText(), 'HouseData');
    await click('Kitchen');
    await loc('[data-xy="1,3"]').click();
    assert.equal(await loc('[data-prop=name]').inputValue(), 'Length');
    console.log('Edit, rename, undo, formulas and JSON round trip passed');
    await goto(path.join(out, 'estimate.html'));
    assert.equal(await loc('.sidebar').count(), 0);
    await pg.getByLabel('Owner').fill('Alice </script> "🎉"');
    await pg.getByLabel('Type', { exact: true }).selectOption('Apartment');
    await click('Rooms');
    await click('Add Room');
    assert.equal(await pg.getByRole('button', { name: 'Garage' }).count(), 0);
    await click('Kitchen');
    await pg.getByLabel('Width', { exact: true }).last().fill('20');
    await click('Estimate');
    const estimate = await loc('article').innerText();
    console.log(estimate);
    assert.match(estimate, /560/);
    assert.match(estimate, /84,000/);
    assert.match(estimate, /480/);
    await download('copy', 'property.json');
    await download('html', 'filled.html');
    await goto(path.join(out, 'filled.html'));
    assert.equal(await loc('article').innerText(), estimate);
    await click('House info');
    assert.equal(await pg.getByLabel('Owner').inputValue(), 'Alice </script> "🎉"');
    await download('html', 'again.html');
    await goto(path.join(out, 'again.html'));
    await act('new');
    await pg.evaluate(() => {
      delete window.showOpenFilePicker;
    });
    await upload('open', 'property.json');
    assert.equal(await loc('article').innerText(), estimate);
    console.log('Published HTML, data, conditions and nested filled HTML passed');
    await goto('dist/index.html');
    await act('new');
    await loc('dialog input').fill('Fresh');
    await submit();
    await act('newSchema');
    await loc('dialog [name=name]').fill('Example');
    await submit();
    await loc('[data-xy="0,0"]').click();
    await enter('#formula', '2');
    await loc('[data-xy="1,0"]').click();
    await enter('#formula', '=A1+4');
    assert.equal(await loc('[data-xy="1,0"]').innerText(), '6');
    const cell = (x, y) => loc(`[data-xy="${x},${y}"]`);
    const fillCell = async (x, y, raw) => {
      await cell(x, y).click();
      await enter('#formula', raw);
    };
    const key = (k) => pg.keyboard.press(k);
    const draft = () => loc('#formula').inputValue();
    await fillCell(0, 1, '10');
    await cell(2, 1).click();
    await key('=');
    await key('ArrowUp');
    assert.equal(await draft(), '=C1');
    await key('ArrowLeft');
    assert.equal(await draft(), '=B1');
    await key('+');
    await cell(0, 0).click();
    assert.equal(await draft(), '=B1+A1');
    assert.equal(await loc('#formula:focus').count(), 1);
    await key('ArrowDown');
    assert.equal(await draft(), '=B1+A2');
    await key('F4');
    assert.equal(await draft(), '=B1+$A$2');
    await key('ArrowUp');
    assert.equal(await draft(), '=B1+$A$1');
    await key('Enter');
    assert.equal(await cell(2, 1).innerText(), '8');
    await cell(2, 1).click();
    await key('=');
    await cell(1, 0).click();
    await key('Escape');
    assert.equal(await draft(), '=B1+$A$1');
    await fillCell(2, 1, '=A$1+$A1');
    await key('Control+c');
    await cell(3, 2).click();
    await key('Control+v');
    assert.equal(await draft(), '=B$1+$A2');
    assert.equal(await cell(3, 2).innerText(), '16');
    await fillCell(1, 1, '=A1+$A$1');
    await cell(0, 0).click();
    await key('Shift+ArrowRight');
    await key('Shift+ArrowDown');
    await act('copyCells');
    await cell(4, 3).click();
    await act('pasteCells');
    await cell(5, 4).click();
    assert.equal(await draft(), '=E4+$A$1');
    assert.equal(await cell(5, 4).innerText(), '4');
    await fillCell(4, 3, '30');
    assert.equal(await cell(5, 4).innerText(), '32');
    assert.equal(await cell(1, 1).innerText(), '4');
    // A label remains a label when a draft points to it. Activation resolves the UUID once.
    await fillCell(0, 6, 'Label');
    await fillCell(1, 6, '=A7');
    assert.equal(await draft(), '=A7');
    assert.equal(await cell(1, 6).innerText(), '#REF!');
    await cell(0, 6).click();
    assert.equal(await loc('[data-act=activate]').getAttribute('aria-checked'), 'false');
    await act('activate');
    assert.equal(await cell(1, 6).innerText(), 'Label');
    await cell(2, 1).click();
    await loc('[data-prop=value]').fill('=');
    await cell(0, 0).click();
    await key('F4');
    await key('F4');
    await key('+');
    await cell(0, 0).click();
    await key('F4');
    await key('F4');
    await key('F4');
    assert.equal(await loc('[data-prop=value]').inputValue(), '=A$1+$A1');
    await key('Enter');
    const from = await cell(0, 0).boundingBox(),
      to = await cell(1, 1).boundingBox();
    await pg.mouse.move(from.x + 10, from.y + 10);
    await pg.mouse.down();
    await pg.mouse.move(to.x + 10, to.y + 10, { steps: 6 });
    await pg.mouse.up();
    await key('Control+c');
    await cell(2, 6).click();
    await key('Control+v');
    assert.equal(await cell(3, 6).innerText(), '6');
    await cell(3, 7).click();
    assert.equal(await draft(), '=C7+$A$1');
    await download('save', 'mixed.json');
    await upload('open', 'mixed.json');
    await cell(3, 2).click();
    assert.equal(await draft(), '=B$1+$A2');
    console.log(
      'Keyboard + pointer picking, F4, Escape, mixed locks, native copy and rectangular paste passed',
    );

    await act('section:Pages');
    await act('newPage');
    await loc('dialog input').fill('First');
    await submit();
    await click('Add slot');
    await submit();
    await download('publish', 'fresh.html');
    await goto(path.join(out, 'fresh.html'));
    await pg.getByLabel('A1', { exact: true }).fill('20');
    assert.match(await loc('article').innerText(), /24/);
    console.log('New project to published app passed');
    await goto('dist/index.html');
    await act('new');
    await loc('dialog input').fill('Materials');
    await submit();
    await act('section:Categories');
    await act('newCategory');
    await loc('dialog [name=name]').fill('Parts');
    await loc('#fields input').fill('Qty');
    await submit();
    await act('newSchema');
    await loc('dialog [name=name]').fill('Nut');
    await loc('dialog [name=category]').selectOption({ label: 'Parts' });
    await submit();
    await loc('[data-xy="1,0"]').click();
    await enter('#formula', '8');
    await act('section:Pages');
    await act('newPage');
    await loc('dialog input').fill('Order');
    await submit();
    await click('Add slot');
    await loc('dialog [name=kind]').selectOption('Collection');
    await act('initial');
    await submit();
    await act('preview');
    assert.equal(await loc('article input').inputValue(), '8');
    await click('Add Part');
    await click('Nut');
    assert.equal(await loc('article input').count(), 2);
    await loc('article input').first().fill('5');
    await download('copy', 'parts.json');
    const saved = JSON.parse(fs.readFileSync(path.join(out, 'parts.json')));
    assert.equal(saved.instances[0].schemaId, saved.instances[1].schemaId);
    assert.notEqual(saved.instances[0].id, saved.instances[1].id);
    assert.deepEqual(
      saved.instances.map((i) => Object.values(i.values)[0]),
      [5, 8],
    );
    await pg.evaluate(() => {
      delete window.showOpenFilePicker;
    });
    await upload('open', 'property.json');
    assert.match(await loc('#toast').innerText(), /another application/);
    await act('back');
    console.log(
      'Category, initial members, independent IDs, and incompatible document rejection passed',
    );
    await goto('dist/index.html');
    await act('use:house-estimator');
    await click('Kitchen');
    await act('branding');
    await loc('dialog [name=publisher]').fill('Oak & Stone');
    await loc('dialog [name=license]').fill('Customer terms <example> & test');
    await loc('dialog [name=header]').fill('#334455');
    await loc('dialog [name=nav]').fill('#ABCDEF');
    await loc('dialog [name=background]').fill('#eef2ff');
    await loc('dialog [name=button]').fill('#5600cc');
    const tinyPng = await loc('dialog h2').screenshot();
    await loc('dialog [data-upload=Logo]').setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await loc('.mock img').waitFor();
    await pg.screenshot({ path: out + '/branding.png' });
    await submit();
    await act('section:Pages');
    await loc('[data-act^="background:"]').nth(1).click();
    await loc('[name=backgroundCustom]').check();
    await loc('dialog [name=background]').fill('#ffeedd');
    await submit();
    await loc('.slot [data-act^="slot:"]').nth(1).click();
    await loc('[name=addLabel]').fill('New space');
    await loc('[name=addColorCustom]').check();
    await loc('[name=addColor]').fill('#ff6600');
    await submit();
    await download('save', 'theme.json');
    await upload('open', 'theme.json');
    await download('publish', 'branded.html');
    await goto(path.join(out, 'branded.html'));
    const bg = (selector) => loc(selector).evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(await bg('.player-top'), 'rgb(51, 68, 85)');
    assert.equal(await bg('nav'), 'rgb(171, 205, 239)');
    assert.equal(await bg('.player'), 'rgb(238, 242, 255)');
    assert.equal(await bg('[data-act=save]'), 'rgb(86, 0, 204)');
    assert.equal(await loc('.app-name small').innerText(), 'Oak & Stone');
    assert.ok(await loc('.app-name img').evaluate((img) => img.naturalWidth > 0));
    await click('Rooms');
    assert.equal(await bg('.player'), 'rgb(255, 238, 221)');
    assert.equal(await bg('[data-act^="add:"]'), 'rgb(255, 102, 0)');
    await click('New space');
    await click('Kitchen');
    await act('info');
    assert.match(await loc('dialog').innerText(), /Customer terms <example> & test/);
    assert.equal(await loc('dialog details').count(), 1);
    console.log('Branding, logo, license, theme, per-page and button overrides passed');
    // Measure the actual slot boxes, including the runtime loaded directly from disk.
    const placement = async (kind, align) => {
      const page = await loc('.player article').boundingBox();
      const slot = await loc(`.output-slot[data-kind="${kind}"]`).boundingBox();
      assert.ok(page.width > 1100);
      const room = page.width - slot.width;
      if (align === 'full') assert.ok(Math.abs(room) < 1);
      else assert.ok(room > 150, kind + ' must leave room to align');
      const offset = align === 'right' ? room : align === 'center' ? room / 2 : 0;
      assert.ok(Math.abs(slot.x - page.x - offset) < 1, kind + ' ' + align);
    };
    await goto('dist/index.html');
    await act('use:house-estimator');
    await click('Kitchen');
    await act('preview');
    await placement('Schema', 'full');
    await pg.setViewportSize({ width: 1600, height: 900 });
    assert.ok((await loc('.player .rendered .sheet').boundingBox()).width > 1400);
    await act('back');
    await act('section:Pages');
    const editSlot = async (index, alignment) => {
      await loc('.slot [data-act^="slot:"]').nth(index).click();
      await loc(`dialog [name=alignment][value="${alignment}"]+span`).click();
      await submit();
    };
    await editSlot(0, 'right');
    await editSlot(1, 'center');
    await editSlot(2, 'left');
    await editSlot(3, 'right');
    await loc('.listpage .add-link').first().click();
    await loc('dialog [name=kind]').selectOption('Text');
    await loc('dialog [name=title]').fill('Centered note');
    await loc('dialog [value=center]+span').click();
    await submit();
    await loc('.listpage .add-link').first().click();
    await loc('dialog [name=kind]').selectOption('Image');
    await loc('dialog [type=file]').setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await loc('dialog [value=right]+span').click();
    await submit();
    await download('save', 'layout.json');
    await upload('open', 'layout.json');
    await act('preview');
    await placement('Schema', 'right');
    await placement('Text', 'center');
    await placement('Image', 'right');
    await click('Rooms');
    await placement('Collection', 'center');
    await act('back');
    await download('publish', 'layout.html');
    await goto(path.join(out, 'layout.html'));
    await placement('Schema', 'right');
    await placement('Text', 'center');
    await placement('Image', 'right');
    await click('Rooms');
    await placement('Collection', 'center');
    await click('Estimate');
    await placement('Schema', 'left');
    await placement('Chart', 'right');
    await pg.setViewportSize({ width: 375, height: 750 });
    for (const title of ['House info', 'Rooms', 'Estimate']) {
      await click(title);
      assert.ok(
        await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        title + ' fits the viewport',
      );
    }
    console.log('Responsive width and all slot placements passed in preview and exported HTML');
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log((await loc('body').innerText()).slice(0, 1600));
    console.log(await loc('#toast').innerText());
    await pg.screenshot({ path: out + '/error.png' });
    throw e;
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
