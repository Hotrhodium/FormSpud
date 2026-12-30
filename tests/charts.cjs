const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const out = path.resolve('build/test');
fs.mkdirSync(out, { recursive: true });

async function test() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 850 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('dialog', (d) => d.accept());
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => {
      if (req.url().startsWith('http')) errors.push(req.url());
    });
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const loc = (q) => page.locator(q);
    const act = (a) => loc(`[data-act="${a}"]:visible`).first().click();
    const goto = (file) => page.goto(pathToFileURL(path.resolve(file)).href);
    const download = async (action, file) => {
      const task = page.waitForEvent('download');
      await act(action);
      await (await task).saveAs(path.join(out, file));
    };
    const field = (name) => loc(`#dialog [name="${name}"]`);
    const type = async (kind) => {
      await loc(`[name=chartType][value=${kind}]+span`).click();
      assert.equal(await loc('.chart-sample .chart').getAttribute('data-chart-type'), kind);
    };
    const submit = () => loc('dialog footer .primary').click();
    const chart = (kind) => loc(`.player [data-chart-type=${kind}]`);
    const data = (kind) => chart(kind).locator('tbody td').allTextContents();
    const studio = 'dist/index.html';
    await goto(studio);
    await act('use:house-estimator');
    await loc('.slot [title="Edit slot"]').last().click();
    await type('donut');
    assert.equal(await loc('.chart-sample .chart-center b').textContent(), '260');
    assert.deepEqual(await loc('.chart-sample li small').allTextContents(), ['69.2%', '30.8%']);
    await field('target').selectOption({ label: 'Kitchen' });
    await field('by').selectOption({ label: 'FlooringType' });
    await field('metric').selectOption({ label: 'SqrFt' });
    assert.equal(await loc('.chart-sample .chart-center b').textContent(), '180');
    await field('legend').uncheck();
    assert.equal(await field('values').isVisible(), false);
    assert.equal(await loc('.chart-sample li').count(), 0);
    await field('legend').check();
    await submit();
    await act('preview');
    await page.getByRole('button', { name: 'Rooms', exact: true }).click();
    await page.getByLabel('Length', { exact: true }).first().fill('20');
    await page.getByRole('button', { name: 'Estimate', exact: true }).click();
    assert.deepEqual(await data('donut'), ['240']);
    console.log('Calculated schema cells and original category totals passed');

    await goto(studio);
    await act('use:budget');
    // Keep the original unconfigured chart and add four independent slots.
    for (const kind of ['vertical', 'line', 'pie', 'donut']) {
      await loc('.listpage .add-link').first().click();
      await field('kind').selectOption('Chart');
      await type(kind);
      const radial = ['pie', 'donut'].includes(kind);
      assert.equal(await field('percentages').isVisible(), radial);
      assert.equal(await field('legend').isVisible(), radial);
      await field('title').fill(kind + ' <test>');
      if (kind === 'vertical') {
        await field('target').selectOption({ index: 1 });
        await field('aggregate').selectOption('average');
        await field('order').selectOption('descending');
      }
      if (kind === 'line') {
        await field('palette').selectOption('Ocean');
        await field('order').selectOption('label');
        await loc('.chart-style summary').click();
        await field('chartWidth').fill('640');
        await field('chartHeight').fill('160');
        await field('xTitle').fill('Expense group');
        await field('yTitle').fill('Monthly cost');
      }
      if (kind === 'pie') await field('aggregate').selectOption('count');
      if (kind === 'donut') {
        await field('aggregate').selectOption('count');
        await field('aggregate').selectOption('sum');
        await field('chartColor').first().fill('#cf7742');
        assert.equal(await field('palette').inputValue(), 'Custom');
      }
      await submit();
    }
    await download('save', 'charts.json');
    const stored = JSON.parse(fs.readFileSync(path.join(out, 'charts.json')));
    const [collection, , legacy, vertical, line, pie, donut] = stored.pages[0].slots;
    assert.equal(legacy.chart, undefined);
    assert.equal(vertical.target, collection.id);
    assert.equal(line.chart.width, 640);
    assert.equal(pie.metric, undefined);
    assert.equal(donut.chart.colors[0], '#cf7742');
    const picker = page.waitForEvent('filechooser');
    await act('open');
    await (await picker).setFiles(path.join(out, 'charts.json'));
    await loc('.sidebar [data-act="section:Schemas"].active').waitFor();
    await act('section:Pages');
    await loc('.slot [title="Edit slot"]').last().click();
    assert.equal(await field('palette').inputValue(), 'Custom');
    assert.equal(await field('chartColor').first().inputValue(), '#cf7742');
    await submit();
    await act('preview');
    assert.equal(await loc('.player .chart').count(), 5);
    assert.equal(await chart('line').locator('circle').count(), 1);
    assert.deepEqual(await data('pie'), ['1']);
    assert.equal(await chart('donut').locator('path').getAttribute('fill'), '#cf7742');
    await act('back');
    await download('publish', 'charts.html');
    await goto(path.join(out, 'charts.html'));
    assert.equal(await chart('horizontal').locator('.barrow').count(), 1);
    assert.equal(await chart('line').locator('h3').textContent(), 'line <test>');
    assert.equal(await chart('line').locator('polyline').getAttribute('stroke'), '#165b82');
    assert.equal(
      await chart('line')
        .locator('.chart-plot')
        .evaluate((n) => n.clientHeight),
      160,
    );
    assert.equal((await chart('line').boundingBox()).width, 640);
    assert.equal(await chart('line').locator('strong').textContent(), 'Expense group');
    const amount = loc('.player [aria-label=Amount]');
    await amount.first().fill('0');
    assert.match(await chart('donut').innerText(), /positive value/);
    await amount.first().fill('-24');
    assert.match(await chart('donut').innerText(), /nonnegative/);
    assert.deepEqual(await data('line'), ['-$24.00']);
    assert.equal(await chart('vertical').locator('rect').getAttribute('height'), '100%');
    await amount.first().fill('100');
    async function addExpense(value, group) {
      await loc('[data-act^="add:"]').click();
      await loc('dialog [data-act^="choose:"]').click();
      await amount.last().fill(value);
      if (group) await loc('.player [aria-label=GroupName]').last().selectOption(group);
    }
    await addExpense('300');
    await addExpense('200', 'Groceries');
    assert.deepEqual(await data('horizontal'), ['$400.00', '$200.00']);
    assert.deepEqual(await data('vertical'), ['$200.00', '$200.00']);
    assert.deepEqual(await data('line'), ['$200.00', '$400.00']);
    assert.deepEqual(await data('pie'), ['2', '1']);
    assert.equal(await chart('donut').locator('path').count(), 2);
    assert.equal(await chart('donut').locator('.chart-center b').textContent(), '$600.00');
    await chart('donut').locator('summary').click();
    await amount.first().fill('120');
    assert.ok(await chart('donut').locator('table').isVisible());
    assert.deepEqual(await data('donut'), ['$420.00', '$200.00']);
    await page.setViewportSize({ width: 375, height: 750 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await download('html', 'charts-filled.html');
    await goto(path.join(out, 'charts-filled.html'));
    assert.deepEqual(await data('donut'), ['$420.00', '$200.00']);
    const checks = await page.evaluate(() => {
      const s = project.pages[0].slots.find((slot) => slot.chart?.type === 'vertical');
      const source = chartSource(project, s.target);
      const copy = structuredClone(doc);
      // Another collection's entry has the same schema and must stay out of the results.
      copy.instances.push({ ...copy.instances[0], slotId: uid() });
      const r = calculate(project, copy.instances);
      const values = (aggregate, order) =>
        chartPoints(project, copy, r, { ...s, chart: { ...s.chart, aggregate, order } }, source);
      const invalid = (patch) => validChartOptions({ ...s.chart, ...patch });
      return {
        minimum: values('min', 'ascending'),
        maximum: values('max', 'descending'),
        rejected: [
          invalid({ type: 'unknown' }),
          invalid({ colors: ['red'] }),
          invalid({ height: 0 }),
          invalid({ background: 'url()' }),
        ],
        missing: validChartSource(project, { ...s, metric: uid() }),
      };
    });
    assert.deepEqual(checks.minimum, [
      { label: 'Housing', value: 120 },
      { label: 'Groceries', value: 200 },
    ]);
    assert.deepEqual(checks.maximum, [
      { label: 'Housing', value: 300 },
      { label: 'Groceries', value: 200 },
    ]);
    assert.deepEqual(checks.rejected, [false, false, false, false]);
    assert.equal(checks.missing, false);
    for (let n = 0; n < 3; n++) await loc('[data-act^="delete:"]').first().click();
    assert.equal(await loc('.player .chart p').filter({ hasText: 'No records yet.' }).count(), 5);
    console.log(
      'Five types, numeric and count calculations, invalid proportions, responsive layout, offline JSON and HTML round trips passed',
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
test().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
