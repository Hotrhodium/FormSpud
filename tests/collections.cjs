const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const path = require('node:path');
const changes = [
  {
    op: 'create_table',
    name: 'Rates',
    columns: [
      { name: 'Group', type: 'Text' },
      { name: 'Material', type: 'Text' },
      { name: 'Price', type: 'Number' },
    ],
    rows: [
      ['Wood', 'Oak', 4],
      ['Wood', 'Ash', 7],
      ['Tile', 'Slate', 12],
      ['Wood', 'Oak', 5],
    ],
  },
  {
    op: 'create_category',
    name: 'Rooms',
    fields: [
      { name: 'RoomName', type: 'Text' },
      { name: 'Area', type: 'Number' },
    ],
  },
  {
    op: 'create_schema',
    name: 'Kitchen',
    category: 'Rooms',
    cells: [
      { address: 'A1', name: 'Kind', type: 'List', list: 'Rates.Group' },
      {
        address: 'B1',
        name: 'Material',
        type: 'List',
        options: '=FILTER(Rates.Material,Rates.Group=A1)',
        required: true,
      },
      { address: 'A2', name: 'RoomName', value: 'Kitchen' },
      { address: 'B2', name: 'Length', value: 10 },
      { address: 'Z50', name: 'Area', formula: '=Length*12', calculationOnly: true },
      {
        address: 'A3',
        name: 'Clear',
        options: '=FILTER(Rates.Material,Rates.Group=A1)',
        invalidChoice: 'clear',
      },
      {
        address: 'B3',
        name: 'First',
        options: '=FILTER(Rates.Material,Rates.Group=A1)',
        invalidChoice: 'first',
      },
    ],
  },
  {
    op: 'create_schema',
    name: 'Totals',
    cells: [
      { address: 'A1', name: 'Pick', options: '=UNIQUE(Rooms.RoomName)' },
      { address: 'B1', name: 'SquareFeet', formula: '=SUM(Rooms.Area)' },
    ],
  },
  { op: 'create_page', name: 'Plan' },
  {
    op: 'add_slot',
    page: 'Plan',
    kind: 'Collection',
    target: 'Rooms',
    initial: ['Kitchen'],
    collapsible: true,
    accordion: true,
    cardTitle: '=RoomName',
    cardSummary: '=Area&" sq ft"',
  },
  { op: 'add_slot', page: 'Plan', kind: 'Schema', target: 'Totals' },
];
async function test() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  const pg = await browser.newPage({ offline: true, viewport: { width: 1420, height: 900 } });
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('dialog', (d) => d.accept());
  pg.setDefaultTimeout(4000);
  const q = (s) => pg.locator(s);
  const act = (a) =>
    q('[data-act="' + a + '"]:visible')
      .first()
      .click();
  const out = path.resolve('build/test');
  fs.mkdirSync(out, { recursive: true });
  const save = async (action, name) => {
    const file = path.join(out, name);
    const waiter = pg.waitForEvent('download');
    await act(action);
    await (await waiter).saveAs(file);
    return file;
  };
  try {
    await pg.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await pg.evaluate((changes) => {
      const draft = agentCandidate(blank('Flooring'), changes).draft;
      replaceProject(draft);
    }, changes);
    const alternatives = await pg.evaluate(() => {
      const demo = structuredClone(p);
      const s = demo.schemas[0],
        c = s.cells[1];
      demo.variables.push({ name: 'WoodList', id: uid(), value: ['Ash', 'Oak', 'Ash', ''] });
      demo.global.cells = [{ id: uid(), name: 'Tile', type: 'Text', x: 0, y: 0, value: 'Slate' }];
      demo.global.ranges = [{ id: uid(), name: 'TileList', x: 0, y: 0, w: 1, h: 2 }];
      c.rules.options = compile(demo, s, '=IF(A1="Wood",WoodList,Global.TileList)', c);
      const d = fresh(demo),
        rec = d.instances[0];
      const choose = (kind) => {
        rec.values[s.cells[0].id] = kind;
        return calculate(demo, d.instances).cells[rec.id][c.id];
      };
      const a = choose('Wood'),
        b = choose('Tile');
      c.rules.options = compile(demo, s, '=1', c);
      const bad = choose('Wood');
      return [a.options, b.options, bad.error];
    });
    assert.deepEqual(alternatives, [
      ['Ash', 'Oak'],
      ['Slate'],
      'options · Options must return a list or range',
    ]);
    const checks = await pg.evaluate(() => {
      const before = JSON.stringify(p);
      const s = agentSimulate(p, {
        actions: [
          { action: 'check_options', schema: 'Kitchen', cell: 'Material', expected: [] },
          { action: 'set_value', schema: 'Kitchen', cell: 'Kind', value: 'Wood' },
          {
            action: 'check_options',
            schema: 'Kitchen',
            cell: 'Material',
            expected: ['Oak', 'Ash'],
          },
          { action: 'add_entry', page: 'Plan', slot: 'Rooms', schema: 'Kitchen', as: 'second' },
          { action: 'check_visible', entry: 'second', cell: 'Area', expected: false },
          { action: 'set_value', entry: 'second', cell: 'Kind', value: 'Tile' },
          { action: 'check_options', entry: 'second', cell: 'Material', expected: ['Slate'] },
          { action: 'check_value', schema: 'Totals', cell: 'SquareFeet', expected: 240 },
        ],
      });
      return [s, before === JSON.stringify(p)];
    });
    assert.ok(checks[0].passed && checks[1], JSON.stringify(checks));
    await q('[data-xy="1,0"]').click();
    await act('fx:options');
    await q('textarea[name=expr]').fill('=UNIQUE(FILTER(Rates.Material,Rates.Group=A1))');
    await q('dialog footer .primary').click();
    await q('[data-xy="0,1"]').click();
    await act('toggle:calculationOnly');
    assert.equal(await q('[data-xy="0,1"][data-calculation-only]').count(), 1);
    await act('undo');
    await act('section:Pages');
    await pg.getByTitle('Edit slot', { exact: true }).first().click();
    assert.equal(await q('[name=cardTitle]').inputValue(), '=RoomName');
    await q('[name=startCollapsed]').check();
    await q('dialog footer .primary').click();
    const project = await save('save', 'collection.json');
    const open = pg.waitForEvent('filechooser');
    await act('open');
    await (await open).setFiles(project);
    await q('.canvas').waitFor();
    await act('preview');
    assert.equal(await q('.entry-body:visible').count(), 0);
    await q('.card-toggle').click();
    assert.equal(await q('.card td').count(), 6);
    await act('back');
    const file = await save('publish', 'collection.html');
    await pg.goto(pathToFileURL(file).href);
    const card = q('.card'),
      toggle = q('.card-toggle');
    assert.match(await toggle.innerText(), /120 sq ft/);
    assert.equal(await q('.entry-body:visible').count(), 0);
    await toggle.click();
    const field = (name) => q('[aria-label="' + name + '"]:visible').first();
    const choices = (name) => field(name).locator('option').allTextContents();
    assert.equal(await q('[aria-label=Area]').count(), 0);
    assert.deepEqual(await choices('Material'), ['No options yet']);
    await field('Kind').selectOption('Wood');
    assert.deepEqual(await choices('Material'), ['Select…', 'Oak', 'Ash']);
    for (const f of ['Material', 'Clear', 'First']) await field(f).selectOption('Oak');
    await field('Kind').selectOption('Tile');
    assert.equal(await field('Material').inputValue(), 'Oak');
    assert.match((await choices('Material')).join(' '), /unavailable/);
    assert.equal(await field('Clear').inputValue(), '');
    assert.equal(await field('First').inputValue(), 'Slate');
    await field('Material').selectOption('Slate');
    await field('Length').fill('14');
    assert.match(await toggle.innerText(), /168 sq ft/);
    await q('[data-act^="add:"]').click();
    await q('[data-act^="choose:"]').click();
    assert.equal(await card.count(), 2);
    assert.equal(await q('.entry-body:visible').count(), 1);
    await field('RoomName').fill('Pantry');
    assert.deepEqual(await choices('Pick'), ['Select…', 'Kitchen', 'Pantry']);
    await field('Kind').selectOption('Wood');
    await field('Material').selectOption('Ash');
    await toggle.first().click();
    assert.equal(await field('Material').inputValue(), 'Slate');
    assert.match(await q('article').innerText(), /288/);
    const doc = JSON.parse(fs.readFileSync(await save('copy', 'collection-doc.json')));
    assert.equal(doc.instances.length, 3);
    assert.equal(Object.values(doc.instances[0].values).includes(168), false);
    const projectData = JSON.parse(fs.readFileSync(project));
    const hidden = projectData.schemas[0].cells.find((c) => c.name === 'Area');
    assert.ok(hidden.calculationOnly);
    assert.equal(Object.hasOwn(doc.instances[0].values, hidden.id), false);
    await card.last().getByText('Remove').click();
    assert.deepEqual(await choices('Pick'), ['Select…', 'Kitchen']);
    assert.deepEqual(errors, []);
    console.log(
      'Collection cards, dynamic options, simulation, choice policies and offline round trip passed',
    );
  } catch (e) {
    console.error(
      errors,
      await q('#toast')
        .textContent()
        .catch(() => ''),
    );
    throw e;
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
