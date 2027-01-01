const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const studio = pathToFileURL(path.resolve('dist/index.html')).href;
const dir = path.resolve('build/test');
fs.mkdirSync(dir, { recursive: true });
const file = (name) => path.join(dir, name);
const errors = [];
const proposal = {
  changes: [
    { op: 'create_variable', name: 'Discount', value: 5 },
    { op: 'create_variable', name: 'Media', value: ['Book', 'Print'] },
    {
      op: 'create_table',
      name: 'Prices',
      columns: [
        { name: 'Item', type: 'Text' },
        { name: 'Price', type: 'Currency' },
      ],
      rows: [
        ['Book', 15],
        ['Print', 8],
      ],
    },
    {
      op: 'create_category',
      name: 'Items',
      fields: [
        { name: 'Cost', type: 'Currency' },
        { name: 'Kind', type: 'List' },
      ],
    },
    {
      op: 'create_schema',
      name: 'Product',
      category: 'Items',
      cells: [
        { address: 'A1', label: 'Total', bold: true, color: '#fff3c0' },
        { address: 'B1', name: 'Cost', type: 'Currency', formula: '=B2*Price' },
        { address: 'B2', name: 'Units', value: 4, required: true },
        { address: 'B3', name: 'Price', type: 'Currency', value: 15 },
        { address: 'B4', name: 'Kind', type: 'List', list: 'Media', value: 'Book' },
      ],
    },
    {
      op: 'set_expression',
      schema: 'Product',
      address: 'B2',
      attribute: 'valid',
      formula: '=Value>0',
    },
    {
      op: 'create_schema',
      name: 'Summary',
      cells: [
        { address: 'A1', name: 'Total', type: 'Currency', formula: '=SUM(Items.Cost)-Discount' },
      ],
    },
    { op: 'create_page', name: 'Compare' },
    { op: 'add_slot', page: 'Compare', kind: 'Collection', target: 'Items', initial: ['Product'] },
    { op: 'add_slot', page: 'Compare', kind: 'Schema', target: 'Summary' },
    {
      op: 'add_slot',
      page: 'Compare',
      kind: 'Chart',
      target: 'Items',
      by: 'Kind',
      metric: 'Cost',
      chartType: 'pie',
    },
    { op: 'create_workflow', name: 'Report', schema: 'Summary', fields: ['Total'] },
    { op: 'add_slot', page: 'Compare', kind: 'Button', target: 'Report' },
    { op: 'update_branding', publisher: 'Example', header: '#203454', license: 'Example license' },
  ],
};
function draftStub() {
  const registry = new Map();
  window.stubTools = registry;
  Object.defineProperty(window, 'toolManager', {
    configurable: true,
    value: {
      async registerTool(tool) {
        const nlp = tool.naturalLanguageProperties;
        if (
          !nlp.description ||
          nlp.outputSchema.type !== 'object' ||
          nlp.inputSchema.type !== 'object' ||
          tool.exposedToOrigins.length ||
          tool.composedUnderAncestorOrigins.length ||
          !tool.signal
        )
          throw Error('Invalid draft registration');
        if (window.breakAt === tool.name) throw Error('Mock registration failure');
        registry.set(tool.name, tool);
        tool.signal.addEventListener('abort', () => registry.delete(tool.name));
      },
    },
  });
}
async function exercise(browser, modern) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 830 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  page.setDefaultTimeout(4500);
  if (modern) await page.addInitScript(draftStub);
  const act = (a) =>
    page
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .click();
  const ask = (name, args = {}) =>
    page.evaluate(
      async ([name, args]) => {
        if (window.stubTools) {
          window.agentCall = new AbortController();
          const tool = stubTools.get(name);
          return tool.execute(args, { signal: agentCall.signal });
        }
        const mc = document.modelContext;
        const t = (await mc.getTools()).find((t) => t.name === name);
        const raw = await mc.executeTool(
          t,
          typeof t.inputSchema === 'string' ? JSON.stringify(args) : args,
        );
        const reply = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return JSON.parse(reply.content[0].text);
      },
      [name, args],
    );
  const count = () =>
    page.evaluate(async () =>
      window.stubTools ? stubTools.size : (await document.modelContext.getTools()).length,
    );
  const snapshot = () => page.evaluate(() => JSON.stringify(p));
  const enable = async (edit = false) => {
    await act('webmcp');
    if (edit) await page.check('[name=agentMode][value=edit]');
    await act('enableMcp');
    await page.locator('.agent-button.connected').waitFor();
  };
  if (modern) {
    await page.route('https://demo.test/**', (route) => {
      const url = new URL(route.request().url());
      const f = path.resolve(
        'build/site',
        url.pathname === '/' ? 'index.html' : url.pathname.slice(1),
      );
      return fs.existsSync(f) ? route.fulfill({ path: f }) : route.fulfill({ status: 404 });
    });
  }
  await page.goto(modern ? 'https://demo.test/' : studio);
  if (
    !modern &&
    !(await page.evaluate(
      () => document.modelContext?.executeTool !== undefined && !window.toolManager,
    ))
  ) {
    await page.close();
    console.log('Legacy interface absent. Skipping native document.modelContext coverage.');
    return;
  }
  assert.equal(await count(), 0);
  await act('new');
  await page.locator('dialog [name=name]').fill('Comparisons');
  await page.locator('dialog footer .primary').click();
  assert.equal(await count(), 0);
  await enable();
  assert.equal(await count(), 7);
  assert.equal((await ask('get_capabilities')).data.access, 'read only');
  assert.deepEqual((await ask('get_project_summary')).data.pages, []);
  await act('webmcp');
  await act('revokeMcp');
  assert.equal(await count(), 0);
  if (modern) {
    await page.evaluate(() => (window.breakAt = 'get_schema'));
    await act('webmcp');
    await act('enableMcp');
    await page.locator('#toast').filter({ hasText: 'registration failure' }).waitFor();
    assert.equal(await count(), 0);
    await page.evaluate(() => delete window.breakAt);
  }
  await enable(true);
  assert.equal(await count(), 9);
  const start = await snapshot();
  const apply = (args) => ask('apply_project_changes', args);
  const dry = await apply({ ...proposal, dryRun: true });
  assert.equal(dry.ok, true, JSON.stringify(dry));
  assert.equal(await snapshot(), start);
  for (const changes of [
    [
      { op: 'create_variable', name: 'Name', value: 1 },
      { op: 'create_variable', name: 'NAME', value: 2 },
    ],
    [{ op: 'create_schema', name: 'Bad', cells: [{ address: 'B2', formula: '=BadName+1' }] }],
    [
      {
        op: 'create_schema',
        name: 'Cycle',
        cells: [
          { address: 'A1', formula: '=B1' },
          { address: 'B1', formula: '=A1' },
        ],
      },
    ],
    [
      {
        op: 'create_workflow',
        name: 'Post',
        schema: 'A',
        fields: ['Name'],
        url: 'https://example.org',
      },
    ],
    [{ op: 'create_variable', name: 'x', value: 1, extra: true }],
    [{ op: 'delete_page' }],
  ]) {
    const reply = await apply({ changes, dryRun: true });
    assert.equal(reply.ok, false, JSON.stringify(reply));
    assert.equal(await snapshot(), start);
  }
  let task = apply(proposal);
  await page.locator('.mcp-review').waitFor();
  await page.evaluate(() => document.querySelector('[data-act=approveMcp]').click());
  assert.equal(await snapshot(), start);
  await act('declineMcp');
  assert.equal((await task).ok, false);
  if (modern) {
    task = apply(proposal);
    await page.locator('.mcp-review').waitFor();
    await page.evaluate(() => agentCall.abort());
    assert.equal((await task).ok, false);
    assert.equal(await snapshot(), start);
    task = apply(proposal);
    await page.locator('.mcp-review').waitFor();
    await page.evaluate(() => (p.about = 'Concurrent edit'));
    await act('approveMcp');
    assert.match((await task).error, /changed/);
    await page.evaluate(() => (p.about = ''));
  }
  task = apply(proposal);
  await page.locator('.mcp-review').waitFor();
  if (!modern) await page.locator('#dialog').screenshot({ path: file('mcpReview.png') });
  await act('approveMcp');
  const accepted = await task;
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.equal(await page.evaluate(() => historyBack.length), 1);
  assert.equal((await ask('validate_project')).data.ready, true);
  assert.equal(
    (await ask('get_schema', { schema: 'Product' })).data.cells[1].rules.value.dependencies.length,
    2,
  );
  const preview = await ask('preview_page', { page: 'Compare' });
  assert.equal(preview.data.slots[0].inputs.find((x) => x.name === 'Units').value, '4');
  assert.match(preview.data.slots[1].text, /55.00/);
  assert.equal(await count(), 9);
  const sim = await ask('simulate_document', {
    inputs: [{ schema: 'Product', cell: 'Units', value: 10 }],
    checks: [{ schema: 'Summary', cell: 'Total', expected: 145 }],
  });
  assert.equal(sim.data?.passed, true, JSON.stringify(sim));
  const beforeSimulation = await snapshot();
  const capabilities = (await ask('get_capabilities')).data;
  for (const name of ['MEDIAN', 'MAXIFS', 'MINIFS', 'CEILING'])
    assert.ok(capabilities.functions.includes(name));
  const scenario = await ask('simulate_document', {
    actions: [
      { action: 'check_available_schemas', page: 'Compare', slot: 'Items', expected: ['Product'] },
      { action: 'add_entry', page: 'Compare', slot: 'Items', schema: 'Product', as: 'second' },
      { action: 'check_options', entry: 'second', cell: 'Kind', expected: ['Book', 'Print'] },
      { action: 'set_value', entry: 'second', cell: 'Units', value: 0 },
      { action: 'check_validation', entry: 'second', cell: 'Units', expected: false },
      { action: 'check_visible', entry: 'second', cell: 'Units', expected: true },
      { action: 'check_enabled', entry: 'second', cell: 'Units', expected: true },
      { action: 'set_value', entry: 'second', cell: 'Units', value: 2 },
      { action: 'check_value', schema: 'Summary', cell: 'Total', expected: 85 },
      { action: 'remove_entry', entry: 'second' },
    ],
    checks: [{ schema: 'Summary', cell: 'Total', expected: 55 }],
  });
  assert.equal(scenario.data?.passed, true, JSON.stringify(scenario));
  for (const action of [
    { action: 'remove_entry', schema: 'Summary' },
    { action: 'set_value', schema: 'Product', cell: 'Kind', value: 'Missing' },
    { action: 'add_entry', page: 'Compare', slot: 'Items', schema: 'Summary', as: 'bad' },
  ])
    assert.equal((await ask('simulate_document', { actions: [action] })).ok, false);
  assert.equal(await snapshot(), beforeSimulation);
  assert.equal(
    (await ask('evaluate_expression', { schema: 'Product', formula: '=Units*Price' })).data.value,
    60,
  );
  const built = await snapshot();
  await page.keyboard.press('Control+z');
  assert.equal(await snapshot(), start);
  await page.keyboard.press('Control+y');
  assert.equal(await snapshot(), built);
  const batch = Array.from({ length: 70 }, (_, i) => ({ address: 'C' + (i + 1), value: i }));
  task = apply({ changes: [{ op: 'update_cells', schema: 'Product', cells: batch }] });
  await act('approveMcp');
  assert.equal((await task).data.count, 70);
  await page.keyboard.press('Control+z');
  assert.equal(await snapshot(), built);
  let downloads = 0;
  page.on('download', () => downloads++);
  task = ask('request_export', { format: 'html' });
  await page.locator('.mcp-review').waitFor();
  await page.keyboard.press('Escape');
  assert.equal((await task).ok, false);
  assert.equal(downloads, 0);
  for (const format of ['html', 'project']) {
    const download = page.waitForEvent('download');
    task = ask('request_export', { format });
    await act('approveMcp');
    assert.equal((await task).ok, true);
    const f = await download;
    const text = fs.readFileSync(await f.path(), 'utf8');
    assert.doesNotMatch(
      text,
      /studioMcp|registerTool|modelContext|agentCandidate|toolManager|apply_project_changes/,
    );
    if (format === 'html') await f.saveAs(file('webmcp.html'));
  }
  if (modern) await page.evaluate(() => (window.oldTool = stubTools.get('get_project_summary')));
  await act('preview');
  assert.equal(await count(), 0);
  if (modern) assert.equal(await page.evaluate(async () => (await oldTool.execute({})).ok), false);
  await act('back');
  await enable(true);
  await act('home');
  assert.equal(await count(), 0);
  await page.goto(pathToFileURL(file('webmcp.html')).href);
  assert.equal(await count(), 0);
  assert.match(await page.locator('article').innerText(), /55.00/);
  await page.close();
  console.log(
    modern
      ? 'Draft registration and cancellation contract passed'
      : 'Native document.modelContext registration, execution and removal passed',
  );
}
async function main() {
  const options = {
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--enable-blink-features=WebMCP'],
  };
  const b = await chromium.launch(options);
  try {
    await exercise(b, false);
    await exercise(b, true);
    const pg = await b.newPage();
    await pg.addInitScript(() => {
      for (const [obj, key] of [
        [document, 'modelContext'],
        [window, 'toolManager'],
      ])
        Object.defineProperty(obj, key, { value: undefined });
    });
    await pg.goto(studio);
    await pg.click('[data-act="use:quote"]');
    await pg.click('[data-act=webmcp]');
    assert.match(await pg.locator('dialog').innerText(), /Unavailable/);
    assert.equal(await pg.locator('[data-act=enableMcp]').count(), 0);
    const guide = pg.waitForEvent('download');
    await pg.click('[data-act=agentGuide]');
    assert.deepEqual(
      fs.readFileSync(await (await guide).path()),
      fs.readFileSync('docs/webmcp.md'),
    );
    const container = await b.newPage();
    container.setDefaultTimeout(4000);
    await container.addInitScript(draftStub);
    await container.route('https://studio.test/**', (r) =>
      r.request().url().endsWith('/inside')
        ? r.fulfill({ path: path.resolve('dist/index.html') })
        : r.fulfill({
            contentType: 'text/html',
            body: '<iframe width="1100" height="760" src="/inside"></iframe>',
          }),
    );
    await container.goto('https://studio.test/host');
    const framed = container.frameLocator('iframe');
    await framed.locator('[data-act="use:quote"]').click();
    await framed.locator('[data-act=webmcp]').click();
    assert.match(await framed.locator('dialog').innerText(), /own tab/);
    assert.equal(await framed.locator('[data-act=enableMcp]').count(), 0);
    console.log('Disabled browser, offline guide and framed Studio checks passed');
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e.message.slice(0, 800), e.stack?.split('\n').slice(-4));
  process.exitCode = 1;
});
