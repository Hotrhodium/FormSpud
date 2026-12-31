type Incoming = {
  x: number;
  y: number;
  value: string;
  formula?: string;
  style?: Partial<Cell>;
  text?: boolean;
  boolean?: boolean;
};
function formulaKind(value: string): Kind {
  return /&|^=\s*(?:"|CONCAT\(|TEXTJOIN\(|LEFT\(|RIGHT\(|UPPER\(|LOWER\(|TRIM\(|SUBSTITUTE\()/i.test(
    value.replace(/[“”]/g, '"'),
  )
    ? 'Text'
    : 'Number';
}
function parseTSV(raw: string) {
  const rows: string[][] = [[]];
  let item = '',
    quoted = false;
  raw = raw.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"' && quoted && raw[i + 1] === '"') {
      item += '"';
      i++;
      continue;
    }
    if (ch === '"' && (quoted || (!item && raw.indexOf('"', i + 1) >= 0))) {
      quoted = !quoted;
      continue;
    }
    if (!quoted && (ch === '\n' || ch === '\t')) {
      rows.at(-1)!.push(item);
      item = '';
      if (ch === '\n') rows.push([]);
    } else item += ch;
  }
  rows.at(-1)!.push(item);
  return rows;
}
function pasteColor(raw: string) {
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(raw);
  if (rgb)
    return (
      '#' +
      rgb
        .slice(1)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
    );
  return color(raw) || undefined;
}
function importedStyle(td: HTMLElement, classes: Map<string, string>) {
  // Parse declarations in an inert template. Only FormSpud properties are copied.
  const style: Partial<Cell> = {};
  for (const el of [td, ...$$('span,b,strong,i,em', td)]) {
    const css = el.style;
    const inline = css.cssText;
    css.cssText = Array.from(el.classList, (c) => classes.get(c) || '').join(';') + ';' + inline;
    const fill = pasteColor(css.backgroundColor),
      ink = pasteColor(css.color);
    if (fill) style.color = fill;
    if (ink) style.ink = ink;
    if (['left', 'center', 'right'].includes(css.textAlign)) style.align = css.textAlign;
    if (css.fontWeight === 'bold' || Number(css.fontWeight) >= 600 || el.matches('b,strong'))
      style.bold = true;
    if (css.fontStyle === 'italic' || el.matches('em,i')) style.italic = true;
    if (/^\d+(\.\d+)?(pt|px)$/.test(css.fontSize))
      style.size = clamp(
        Math.round(parseFloat(css.fontSize) * (css.fontSize.endsWith('pt') ? 4 / 3 : 1)),
        10,
        36,
      );
    if (
      [css.borderTopStyle, css.borderBottomStyle, css.borderLeftStyle, css.borderRightStyle].some(
        (v) => v && v !== 'none',
      )
    )
      style.border = true;
  }
  return style;
}
function htmlCells(html: string): Incoming[] {
  if (html.length > 3000000) throw Error('Paste a smaller selection.');
  const template = document.createElement('template');
  template.innerHTML = html;
  const doc = template.content;
  const classes = new Map<string, string>();
  for (const el of $$('style', doc))
    for (const match of el.textContent!.matchAll(/\.([\w-]+)\s*\{([^{}]*)\}/g))
      classes.set(match[1], match[2]);
  const table = $<HTMLTableElement>('table', doc);
  const single = $('[data-sheets-formula],[data-sheets-value],[x\\:fmla]', doc);
  const rows = table ? Array.from(table.rows, (tr) => Array.from(tr.cells)) : single ? [[single]] : [];
  const data: Incoming[] = [],
    occupied = new Set<number>();
  for (const [y, row] of rows.entries()) {
    let x = 0;
    for (const td of row) {
      while (occupied.has(y * 256 + x)) x++;
      const w = Number(td.getAttribute('colspan') || 1),
        h = Number(td.getAttribute('rowspan') || 1);
      if (
        !Number.isInteger(w) ||
        !Number.isInteger(h) ||
        w < 1 ||
        w > 32 ||
        h < 1 ||
        h > 50 ||
        x + w > 256 ||
        y + h > 5000 ||
        occupied.size + w * h > 8000
      )
        throw Error('Check the size of the pasted cells or merges.');
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) occupied.add((y + j) * 256 + x + i);
      const style = importedStyle(td, classes);
      if (w > 1) style.w = w;
      if (h > 1) style.h = h;
      const meta = $('[data-sheets-formula],[data-sheets-value],[x\\:fmla]', td) || td;
      const formula =
        td.dataset.sheetsFormula ||
        meta.dataset.sheetsFormula ||
        td.getAttribute('x:fmla') ||
        meta.getAttribute('x:fmla');
      $$('script,style', td).forEach((el) => el.remove());
      $$('br', td).forEach((el) => el.replaceWith('\n'));
      const item: Incoming = { x, y, style, value: td.getAttribute('x:num') || td.textContent || '' };
      if (formula) item.formula = formula.startsWith('=') ? formula : '=' + formula;
      const encoded = td.dataset.sheetsValue || meta.dataset.sheetsValue;
      if (encoded) {
        try {
          const v = JSON.parse(encoded),
            type = v[1];
          if ([2, 3, 4].includes(type)) {
            item.boolean = type === 4;
            item.text = type === 2;
            item.value = item.boolean ? String(!!v[4]) : String(v[type] ?? '');
          }
        } catch {
          /* Use the displayed text when the source omits typed data. */
        }
      }
      if (!encoded && !item.formula && item.value.startsWith('=')) item.formula = item.value;
      data.push(item);
      x += w;
    }
  }
  return data;
}
function within(a: Rect, c: Position) {
  return c.x >= a.x && c.x < a.x + a.w && c.y >= a.y && c.y < a.y + a.h;
}
// Google Sheets exposes this private format on Chromium's ordinary paste event.
// Treat its cell stream as untrusted. Only combine it with a matching rectangle.
const sheetsMime = 'application/x-vnd.google-spreadsheet-compact-table+json';
function sourceAddress(raw: string) {
  // The source spreadsheet can be much larger than the destination sheetlet.
  const m = /^(\$?)([a-z]{1,3})(\$?)([1-9]\d{0,8})$/i.exec(raw);
  if (!m) return;
  const x = Array.from(m[2].toUpperCase()).reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0) - 1;
  return { x, y: Number(m[4]) - 1, lockX: !!m[1], lockY: !!m[3] };
}
function compactCells(json: string, rich: Incoming[]) {
  if (json.length > 4000000) throw Error('Select a smaller area.');
  const table = JSON.parse(json);
  const meta = table['15'],
    w = meta['2'],
    h = meta['1'];
  const [first, last, ...extra] = meta['3'].split(':');
  const start = sourceAddress(first),
    stop = sourceAddress(last ?? first);
  const size = w * h;
  if (
    table['1'] !== 1 ||
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    w > 256 ||
    h < 1 ||
    h > 5000 ||
    size > 8000 ||
    !start ||
    !stop ||
    extra.length ||
    stop.x - start.x + 1 !== w ||
    stop.y - start.y + 1 !== h ||
    (meta['5'] && meta['5'].length !== 1) ||
    (table['20'] !== undefined && table['20'] !== size)
  )
    throw Error('Unexpected Sheets selection');
  // Field 2 is row-major. A negative count repeats the following flags.
  // Bit 0 consumes a cached value, bit 3 consumes a formula index.
  if (!Array.isArray(table['2'])) throw Error('Missing Sheets cell map');
  const flags: number[] = [];
  let run = 0;
  for (const n of table['2']) {
    if (!Number.isSafeInteger(n) || n > 0x7fffffff || n < -size) throw Error('Invalid Sheets flags');
    if (n < 0) {
      if (run) throw Error('Invalid Sheets run');
      run = -n;
    } else {
      if (flags.length + (run || 1) > size) throw Error('Oversized Sheets run');
      for (let k = 0; k < (run || 1); k++) flags.push(n);
      run = 0;
    }
  }
  if (run || flags.length !== size) throw Error('Incomplete Sheets selection');

  const data = rich.length
    ? rich.map((item) => ({ ...item }))
    : flags.map((_, i): Incoming => ({ x: i % w, y: Math.floor(i / w), value: '' }));
  const cells = new Map<number, Incoming>();
  const covered = new Set<number>();
  for (const item of data) {
    const span = item.style?.w || 1,
      height = item.style?.h || 1;
    if (item.x + span > w || item.y + height > h) throw Error('Sheets HTML dimensions disagree');
    for (let y = item.y; y < item.y + height; y++)
      for (let x = item.x; x < item.x + span; x++) {
        const offset = y * w + x;
        if (covered.has(offset)) throw Error('Overlapping Sheets cells');
        covered.add(offset);
      }
    cells.set(item.y * w + item.x, item);
  }
  if (covered.size !== size) throw Error('Incomplete Sheets HTML');
  const values = table['3'] || {},
    kinds = values['1'] || [],
    numbers = values['3'] || [],
    texts = values['4'] || [];
  const formulas = table['8'] || [],
    indexes = table['9'] || [];
  if (![kinds, numbers, texts, formulas, indexes].every(Array.isArray))
    throw Error('Invalid Sheets data');
  let valueIndex = 0,
    num = 0,
    text = 0,
    fx = 0,
    expandedSize = 0;
  for (const [i, flag] of flags.entries()) {
    const item = cells.get(i);
    if (!item) {
      if (flag & 9) throw Error('Data under a merged cell');
      continue;
    }
    if (flag & 1) {
      const type = kinds[valueIndex++];
      if (type === 1) {
        const n = numbers[num++];
        if (!Number.isFinite(n)) throw Error('Missing number');
        item.value = String(n);
        item.boolean = item.text = false;
      } else if (type === 2) {
        const v = texts[text++];
        if (typeof v !== 'string') throw Error('Missing text');
        item.value = v;
        item.text = true;
        item.boolean = false;
        delete item.formula;
      } else if (!rich.length && !(flag & 8)) throw Error('Unknown Sheets value type');
    }
    // The formula dictionary may contain one entry for many identical R1C1 formulas.
    if (flag & 8) {
      const index = indexes[fx++],
        formula = formulas[index];
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        typeof formula !== 'string' ||
        formula.length > 8192 ||
        !formula.startsWith('=')
      )
        throw Error('Invalid formula index');
      expandedSize += formula.length;
      if (expandedSize > 4000000) throw Error('Oversized formula data');
      item.formula = formula;
    } else if (item.formula) throw Error('Sheets formula positions disagree');
  }
  if (
    fx !== indexes.length ||
    valueIndex !== kinds.length ||
    num !== numbers.length ||
    text !== texts.length ||
    (formulas.length && !fx)
  )
    throw Error('Sheets data counts disagree');
  return { data, origin: { x: start.x, y: start.y } };
}
// Check membership in source coordinates before applying the paste offset, even
// for locked references. A partial range is one broken operand, never a smaller range.
function convertFormula(raw: string, c: Cell, block: Rect, origin: Position) {
  if (raw.length > 8192) return { code: '', refs: [], raw, issue: 'Formula too long' };
  const source = { ...block, ...origin };
  const dx = block.x - origin.x,
    dy = block.y - origin.y;
  const endpoint = String.raw`(?:R(?:\[-?\d+\]|\d*)C(?:\[-?\d+\]|\d*)|\$?[A-Z]{1,3}\$?[1-9]\d{0,8})`;
  const pattern = new RegExp(
    String.raw`"(?:[^"]|"")*"|#REF!(?:\([^()"]+\))?|(?<![\w.$])((?:'(?:[^']|'')*'|[\w.]+)!)?(${endpoint})(?:\s*:\s*(${endpoint}))?(?![\w.$]|\s*\()`,
    'gi',
  );
  function resolve(token: string) {
    const match = /^R(\[-?\d+\]|\d*)C(\[-?\d+\]|\d*)$/i.exec(token);
    if (!match) return sourceAddress(token)!;
    const axis = (v: string, base: number) =>
      v === '' ? base : v.startsWith('[') ? base + Number(v.slice(1, -1)) : Number(v) - 1;
    return {
      x: axis(match[2], c.x - dx),
      y: axis(match[1], c.y - dy),
      lockX: /^\d/.test(match[2]),
      lockY: /^\d/.test(match[1]),
    };
  }
  const mapped = raw.replace(/[“”]/g, '"').replace(pattern, (token, sheet, a, b) => {
    if (!a) return token;
    const points = (b ? [a, b] : [a]).map(resolve);
    if (
      points.some(
        (pt) => !Number.isSafeInteger(pt.x) || !Number.isSafeInteger(pt.y) || pt.x < 0 || pt.y < 0,
      )
    )
      return '#REF!(' + token + ')';
    if (sheet || points.some((pt) => !within(source, pt)))
      return '#REF!(' + (sheet || '') + points.map((pt) => refAddress(pt, pt)).join(':') + ')';
    return points.map((pt) => refAddress({ x: pt.x + dx, y: pt.y + dy }, pt)).join(':');
  });
  const rule = draftFormula(p, active(), mapped, c);
  // A qualified address such as Global.A1 always names a different grid.
  for (const ref of rule.refs) {
    if (ref.schema && (ref.address || ref.area)) {
      const sheet = byId(sheets(p), ref.schema);
      const pos = ref.pending || byId(sheet?.cells || [], ref.cell);
      const address = ref.area ? areaName(ref.area, ref) : pos ? refAddress(pos, ref) : '#REF!';
      ref.external = (sheet?.name || 'Global') + '.' + address;
      delete ref.cell;
      delete ref.area;
      delete ref.pending;
      delete ref.address;
      delete ref.schema;
    }
  }
  return rule;
}
function importCells(items: Incoming[], origin: Position = point) {
  if (!items.length) return;
  if (items.length > 8000) throw Error('Paste up to 8,000 cells.');
  const s = active();
  const area = {
    ...point,
    w: Math.max(...items.map((t) => t.x + (t.style?.w || 1))),
    h: Math.max(...items.map((t) => t.y + (t.style?.h || 1))),
  };
  checkArea(area);
  mutate(() => {
    const formulas: { cell: Cell; raw: string }[] = [];
    const pasted = new Set<Cell>();
    for (const c of s.cells) inside(area, c);
    const old = s.cells;
    s.cells = old.filter((c) => !within(area, c));
    for (const t of items) {
      const x = area.x + t.x,
        y = area.y + t.y;
      const previous = old.find((c) => c.x === x && c.y === y);
      const cell: Cell = { ...previous, x, y };
      delete cell.w;
      delete cell.h;
      for (const key of ['ink', 'color', 'bold', 'size', 'align', 'border', 'italic'] as const)
        if (t.style) delete cell[key];
      Object.assign(cell, t.style);
      pasted.add(cell);
      s.cells.push(cell);
      if (t.formula) {
        activate(cell);
        cell.type = formulaKind(t.formula);
        formulas.push({ cell, raw: t.formula });
      } else if (t.boolean) {
        activate(cell);
        cell.type = 'Boolean';
        cell.value = t.value === 'true';
        if (cell.rules) delete cell.rules.value;
      } else if (t.text) {
        if (!cell.id) cell.label = t.value;
        else {
          cell.type = 'Text';
          cell.value = t.value;
          if (cell.rules) delete cell.rules.value;
        }
      } else if (!cell.id && t.value !== '' && !Number.isFinite(Number(t.value))) {
        cell.label = t.value;
      } else if (cell.id || t.value !== '') {
        if (!cell.id) {
          activate(cell);
          cell.type = 'Number';
        }
        if (['Number', 'Currency'].includes(cell.type!) && !Number.isFinite(Number(t.value)))
          cell.type = 'Text';
        assign(cell, t.value, s, p);
      } else delete cell.label;
    }
    for (const { cell, raw } of formulas) {
      cell.rules ??= {};
      const rule = (cell.rules.value = convertFormula(raw, cell, area, origin));
      for (const ref of rule.refs) {
        if (ref.pending) {
          const target = findCell(s, ref.pending.x, ref.pending.y);
          if (target && pasted.has(target) && target.label) activate(target);
        }
        if (ref.area)
          for (const target of pasted) if (target.label && within(ref.area, target)) activate(target);
      }
    }
  });
  end = { x: area.x + area.w - 1, y: area.y + area.h - 1 };
  nx = Math.max(nx, end.x + 1);
  ny = Math.max(ny, end.y + 1);
  headerSelection = undefined;
  render();
  $('.canvas').focus({ preventScroll: true });
}
document.addEventListener('paste', (e) => {
  const entry = (e.target as HTMLElement).closest<HTMLInputElement>('[data-entry]');
  if (!entry && !gridClipboard()) return;
  const clip = e.clipboardData;
  if (!clip) return;
  const raw = clip.getData('text/plain').replace(/\r/g, '');
  const compact = clip.getData(sheetsMime);
  const html = clip.getData('text/html');
  if (entry && !/[\t\n]/.test(raw)) return;
  if (!compact && !raw && !html && !clip.getData(clipFormat)) return;
  e.preventDefault();
  try {
    if (raw.length > 500000) throw Error('Select a smaller area.');
    if (entry) {
      updateEntries(entry, parseTSV(raw));
      return;
    }
    if (
      copied &&
      (clip.getData(clipFormat) === copied.token || (!compact && !html && raw === copied.text))
    ) {
      pasteCells();
      return;
    }
    const rich = html ? htmlCells(html) : [];
    if (compact) {
      let decoded;
      try {
        decoded = compactCells(compact, rich);
      } catch {
        if (!rich.length && !raw) throw Error('Could not read this Google Sheets selection.');
        if (
          !confirm(
            'The Google Sheets formula map could not be verified. Paste the available HTML or text instead? Some formulas may be missing.',
          )
        )
          return;
      }
      if (decoded) {
        importCells(decoded.data, decoded.origin);
        notify(
          `Google Sheets · ${decoded.data.filter((item) => item.formula).length} formulas received`,
        );
        return;
      }
    }
    const items = rich.length
      ? rich
      : parseTSV(raw).flatMap((row, y) =>
          row.map((value, x) => ({ x, y, value, formula: value.startsWith('=') ? value : undefined })),
        );
    importCells(items);
    if (rich.length)
      notify(
        `Pasted ${items.length} cells · ${items.filter((c) => c.formula).length} formulas received`,
      );
  } catch (err) {
    fail(err);
  }
});
