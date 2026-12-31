const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const out = path.resolve('build/test');
fs.mkdirSync(out, { recursive: true });
async function test() {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  const pg = await b.newPage({ offline: true, viewport: { width: 1380, height: 880 } });
  const errors = [];
  pg.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  pg.on('dialog', (d) => d.accept());
  pg.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url());
  });
  pg.setDefaultTimeout(3500);
  const q = (s) => pg.locator(s);
  const act = (a) => q(`[data-act="${a}"]:visible`).first().click();
  const field = (name) => q(`dialog [name="${name}"]`);
  const submit = () => q('dialog footer .primary').click();
  const cell = (x, y) => q(`[data-xy="${x},${y}"]`);
  const enter = async (el, v) => {
    await el.fill(v);
    await el.press('Enter');
  };
  const fill = async (x, y, v) => {
    await cell(x, y).click();
    await enter(q('#formula'), v);
  };
  const calc = async (expr, expected) => {
    await fill(3, 0, '=' + expr);
    assert.equal(
      await cell(3, 0).innerText(),
      expected,
      expr + ' · ' + (await cell(3, 0).getAttribute('title')),
    );
  };
  const paste = (plain, html = '', compact) =>
    pg.evaluate(
      ([plain, html, compact]) => {
        const clip = new DataTransfer();
        clip.setData('text/plain', plain);
        if (compact)
          clip.setData(
            'application/x-vnd.google-spreadsheet-compact-table+json',
            JSON.stringify(compact),
          );
        if (html) clip.setData('text/html', html);
        document.activeElement.dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip }),
        );
      },
      [plain, html, compact],
    );
  const save = async (a, file) => {
    const request = pg.waitForEvent('download');
    await act(a);
    await (await request).saveAs(path.join(out, file));
  };
  try {
    await pg.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    assert.equal(
      await q('a.repo').first().getAttribute('href'),
      'https://github.com/Hotrhodium/FormSpud',
    );
    await act('use:house-estimator');
    await act('section:Tables');
    await pg.screenshot({ path: path.join(out, 'table.png') });
    assert.equal(await q('.computed').first().innerText(), '$8.50');
    await act('data:new');
    await field('name').fill('Rates');
    await field('data').fill(
      'Material\tGrade\tPrice\tSKU\nCarpet\tBasic\t3\tC001\nOak\tBasic\t7\tH001\nOak\tPremium\t12\tH002',
    );
    await submit();
    await enter(q('[aria-label="Row name 1"]'), 'CarpetBasic');
    await enter(q('[aria-label="Row name 2"]'), 'OakBasic');
    await enter(q('[aria-label="Row name 3"]'), 'OakPremium');
    await act('data:column');
    await field('name').fill('Total');
    await field('type').selectOption('Number');
    await field('formula').fill('=This.Price*2');
    await submit();
    assert.deepEqual(await q('.computed').allInnerTexts(), ['6', '14', '24']);
    await act('section:Global Workspace');
    await calc('Rates.OakPremium.Price', '12');
    await calc('LOOKUP(Rates.Material,Rates.SKU,"H002")', 'Oak');
    await calc('LOOKUP(Rates.Total,Rates.Material,"Oak",Rates.Grade,"Premium")', '24');
    await calc('XLOOKUP("C001",Rates.SKU,Rates.Total)', '6');
    await calc('LOOKUP(Rates.OakBasic,Rates.OakPremium,12)', '7');
    await calc('INTERSECT(Rates,"OakPremium","Total")', '24');
    await calc('LOOKUP(Rates.Price,Rates.Material,"Oak")', '#MULTIPLE!');
    await calc('LOOKUP(Rates.Price,Rates.Material,"Missing")', '#N/A');
    await calc('IFERROR(XLOOKUP("None",Rates.SKU,Rates.Price),-1)', '-1');
    await calc('COUNTIFS(Rates.Material,"Oak",Rates.Price,">8")', '1');
    await calc('SUMIF(Rates.Material,"Oak",Rates.Price)', '19');
    await calc('SUMIFS(Rates.Price,Rates.Material,"Oak",Rates.Grade,"Basic")', '7');
    await calc('AVERAGEIF(Rates.Material,"Oak",Rates.Price)', '9.5');
    await calc('SUM(FILTER(Rates.Price,Rates.Price>5))', '19');
    await calc('TEXTJOIN(", ",TRUE,UNIQUE(Rates.Material))', 'Carpet, Oak');
    await calc('UPPER(LEFT("abc",2))&" "&LOWER("XY")', 'AB xy');
    await calc('TRIM(CONCAT("  ",SUBSTITUTE("aaa","a","b")," ",RIGHT("Food",2)))', 'bbb od');
    await calc('LEN("🌱")&" / "&2+3', '1 / 5');
    await calc('TaxRate*10', '#NAME?');
    await fill(0, 3, '2');
    await enter(q('[data-prop=name]'), 'TaxRate');
    assert.equal(await cell(3, 0).innerText(), '20');
    await fill(0, 4, '4');
    await cell(0, 3).click();
    await pg.keyboard.press('Shift+ArrowDown');
    await act('range');
    assert.equal(await field('area').inputValue(), 'A4:A5');
    await field('name').fill('Fees');
    await submit();
    await calc('SUM(Fees)', '6');
    await calc('SUM(A4:A5)', '6');
    await calc('$A$4+A5', '6');
    await q('[data-row="3"]').click({ button: 'right' });
    await q('dialog [data-act="axis:before"]').click();
    await cell(3, 0).click();
    assert.equal(await q('#formula').inputValue(), '=$A$5+A6');
    await q('[data-col="0"]').click();
    await act('axis:before');
    await cell(4, 0).click();
    assert.equal(await q('#formula').inputValue(), '=$B$5+B6');
    await q('[data-row="4"]').click();
    await act('axis:delete');
    assert.equal(await cell(4, 0).innerText(), '#REF!');
    await act('undo');
    assert.equal(await cell(4, 0).innerText(), '6');
    await act('undo');
    await calc('SUM(Fees)', '6');
    await q('[data-row="5"]').click();
    await act('axis:before');
    await fill(0, 5, '3');
    assert.equal(await cell(3, 0).innerText(), '9');
    await act('undo');
    await act('undo');
    await pg.screenshot({ path: path.join(out, 'workspace.png') });
    console.log('Tables, calculations, ranges and structural edits passed');
    await cell(0, 8).click();
    await paste(
      '5\t10\tother',
      `<style>.xl5{font-weight:bold;background-color:#ffcc00}</style><table><tr><td class="xl5" x:num="5">5.00</td><td data-sheets-formula="=R[0]C[-1]*2">10</td><td x:fmla="=B9+1">11</td><td data-sheets-formula="=R[0]C[9]">44</td></tr><tr><td colspan="2">Title</td><td data-sheets-formula="=UNKNOWNFUNC(5)">5</td><td data-sheets-formula="=MissingPrice">8</td></tr></table>`,
    );
    assert.equal(await cell(1, 8).innerText(), '10');
    assert.equal(await cell(2, 8).innerText(), '11');
    assert.equal(await cell(3, 8).innerText(), '#REF!');
    assert.equal(await cell(2, 9).innerText(), '#UNSUPPORTED!');
    assert.equal(await cell(3, 9).innerText(), '#NAME?');
    assert.equal(await cell(0, 9).getAttribute('colspan'), '2');
    assert.match(await cell(0, 8).getAttribute('style'), /#ffcc00/);
    await save('save', 'unresolved.json');
    await act('publish');
    assert.match(await q('dialog').innerText(), /UNKNOWNFUNC/);
    await pg.keyboard.press('Escape');
    await act('undo');
    await cell(0, 8).click();
    await paste('=FUTUREFUNC(9)\t=FutureName\t=A1');
    assert.equal(await cell(0, 8).innerText(), '#UNSUPPORTED!');
    assert.equal(await cell(1, 8).innerText(), '#NAME?');
    assert.equal(await cell(2, 8).innerText(), '#REF!');
    await act('undo');

    // D20:F22 pasted at A9. D20 is inside the source, A9 and B10 are
    // outside even though both positions are occupied at the destination.
    const sheets = {
      1: 1,
      2: [195, -8, 203],
      3: { 1: [1, 1, 1, 1, 1, 1, 1, 1, 1], 3: [5.75, 6, 6, 1, 1, 5, 5, 1, 5] },
      8: [
        '=ROUND(R20C[-1])',
        '=R[-1]C[0]+R9C1+R10C2',
        '=IFERROR(R1C1,0)',
        '=IF(FALSE,R1C1,7)',
        '=SUM(R20C4:R23C4)',
        '=MissingTotal',
        '=ROUND(R20C4)',
        '=R20C4&" A1 and R1C1"',
      ],
      9: [0, 6, 1, 2, 3, 4, 5, 7],
      15: { 1: 3, 2: 3, 3: 'D20:F22', 5: ['D20:F22'] },
      20: 9,
    };
    await cell(0, 8).click();
    await paste(
      'cached',
      '<table><tr><td style="font-weight:bold">6</td><td>6</td><td>6</td></tr><tr><td>1</td><td>1</td><td>5</td></tr><tr><td>5</td><td>1</td><td>5</td></tr></table>',
      sheets,
    );
    assert.equal(await cell(0, 8).innerText(), '5.75');
    assert.equal(await cell(1, 8).innerText(), '6');
    assert.equal(await cell(2, 8).innerText(), '6');
    assert.equal(await cell(2, 10).innerText(), '5.75 A1 and R1C1');
    for (const [x, y] of [
      [0, 9],
      [1, 9],
      [2, 9],
      [0, 10],
    ])
      assert.equal(await cell(x, y).innerText(), '#REF!');
    assert.equal(await cell(1, 10).innerText(), '#NAME?');
    const inspectFormula = async (x, y, expr) => {
      await cell(x, y).click();
      assert.equal(await q('#formula').inputValue(), expr);
    };
    await inspectFormula(1, 8, '=ROUND(A$9)');
    await inspectFormula(0, 10, '=SUM(#REF!($D$20:$D$23))');
    await inspectFormula(0, 9, '=A9+#REF!($A$9)+#REF!($B$10)');
    await enter(q('#formula'), '=A9+10+#REF!($B$10)');
    assert.equal(await cell(0, 9).innerText(), '#REF!');
    await enter(q('#formula'), '=A9+10+A9');
    assert.equal(await cell(0, 9).innerText(), '21.5');
    await act('undo');
    await act('undo');
    await act('undo');
    await cell(0, 8).click();
    await paste('', '', {
      1: 1,
      2: [195, -2, 203],
      3: { 1: [1, 1, 1], 3: [2, 4, 8] },
      8: ['=R[0]C[-1]*2'],
      9: [0, 0],
      15: { 1: 1, 2: 3, 3: 'A1:C1' },
      20: 3,
    });
    assert.equal(await cell(2, 8).innerText(), '8');
    await act('undo');
    await cell(0, 8).click();
    await paste('5\t=A9+Z90\t=IFERROR(A9+Z90,0)\t=SUM(A9:A10)');
    await inspectFormula(1, 8, '=A9+#REF!(Z90)');
    await inspectFormula(3, 8, '=SUM(#REF!(A9:A10))');
    assert.equal(await cell(2, 8).innerText(), '#REF!');
    await act('undo');
    await cell(0, 8).click();
    await paste('42', '', { ...sheets, 2: [-100000000, 203] });
    assert.equal(await cell(0, 8).innerText(), '42');
    await act('undo');
    console.log(
      'Google Sheets compact paste, address relocation, repeated formulas and external markers passed',
    );
    await pg.getByRole('button', { name: 'Kitchen', exact: true }).click();
    await fill(1, 7, '=TotalSqrFt+1');
    assert.equal(await cell(1, 7).innerText(), '#CYCLE!');
    await act('undo');
    await fill(4, 10, '=SUM(Global.Fees)+Rates.OakPremium.Total');
    assert.equal(await cell(4, 10).innerText(), '30');
    await act('section:Tables');
    await q('thead button').filter({ hasText: 'Price' }).click();
    await field('name').fill('UnitPrice');
    await submit();
    assert.equal(await q('.computed').last().innerText(), '24');
    await save('save', 'v1.json');
    const project = JSON.parse(fs.readFileSync(path.join(out, 'v1.json')));
    assert.equal(project.formspudVersion, '1.1.2');
    for (const version of [undefined, '2.0.0', '1.2.0']) {
      const picker = pg.waitForEvent('filechooser');
      await act('open');
      await (
        await picker
      ).setFiles({
        name: 'incompatible.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ ...project, formspudVersion: version })),
      });
      await q('#toast').filter({ hasText: 'versioned FormSpud' }).waitFor();
      assert.ok(await q('.data-page').isVisible());
    }
    const open = pg.waitForEvent('filechooser');
    await act('open');
    await (await open).setFiles(path.join(out, 'v1.json'));
    await q('.canvas').waitFor();
    await save('publish', 'v1.html');
    await pg.goto(pathToFileURL(path.join(out, 'v1.html')).href);
    await pg.getByRole('button', { name: 'Rooms', exact: true }).click();
    assert.match(await q('article').innerText(), /\$8.50/);
    await q('select[aria-label=FlooringType]').first().selectOption('Carpet');
    assert.match(await q('article').innerText(), /\$4.50/);
    await save('copy', 'v1-doc.json');
    const doc = JSON.parse(fs.readFileSync(path.join(out, 'v1-doc.json')));
    assert.equal(doc.formspudVersion, '1.1.2');
    assert.equal(doc.instances.length, 4);
    assert.deepEqual(errors, []);
    console.log('Rich clipboard, errors, cycles, offline publishing and customer records passed');
  } catch (error) {
    console.log(await q('#toast').textContent(), await q('dialog[open]').allInnerTexts());
    await pg.screenshot({ path: path.join(out, 'data-error.png') });
    throw error;
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
