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
// R1C1 uses relative offsets in brackets and absolute 1-based coordinates otherwise.
function convertFormula(raw: string, c: Cell, block: Rect) {
  const outside: string[] = [];
  const mapped = raw.replace(
    /"(?:[^"]|"")*"|\bR(\[-?\d+\]|\d*)C(\[-?\d+\]|\d*)(?![\w.])/gi,
    (token, row, column) => {
      if (token.startsWith('"')) return token;
      const axis = (v: string, base: number) =>
        v === '' ? base : v.startsWith('[') ? base + Number(v.slice(1, -1)) : Number(v) - 1;
      const pos = { x: axis(column, c.x), y: axis(row, c.y) };
      if (!within(block, pos)) {
        outside.push(token);
        return token;
      }
      return refAddress(pos, { lockX: /^\d/.test(column), lockY: /^\d/.test(row) });
    },
  );
  if (outside.length)
    return { code: '', refs: [], raw, issue: '#REF! Outside copied area · ' + outside.join(', ') };
  const rule = draftFormula(p, active(), mapped, c);
  for (const ref of rule.refs) {
    if (ref.address || ref.area) {
      const target = ref.area || ref.pending || byId(active().cells, ref.cell);
      if (
        !target ||
        !within(block, target) ||
        ref.schema ||
        (ref.area && !within(block, { x: ref.area.x + ref.area.w - 1, y: ref.area.y + ref.area.h - 1 }))
      ) {
        ref.external = ref.area ? areaName(ref.area, ref) : target ? refAddress(target, ref) : '#REF!';
        delete ref.cell;
        delete ref.area;
        delete ref.pending;
        delete ref.address;
      }
    }
  }
  return rule;
}
function importCells(items: Incoming[]) {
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
      const rule = (cell.rules.value = convertFormula(raw, cell, area));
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
  const html = clip.getData('text/html');
  if (entry && !/[\t\n]/.test(raw)) return;
  if (!raw && !html && !clip.getData(clipFormat)) return;
  e.preventDefault();
  try {
    if (raw.length > 500000) throw Error('Select a smaller area.');
    if (entry) {
      updateEntries(entry, parseTSV(raw));
      return;
    }
    if (copied && (clip.getData(clipFormat) === copied.token || (!html && raw === copied.text))) {
      pasteCells();
      return;
    }
    const rich = html ? htmlCells(html) : [];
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
