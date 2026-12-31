// A pick belongs to a single span of the draft. Moving it must never change
// the cell being edited or any earlier operands.
let pick:
  | { input: HTMLInputElement; start: number; last: number; target: Position; locks: Ref }
  | undefined;
function stopPicking() {
  pick = undefined;
  $('.ref-target')?.classList.remove('ref-target');
}
function isFormula(el: HTMLElement): el is HTMLInputElement {
  return (
    el instanceof HTMLInputElement &&
    (el.id === 'formula' || el.dataset.prop === 'value') &&
    el.value.trimStart().startsWith('=')
  );
}
function activePick(el: HTMLInputElement) {
  return pick?.input === el && el.selectionStart === pick.last && el.selectionEnd === pick.last
    ? pick
    : undefined;
}
function insertPick(el: HTMLInputElement, target: Position, locks?: Ref) {
  const prev = activePick(el);
  let start = prev?.start ?? el.selectionStart!,
    last = prev?.last ?? el.selectionEnd!;
  locks ??= prev?.locks ?? {};
  const cell = findCell(active(), target.x, target.y);
  if (cell) target = { x: cell.x, y: cell.y };
  const address = refAddress(target, locks);
  el.setRangeText(address, start, last, 'end');
  stopPicking();
  pick = { input: el, target, start, last: start + address.length, locks };
  const td = $(`[data-xy="${target.x},${target.y}"]`);
  td?.classList.add('ref-target');
  td?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function formulaKey(el: HTMLInputElement, key: string) {
  const prev = activePick(el);
  if (key === 'F4') {
    if (!prev) {
      // F4 works on a typed address too, without interpreting quoted strings.
      for (const m of el.value.matchAll(/"(?:[^"]|"")*"|(?<![\w$])\$?[a-z]{1,2}\$?[1-9]\d*(?!\w)/gi)) {
        const pos = parseAddress(m[0]);
        if (!pos || m.index! > el.selectionStart! || m.index! + m[0].length < el.selectionEnd!) continue;
        el.setSelectionRange(m.index!, m.index! + m[0].length);
        insertPick(el, pos, pos);
        break;
      }
    }
    const here = activePick(el);
    if (here) {
      const { lockX, lockY } = here.locks;
      // Excel order: A1, $A$1, A$1, $A1, A1.
      const mode = (lockX ? 1 : 0) + (lockY ? 2 : 0);
      const next = (mode + 3) % 4;
      insertPick(el, here.target, { lockX: !!(next & 1), lockY: !!(next & 2) });
    }
    return true;
  }
  if (!key.startsWith('Arrow')) return false;
  const left = el.value.slice(0, el.selectionStart!).trimEnd();
  if (!prev && (!/[=+*/^(,<>&>-]$/.test(left) || left.split('"').length % 2 === 0)) return false;
  const from = prev?.target || point,
    c = findCell(active(), from.x, from.y);
  if (
    (key === 'ArrowRight' && from.x + (c?.w || 1) >= nx && nx < 256) ||
    (key === 'ArrowDown' && from.y + (c?.h || 1) >= ny && ny < 5000)
  ) {
    nx = Math.min(256, Math.max(nx, from.x + 12));
    ny = Math.min(5000, Math.max(ny, from.y + 40));
    $('#grid').innerHTML = grid(active());
    highlight();
  }
  const x = clamp(from.x + (key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? c?.w || 1 : 0), 0, nx - 1);
  const y = clamp(from.y + (key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? c?.h || 1 : 0), 0, ny - 1);
  insertPick(el, { x, y });
  return true;
}
root.addEventListener('input', stopPicking);
root.addEventListener('focusout', stopPicking);
root.addEventListener(
  'pointerdown',
  (e) => {
    const td = (e.target as HTMLElement).closest<HTMLElement>('[data-xy]');
    const el = document.activeElement as HTMLElement;
    if (td && e.button === 0 && isFormula(el)) {
      if (
        el.value === el.defaultValue &&
        !activePick(el) &&
        el.selectionStart === el.selectionEnd &&
        !/[=+*/^(,<>&>-]$/.test(el.value.slice(0, el.selectionStart!).trimEnd())
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const [x, y] = coords(td);
      insertPick(el, { x, y });
    } else if (!td) stopPicking();
  },
  true,
);

type Clip = {
  source: string;
  area: Rect;
  cells: Cell[];
  positions: Map<string, Position>;
  text: string;
  token: string;
};
let copied: Clip | undefined;
const clipFormat = 'application/x-formspud-selection';
function clearCopy() {
  copied = undefined;
  drawCopy();
}
function drawCopy() {
  $$('.copied').forEach((t) => t.classList.remove('copied', 'north', 'south', 'west', 'east'));
  if (!copied || copied.source !== active()?.id) return;
  const { x, y, w, h } = copied.area;
  $$('.canvas [data-xy]').forEach((t) => {
    const [i, j] = coords(t);
    if (i < x || j < y || i >= x + w || j >= y + h) return;
    t.classList.add('copied');
    if (i === x) t.classList.add('west');
    if (j === y) t.classList.add('north');
    if (i + (t as HTMLTableCellElement).colSpan === x + w) t.classList.add('east');
    if (j + (t as HTMLTableCellElement).rowSpan === y + h) t.classList.add('south');
  });
}
function inside(area: Rect, c: Cell) {
  const { x, y, w, h } = area,
    right = c.x + (c.w || 1),
    bottom = c.y + (c.h || 1);
  if (right <= x || bottom <= y || c.x >= x + w || c.y >= y + h) return false;
  if (c.x < x || c.y < y || right > x + w || bottom > y + h)
    throw Error('Select the entire merged cell at ' + addr(c) + ' first.');
  return true;
}
function captureCells() {
  const s = active(),
    area = range(),
    { x, y, w, h } = area;
  if (w * h > 2000) throw Error('Copy up to 2,000 positions at once.');
  const cells = structuredClone(s.cells.filter((c) => inside(area, c)));
  const rows = Array.from({ length: h }, () => Array<string>(w).fill(''));
  const positions = new Map<string, Position>();
  for (const c of cells) {
    rows[c.y - y][c.x - x] = formula(s, c);
    for (const rule of Object.values(c.rules || {}))
      for (const ref of rule.refs) {
        if (!ref.address || !ref.cell) continue;
        const target = byId(ref.schema ? byId(sheets(p), ref.schema)?.cells || [] : s.cells, ref.cell);
        if (target) positions.set(ref.cell, { x: target.x, y: target.y });
      }
  }
  const text = rows.map((row) => row.join('\t')).join('\n');
  copied = { source: s.id, area, cells, positions, text, token: uid() };
  drawCopy();
  notify('Copied ' + addr(area) + (w * h === 1 ? '' : ':' + addr({ x: x + w - 1, y: y + h - 1 })));
  return copied;
}
function gridClipboard() {
  return (
    !root.hidden &&
    !viewing &&
    editingGrid() &&
    active() &&
    !$<HTMLDialogElement>('#dialog').open &&
    !document.activeElement?.matches('input,textarea,select,[contenteditable]')
  );
}
document.addEventListener('copy', (e) => {
  if (!gridClipboard() || !e.clipboardData) return;
  e.preventDefault();
  try {
    const clip = captureCells();
    e.clipboardData.setData('text/plain', clip.text);
    e.clipboardData.setData(clipFormat, clip.token);
  } catch (err) {
    fail(err);
  }
});
function toolbarCopy() {
  const clip = captureCells();
  $('.canvas').focus({ preventScroll: true });
  // Clipboard access may be disabled on file URLs. Toolbar paste is always local.
  navigator.clipboard?.writeText(clip.text).catch(() => {});
}
function pasteCells() {
  const clip = copied;
  if (!clip) throw Error('Copy cells in this project first. Use Ctrl+V for external text.');
  const s = active(),
    { w, h } = clip.area,
    selection = range();
  const tile = selection.w % w === 0 && selection.h % h === 0 && !(current().w || current().h);
  const area = { x: selection.x, y: selection.y, w: tile ? selection.w : w, h: tile ? selection.h : h };
  if (area.w * area.h > 2000 || area.x + area.w > 256 || area.y + area.h > 5000)
    throw Error('Paste area is too large.');
  mutate(() => {
    const old = s.cells;
    s.cells = old.filter((c) => !inside(area, c));
    const next: { c: Cell; source: Cell; dx: number; dy: number }[] = [];
    const reserved = new Set(old.map((c) => c.name?.toLowerCase()).filter(Boolean));
    // Populate every destination before binding formulas, including forward links.
    for (let j = 0; j < area.h; j += h)
      for (let i = 0; i < area.w; i += w) {
        const dx = area.x + i - clip.area.x,
          dy = area.y + j - clip.area.y;
        for (const source of clip.cells) {
          const c = structuredClone(source);
          c.x += dx;
          c.y += dy;
          if (c.id) {
            const existing = old.find((t) => t.x === c.x && t.y === c.y);
            c.id = existing?.id || uid();
            if (existing?.name) c.name = existing.name;
            else if (c.name) {
              if (reserved.has(c.name.toLowerCase())) delete c.name;
              else reserved.add(c.name.toLowerCase());
            }
            delete c.fieldId;
          }
          s.cells.push(c);
          next.push({ c, source, dx, dy });
        }
      }
    for (const { c, source, dx, dy } of next) {
      for (const [key, rule] of Object.entries(c.rules || {}))
        for (const ref of rule.refs) {
          if (ref.area) {
            const first = { x: ref.area.x + (ref.lockX ? 0 : dx), y: ref.area.y + (ref.lockY ? 0 : dy) };
            const last = {
              x: ref.area.x + ref.area.w - 1 + (ref.endLockX ? 0 : dx),
              y: ref.area.y + ref.area.h - 1 + (ref.endLockY ? 0 : dy),
            };
            ref.area = rectangle(first, last);
          } else if (ref.address) {
            const pos = ref.pending || clip.positions.get(ref.cell!);
            const target = ref.schema ? byId(sheets(p), ref.schema) : s;
            if (!pos || !target) throw Error('Repair the missing cell reference before copying.');
            bindAddress(target, ref, pos.x + (ref.lockX ? 0 : dx), pos.y + (ref.lockY ? 0 : dy));
          } else if (!ref.schema && ref.cell) {
            if (ref.self || (ref.cell === source.id && key !== 'value')) ref.cell = c.id;
            else if (clip.source === p.global.id && s !== p.global) ref.schema = p.global.id;
            else if (clip.source !== s.id) {
              const name = byId(byId(sheets(p), clip.source)?.cells || [], ref.cell)?.name;
              const dest = name && named(s.cells, name);
              if (!dest || !dest.id) throw Error('The destination schema needs a matching named field.');
              ref.cell = dest.id;
            }
          }
        }
    }
  });
  point = { x: area.x, y: area.y };
  end = { x: area.x + area.w - 1, y: area.y + area.h - 1 };
  nx = Math.max(nx, area.x + area.w);
  ny = Math.max(ny, area.y + area.h);
  render();
  $('.canvas').focus({ preventScroll: true });
}
