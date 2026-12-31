type HeaderSelection = { axis: 'x' | 'y'; start: number; count: number; anchor: number };
let headerSelection: HeaderSelection | undefined;
function headerRect(h: HeaderSelection): Rect {
  return h.axis === 'x'
    ? { x: h.start, y: 0, w: h.count, h: ny }
    : { x: 0, y: h.start, w: nx, h: h.count };
}
function headerTitle(h: HeaderSelection) {
  const label = (i: number) => (h.axis === 'x' ? col(i) : String(i + 1));
  return (
    (h.axis === 'x' ? 'Column' : 'Row') +
    (h.count > 1 ? 's ' : ' ') +
    label(h.start) +
    (h.count > 1 ? '–' + label(h.start + h.count - 1) : '')
  );
}
function axisChoices(h: HeaderSelection) {
  const x = h.axis === 'x';
  return [
    ['axis:before', x ? 'Insert left' : 'Insert above', 'plus'],
    ['axis:after', x ? 'Insert right' : 'Insert below', 'plus'],
    ['axis:size', x ? 'Column width' : 'Row height', 'edit'],
    ['axis:clear', 'Clear contents', 'clear'],
    ['axis:style', 'Clear formatting', 'fill'],
    ['axis:delete', 'Delete ' + (x ? 'column' : 'row') + (h.count > 1 ? 's' : ''), 'trash'],
  ];
}
function headerPanel(h: HeaderSelection) {
  return `<section class="ranges"><div class="eyebrow">Selection</div>${axisChoices(h)
    .map(([act, label, g]) => btn(act, label, g, 'quiet'))
    .join('')}</section>`;
}
function selectHeader(el: HTMLElement, extend: boolean) {
  const axis = el.dataset.col === undefined ? 'y' : 'x';
  const i = Number(el.dataset.col ?? el.dataset.row);
  const anchor = extend && headerSelection?.axis === axis ? headerSelection.anchor : i;
  headerSelection = { axis, anchor, start: Math.min(i, anchor), count: Math.abs(i - anchor) + 1 };
  const r = headerRect(headerSelection);
  point = { x: r.x, y: r.y };
  end = { ...point };
  render();
  $('.inspector').scrollTop = 0;
  $('.canvas').focus({ preventScroll: true });
}
root.oncontextmenu = (e) => {
  const header = (e.target as HTMLElement).closest<HTMLElement>('[data-col],[data-row]');
  if (!header) return;
  e.preventDefault();
  const axis = header.dataset.col === undefined ? 'y' : 'x';
  const i = Number(header.dataset.col ?? header.dataset.row);
  const h = headerSelection;
  if (!h || h.axis !== axis || i < h.start || i >= h.start + h.count) selectHeader(header, false);
  menu(headerTitle(headerSelection!), axisChoices(headerSelection!));
};

// Transform the half-open interval occupied by a cell, a merge or a range.
function shiftInterval(start: number, length: number, at: number, delta: number) {
  const end = start + length;
  if (delta > 0) {
    if (start >= at) return { start: start + delta, length };
    return { start, length: end > at ? length + delta : length };
  }
  const shift = (n: number) => (n <= at ? n : Math.max(at, n + delta));
  return { start: shift(start), length: shift(end) - shift(start) };
}
function reshape(s: Schema, h: HeaderSelection, action: string) {
  const { axis, start, count } = h;
  const size = axis === 'x' ? 'w' : 'h';
  const limit = axis === 'x' ? 256 : 5000;
  const at = action === 'after' ? start + count : start;
  const delta = action === 'delete' ? -count : count;
  const shift = (c: Cell | Rect) => shiftInterval(c[axis], c[size] || 1, at, delta);
  function adjust(area: Rect) {
    const span = shift(area);
    area[axis] = span.start;
    area[size] = span.length;
    return span.length > 0;
  }
  s.cells = s.cells.filter((c) => {
    const span = shift(c);
    if (!span.length) return false;
    if (span.start + span.length > limit)
      throw Error('The insertion would move cells outside the sheet.');
    c[axis] = span.start;
    if (span.length > 1) c[size] = span.length;
    else delete c[size];
    return true;
  });
  if (s.ranges) s.ranges = s.ranges.filter(adjust);
  const prop = axis === 'x' ? 'widths' : 'heights';
  const dimensions: Record<number, number> = {};
  for (const [index, n] of Object.entries(s[prop])) {
    const span = shiftInterval(Number(index), 1, at, delta);
    if (span.start >= limit) throw Error('The insertion would move a resized header outside the sheet.');
    if (span.length) dimensions[span.start] = n;
  }
  s[prop] = dimensions;
  for (const sheet of ruleSheets(p)) {
    for (const { rule } of rulesIn(sheet)) {
      for (const ref of rule.refs) {
        if ((ref.schema || sheet.id) !== s.id) continue;
        if (ref.area && !adjust(ref.area)) {
          delete ref.area;
          ref.external = '#REF!';
        }
        if (ref.pending) {
          const span = shiftInterval(ref.pending[axis], 1, at, delta);
          if (span.length) ref.pending[axis] = span.start;
          else {
            delete ref.pending;
            ref.external = '#REF!';
          }
        }
      }
    }
  }
}
function axisAction(action: string) {
  const h = headerSelection;
  if (!h) return;
  const { axis, start, count } = h;
  const x = axis === 'x';
  const s = active();
  if (action === 'size') {
    const sizes = x ? s.widths : s.heights;
    dialog(
      headerTitle(h),
      box(
        x ? 'Column width (px)' : 'Row height (px)',
        input(
          'size',
          sizes[start] || (x ? 112 : 34),
          `type="number" min="${x ? 25 : 14}" max="${x ? 500 : 180}" required`,
        ),
      ),
      'Apply',
      (f) =>
        mutate(() => {
          for (let i = start; i < start + count; i++) sizes[i] = Number(f.get('size'));
        }),
    );
    return;
  }
  const selected = (c: Cell) => c[axis] >= start && c[axis] < start + count;
  const removed = s.cells.filter((c) => selected(c) && c.id).length;
  if (
    action === 'delete' &&
    removed &&
    !confirm(
      `Delete ${headerTitle(h)}? The selection contains ${removed} active cells. References to deleted cells will show #REF!.`,
    )
  )
    return;
  mutate(() => {
    if (action === 'clear' || action === 'style') {
      for (const c of s.cells.filter(selected)) {
        if (action === 'style') {
          for (const key of ['ink', 'color', 'bold', 'size', 'align', 'border', 'italic'] as const)
            delete c[key];
        } else {
          delete c.label;
          if (c.id) c.value = '';
          if (c.rules) delete c.rules.value;
        }
      }
      return;
    }
    reshape(s, h, action);
    clearCopy();
    selectAt(x ? start : 0, x ? 0 : start);
  });
}
