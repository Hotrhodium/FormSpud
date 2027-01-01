Object.assign(paths, {
  tables: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  'global workspace': 'M3 4h18v16H3zM7 16l4-8m1 4h5m-5 5l5-9',
  schemas: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  grid: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  schema: 'M3 4h18v16H3zM3 10h18M9 10v10M15 10v10',
  pages: 'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h5',
  variables:
    'M8 4H6Q4 4 4 7v3l-2 2 2 2v3q0 3 2 3h2M16 4h2q2 0 2 3v3l2 2-2 2v3q0 3-2 3h-2M9 9l6 6m0-6-6 6',
  categories: 'M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  undo: 'M4 5v6h6M4 11Q8 6 14 7q8 1 5 10l-2 2',
  redo: 'M20 5v6h-6m6 0Q16 6 10 7q-8 1-5 10l2 2',
  edit: 'M4 16L16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4',
  full: 'M4 5h16M4 10h16M4 15h16M4 20h16',
  left: 'M4 5h16M4 10h10M4 15h16M4 20h10',
  center: 'M4 5h16M7 10h10M4 15h16M7 20h10',
  alignRight: 'M4 5h16M10 10h10M4 15h16M10 20h10',
  bold: 'M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z',
  italic: 'M11 4h8M5 20h8m2-16L9 20',
  fill: 'M4 3l9 9M2 13l10-10 8 8-10 10zM21 15q-4 6 0 6t0-6',
  ink: 'M5 17l7-14 7 14M8 12h8M4 21h16',
  border: 'M3 3h18v18H3zM12 3v2m0 5v4m0 5v2M3 12h2m5 0h4m5 0h2',
  merge: 'M9 4H3v4m12-4h6v4M3 16v4h6m12-4v4h-6M2 12h7l-3-3m3 3-3 3m16-3h-7l3-3m-3 3 3 3',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  ok: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M8 12l3 3 5-6',
  more: 'M5 12h.2M12 12h.2M19 12h.2',
  up: 'M6 15l6-6 6 6',
  paste: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
  agent: 'M10 3l2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4zM20 2v6M17 5h6',
  branding:
    'M12 3a9 9 0 0 0 0 18c5 0-2-6 4-6h2a4 4 0 0 0 4-4c0-4-5-8-10-8zM7 12h.2M10 8h.2M15 8h.2M18 11h.2',
  copy: 'M8 8h13v13H8zM4 16H3V3h13v1',
  chart: 'M4 3v17h17M9 15v-5m5 5V5m5 10V8',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17h.1',
  image: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M17 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  clear: 'M3 13l11-11 8 8-11 11H9zM8 8l8 8M10 21h11',
});
const logo = '<img width="42" height="42" alt="" src="data:image/svg+xml;base64,__SPUD_LOGO__">';
const root = $('#root');
let p: Project,
  section = 'Schemas',
  sid: string,
  point = { x: 0, y: 0 },
  end = { ...point },
  zoom = 100,
  nx = 22,
  ny = 60;
let diag: ReturnType<typeof inspect>,
  viewing = false,
  saved: string,
  historyBack: string[] = [],
  historyForward: string[] = [];
const editingGrid = () => section === 'Schemas' || section === 'Global Workspace';
const active = () => (section === 'Global Workspace' ? p.global : byId(p.schemas, sid)!);
const current = () => findCell(active(), point.x, point.y) || ({ ...point } as Cell);
const navItems = [
  'Schemas',
  'Pages',
  'Variables',
  'Categories',
  'Tables',
  'Global Workspace',
  'Workflows',
];
const box = (label: string, inside: string) =>
  `<label class="field"><span>${esc(label)}</span>${inside}</label>`;
const input = (name: string, value: unknown = '', extra = '') =>
  `<input name="${name}" value="${esc(value)}" ${extra}>`;
function actionIcon(a: string, g: string, title: string, on = false) {
  return btn(a, '', g, 'icon' + (on ? ' on' : ''), title);
}
function ensure(c: Cell) {
  if (!active().cells.includes(c)) active().cells.push(c);
  return c;
}
function activate(c: Cell) {
  ensure(c);
  if (!c.id) {
    c.id = uid();
    c.type = 'Text';
    c.value = c.label || '';
    delete c.label;
  }
  return c;
}
function compact(s: Schema) {
  s.cells = s.cells.filter(
    (c) =>
      c.id ||
      c.label ||
      c.bold ||
      c.italic ||
      c.color ||
      c.ink ||
      c.border ||
      c.w ||
      c.h ||
      c.size ||
      c.align,
  );
}
function mutate(fn: () => void) {
  const old = JSON.stringify(p),
    oldId = sid;
  try {
    fn();
    sheets(p).forEach(compact);
    checkStructure(p);
    diag = inspect(p);
    if (old !== JSON.stringify(p)) {
      historyBack.push(old);
      if (historyBack.length > 60) historyBack.shift();
      historyForward = [];
    }
  } catch (err) {
    p = JSON.parse(old);
    sid = oldId;
    diag = inspect(p);
    throw err;
  }
  render();
}
function replaceProject(next: Project, mode: 'open' | 'template' | 'resume' | 'new' = 'open') {
  checkStructure(next);
  const d = inspect(next);
  if (
    saved !== JSON.stringify(p) &&
    !confirm('Discard current project changes? Download the project first to keep them.')
  )
    return;
  studioMcp.stop();
  clearCopy();
  tableId = undefined;
  p = next;
  diag = d;
  enterEditor(mode === 'resume');
  saved = mode === 'open' ? JSON.stringify(p) : '';
  historyBack = [];
  historyForward = [];
  sid = p.schemas[0]?.id;
  section = mode === 'template' && p.pages.length ? 'Pages' : 'Schemas';
  selectAt(0, 0);
  render(true);
}
function selectAt(x: number, y: number) {
  headerSelection = undefined;
  const c = active() && findCell(active(), x, y);
  point = c ? { x: c.x, y: c.y } : { x, y };
  end = { ...point };
}
function prog() {
  const s = active();
  return `<header class="top"><button class="brand" data-act="home" title="Home and templates">${logo}<b>FormSpud</b></button><div class="project"><button data-act="menu">${esc(p.name)}${icon('down', 15)}</button></div>
 <div class="tools">${btn('webmcp', 'WebMCP', 'agent', 'agent-button')}${btn('open', 'Open', 'open', 'quiet')}${btn('save', 'Save JSON', 'save', 'quiet')}<i></i>${btn('preview', 'Preview', 'eye', 'outline')}${btn('publish', 'Publish', 'upload', 'primary')}</div></header>
 <div class="layout"><aside class="sidebar"><div class="eyebrow">Workspace</div>
 <nav>${navItems.map((a) => btn('section:' + a, a, a.toLowerCase(), a === section ? 'active' : '')).join('')}${btn('branding', 'Branding', 'branding')}${btn('publishing', 'Publishing', 'upload')}</nav>
 <div class="schemaList"><div class="eyebrow">Schemas${actionIcon('newSchema', 'plus', 'Add schema')}</div>
 ${p.schemas.map((a) => `<button class="${s === a && section === 'Schemas' ? 'chosen' : ''}" data-act="schema:${a.id}">${icon('schema', 17)}<span>${esc(a.name)}</span>${s === a && section === 'Schemas' ? icon('right', 14) : ''}</button>`).join('')}
 ${btn('newSchema', 'Add schema', 'plus', 'add-link')}</div>
 <div class="guide">${btn('guide', 'Formula guide', 'book')}${btn('help', 'Help & shortcuts', 'help')}</div></aside>
 ${editingGrid() && s ? sheetEditor(s) : section === 'Tables' ? tablePage() : listPage()}</div>`;
}
function render(reset = false) {
  const sc = $('.canvas,.data-scroll'),
    scroll = reset ? [0, 0] : [sc?.scrollLeft || 0, sc?.scrollTop || 0],
    side = $('.schemaList')?.scrollTop || 0,
    main = $('.listpage')?.scrollTop || 0,
    ins = $('.inspector')?.scrollTop || 0;
  document.title = p.name + ' · FormSpud';
  root.innerHTML = prog();
  studioMcp.paint();
  updateRecovery();
  $('.schemaList').scrollTop = side;
  if ($('.listpage')) $('.listpage').scrollTop = main;
  $('.data-scroll')?.scrollTo(...(scroll as [number, number]));
  if ($('.canvas')) {
    $('.canvas').scrollTo(...(scroll as [number, number]));
    $('.inspector').scrollTop = ins;
    highlight();
  }
  for (const [a, h] of [
    ['undo', historyBack],
    ['redo', historyForward],
  ] as const) {
    const b = $<HTMLButtonElement>('[data-act=' + a + ']');
    if (b) b.disabled = !h.length;
  }
}
function range() {
  if (headerSelection) return headerRect(headerSelection);
  const c = current(),
    last = findCell(active(), end.x, end.y),
    a = Math.min(point.x, end.x),
    b = Math.min(point.y, end.y);
  return {
    x: a,
    y: b,
    w: Math.max(c.x + (c.w || 1), end.x + (last?.w || 1)) - a,
    h: Math.max(c.y + (c.h || 1), end.y + (last?.h || 1)) - b,
  };
}
function highlight() {
  const { x, y, w, h } = range();
  drawCopy();
  $$('.mark,.selected,.inRange').forEach((t) => t.classList.remove('mark', 'selected', 'inRange'));
  if (headerSelection) {
    const { axis, start, count } = headerSelection;
    for (let i = start; i < start + count; i++)
      $(`[data-${axis === 'x' ? 'col' : 'row'}="${i}"]`)?.classList.add('mark');
    for (const td of $$('[data-xy]')) {
      const i = coords(td)[axis === 'x' ? 0 : 1];
      if (i >= start && i < start + count) td.classList.add('inRange');
    }
    return;
  }
  $(`[data-col="${point.x}"]`)?.classList.add('mark');
  $(`[data-row="${point.y}"]`)?.classList.add('mark');
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++)
      $(`[data-xy="${i},${j}"]`)?.classList.add(
        i === point.x && j === point.y ? 'selected' : 'inRange',
      );
}
function formula(s: Schema, c: Cell) {
  return source(p, s, c.rules?.value) || String(c.id ? (c.value ?? '') : c.label || '');
}
function grid(s: Schema) {
  return table(s, true, nx, ny, (c) => {
    const calc = diag.r.cells[s.id]?.[c.id!];
    return `<td data-xy="${c.x},${c.y}" ${c.calculationOnly ? 'data-calculation-only' : ''} ${spans(c)} style="${styles({ ...c, ...calc })}" title="${esc(calc?.error || c.name || addr(c))}"><span>${esc(calc?.error ? errorLabel(calc.error) : c.id ? display(c, calc?.value) : c.label)}${c.type === 'List' ? icon('down', 15) : ''}</span></td>`;
  });
}
function sheetEditor(s: Schema) {
  const c = current(),
    g = group(p, s),
    issues = diag.errors.length;
  return `<main class="editor"><div class="sheetHeader"><h1>${s === p.global ? 'Global Workspace' : esc(s.name)}</h1>${s === p.global ? btn('range', 'Name range', 'plus', 'quiet') : actionIcon('settings', 'edit', 'Schema settings')}${g ? btn('settings', g.name, 'categories', 'badge') : ''}<div class="grow"></div>
 ${actionIcon('copyCells', 'copy', 'Copy cells (Ctrl+C)')}${actionIcon('pasteCells', 'paste', 'Paste cells (Ctrl+V)')}<i></i>${actionIcon('undo', 'undo', 'Undo (Ctrl+Z)')}${actionIcon('redo', 'redo', 'Redo (Ctrl+Y)')}<i></i>${s === p.global ? '' : actionIcon('schemaMenu', 'more', 'More schema actions')}</div>
 <div class="format"><select data-prop="size" aria-label="Font size">${choice(['10', '11', '12', '13', '14', '15', '16', '18', '20', '22', '24', '28', '32'], c.size || 14)}</select><i></i>
 ${actionIcon('style:bold', 'bold', 'Bold', c.bold)}${actionIcon('style:italic', 'italic', 'Italic', c.italic)}
 ${(['ink', 'color'] as const).map((k, i) => `<label class="icon picker" title="${i ? 'Fill color' : 'Text color'}">${icon(i ? 'fill' : 'ink', 18)}<b style="background:${color(c[k], i ? '#fff' : '#222')}"></b><input type="color" aria-label="${i ? 'Fill' : 'Text'} color" value="${color(c[k], i ? '#ffffff' : '#222222')}" data-prop="${k}"></label>`).join('')}<i></i>
 ${['left', 'center', 'right'].map((a) => actionIcon('align:' + a, a === 'right' ? 'alignRight' : a, 'Align ' + a, (c.align || 'left') === a)).join('')}<i></i>
 ${actionIcon('style:border', 'border', 'Toggle border', c.border)}${actionIcon('merge', 'merge', 'Merge or unmerge cells')}${actionIcon('clearStyle', 'clear', 'Clear formatting')}
 </div>
 <div class="formula"><strong>${addr(c)}</strong><em>ƒx</em><input aria-label="Formula bar" id="formula" value="${esc(formula(s, c))}" placeholder="Enter a value or formula"></div>
 <div class="canvas" tabindex="0"><div style="zoom:${zoom / 100}" id="grid">${grid(s)}</div></div>
 <footer class="status"><button data-act="issues" class="${issues ? 'warn' : ''}">${icon(issues ? 'info' : 'ok', 15)}${issues ? issues + ' issues' : 'No issues'}</button><i></i>${s.cells.filter((c) => c.id).length} active cells<div class="grow"></div>${actionIcon('out', 'minus', 'Zoom out')}${btn('zoom', zoom + '%')}${actionIcon('in', 'plus', 'Zoom in')}</footer></main>
 <aside class="inspector">${inspector(s, c)}</aside>`;
}
const palette = ['#ffffff', '#f3f6f5', '#e1f3e9', '#fff1cb', '#fce2d8', '#e3edff', '#efe3fa'];
function inspector(s: Schema, c: Cell) {
  const rules = c.rules || {},
    fx = (k: string) =>
      btn('fx:' + k, 'ƒx', '', 'fx' + (rules[k] ? ' live' : ''), 'Formula for ' + k);
  const toggle = (k: 'enabled' | 'visible' | 'required' | 'editable', label: string) =>
    `<div class="toggle">${label}${fx(k)}<div class="grow"></div><button aria-label="${label}" role="switch" aria-checked="${k === 'editable' && rules.value ? false : k === 'required' ? !!c[k] : c[k] !== false}" data-act="toggle:${k}" ${k === 'editable' && rules.value ? 'disabled' : ''}></button></div>`;
  if (headerSelection)
    return `<header><h2>${headerTitle(headerSelection)}</h2></header>${headerPanel(headerSelection)}${appearance(c)}`;
  return `<header><h2>Cell properties</h2><b>${addr(c)}</b></header>
 <section><div class="toggle">Active cell<div class="grow"></div><button role="switch" aria-label="Active cell" aria-checked="${!!c.id}" data-act="activate"></button></div>
 ${
   c.id
     ? `${box('Name', input('cellName', c.name, 'placeholder="Optional field name" data-prop="name"'))}
 ${box('Data type', `<select data-prop="type">${choice(kinds, c.type)}</select>`)}
 ${
   c.type === 'List'
     ? `<div class="toggle">Options ${fx('options')}</div>` +
       (rules.options
         ? `<button class="option-rule" data-act="fx:options">${esc(source(p, s, rules.options))}</button>`
         : `<select aria-label="Options" data-prop="list"><option value="">Choose a list or column</option>${options(listSources(), c.list)}</select>`) +
       box(
         'If a choice disappears',
         `<select data-prop="invalidChoice">${options(
           [
             { id: 'keep', name: 'Keep and flag' },
             { id: 'clear', name: 'Clear selection' },
             { id: 'first', name: 'Select first available' },
           ],
           c.invalidChoice,
         )}</select>`,
       )
     : ''
 }
 ${box(rules.value ? 'Equation' : 'Value', `<div class="eq"><button data-act="fx:value" title="Edit formula">ƒx</button>${!rules.value && ['List', 'Boolean'].includes(c.type!) ? `<select data-prop="value"><option value=""></option>${choice(c.type === 'List' ? listValues(p, c, diag.r, s.id) : ['true', 'false'], c.value)}</select>` : input('value', formula(s, c), 'data-prop="value" placeholder="Value or =formula"')}</div>`)}
 ${rules.value?.refs.some((ref) => ref.external && ref.external !== '#REF!') ? '<p class="hint">The original selection excluded part of this formula. Replace each entire <strong>#REF!(…)</strong> with the intended reference or value.</p>' : ''}
 ${rules.value ? `<div class="result">Result <strong>${esc(diag.r.cells[s.id]?.[c.id]?.error || display(c, diag.r.cells[s.id]?.[c.id]?.value))}</strong></div>` : ''}`
     : `${box('Label', input('label', c.label, 'data-prop="label" placeholder="Static text"'))}<p class="hint">Inactive cells keep their formatting and labels. Activate a cell to reference it in formulas.</p>`
 }</section>
 ${
   c.id && s !== p.global
     ? `<section><div class="eyebrow">Behavior</div><div class="toggle">Calculation only<div class="grow"></div><button aria-label="Calculation only" role="switch" aria-checked="${!!c.calculationOnly}" data-act="toggle:calculationOnly"></button></div>${c.calculationOnly ? '<p class="hint">Calculated for each entry. Excluded from the published grid.</p>' : ''}${toggle('enabled', 'Enabled')}${toggle('editable', 'Editable')}${toggle('visible', 'Visible')}${toggle('required', 'Required')}
 <button class="validation" data-act="fx:valid">${icon('ok', 16)}Data validation<div class="grow"></div>${rules.valid ? '1 rule' : ''}${icon('right', 14)}</button></section>`
     : ''
 }
 ${s === p.global ? rangesPanel() : ''}${appearance(c, c.id ? fx('color') : '')}`;
}
function appearance(c: Cell, button = '') {
  return `<section><div class="eyebrow">Appearance</div><div class="toggle">Fill color ${button}</div>
 <div class="palette">${palette.map((v) => `<button title="${v}" aria-label="${v}" style="background:${v}" class="${(c.color || '#ffffff') === v ? 'picked' : ''}" data-act="color:${v}">${(c.color || '#ffffff') === v ? icon('check', 14) : ''}</button>`).join('')}<label class="custom" title="Custom color">${icon('plus', 15)}<input type="color" data-prop="color" aria-label="Custom fill color" value="${color(c.color, '#ffffff')}"></label></div>
 </section>`;
}
