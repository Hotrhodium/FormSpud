const release = '1.4.0';
function compatibleRelease(v: unknown) {
  if (typeof v !== 'string' || !/^\d+\.\d+\.\d+$/.test(v)) return false;
  const [major, minor] = release.split('.').map(Number);
  const [sourceMajor, sourceMinor] = v.split('.').map(Number);
  return sourceMajor === major && sourceMinor <= minor;
}
type Position = { x: number; y: number };
type Rect = Position & { w: number; h: number };
type NamedArea = Item & Rect;
type TableColumn = Field & { rules?: { value: Rule } };
type TableRow = Item & { values: Record<string, Scalar> };
type DataTable = Item & { columns: TableColumn[]; rows: TableRow[]; key?: string };
type Item = { id: string; name: string };
type Kind = 'Text' | 'Number' | 'Currency' | 'List' | 'Boolean' | 'Date';
type Scalar = string | boolean | number;
type Ref = {
  table?: string;
  column?: string;
  row?: string;
  range?: string;
  area?: Rect;
  endLockX?: boolean;
  endLockY?: boolean;
  unresolved?: string;
  external?: string;
  schema?: string;
  cell?: string;
  field?: string;
  category?: string;
  variable?: string;
  all?: boolean;
  address?: boolean;
  lockX?: boolean;
  lockY?: boolean;
  // Draft only. Activating the target resolves this once to a permanent UUID.
  pending?: { x: number; y: number };
  self?: boolean;
};
type Rule = { code: string; refs: Ref[]; issue?: string; raw?: string };
type Field = Item & { type: Kind };
type Cell = {
  id?: string;
  name?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  type?: Kind;
  value?: Scalar;
  label?: string;
  list?: string;
  calculationOnly?: boolean;
  invalidChoice?: 'keep' | 'clear' | 'first';
  fieldId?: string;
  editable?: boolean;
  visible?: boolean;
  enabled?: boolean;
  required?: boolean;
  align?: string;
  color?: string;
  ink?: string;
  bold?: boolean;
  italic?: boolean;
  border?: boolean;
  size?: number;
  rules?: Record<string, Rule>;
  message?: string;
};
type Schema = Item & {
  ranges?: NamedArea[];
  categoryId?: string;
  allow?: Rule;
  cells: Cell[];
  widths: Record<number, number>;
  heights: Record<number, number>;
};
type Category = Item & { fields: Field[] };
const slotAlignments = ['full', 'left', 'center', 'right'] as const;
type SlotAlignment = (typeof slotAlignments)[number];
type Slot = {
  alignment?: SlotAlignment;
  id: string;
  kind: string;
  target?: string;
  title?: string;
  by?: string;
  metric?: string;
  chart?: ChartOptions;
  addLabel?: string;
  collapsible?: boolean;
  startCollapsed?: boolean;
  expandNew?: boolean;
  accordion?: boolean;
  cardTitle?: Rule;
  cardSummary?: Rule;
  addColor?: string;
  initial?: { id: string; schemaId: string }[];
  image?: string;
};
// Existing projects stretch to the page, except for images which retain their native size.
function defaultAlignment(kind: string): SlotAlignment {
  return kind === 'Image' ? 'left' : 'full';
}
const imagePattern = /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/;
const imageFits = ['Cover', 'Contain', 'Stretch', 'Tile', 'Original'] as const;
const imageAnchors = ['center', 'top', 'bottom', 'left', 'right'] as const;
type Backdrop = {
  src: string;
  fit: (typeof imageFits)[number];
  anchor: (typeof imageAnchors)[number];
  fixed: boolean;
  opacity: number;
};
type Theme = {
  background?: string;
  header?: string;
  nav?: string;
  accent?: string;
  button?: string;
};
type Branding = {
  publisher?: string;
  logo?: string;
  license?: string;
  theme?: Theme;
  picture?: Backdrop;
};
type Project = Item & {
  formspudVersion: string;
  format: number;
  version: number;
  global: Schema;
  tables: DataTable[];
  schemas: Schema[];
  categories: Category[];
  variables: (Item & { value: Scalar | string[] })[];
  pages: (Item & { slots: Slot[]; background?: string; picture?: Backdrop | null })[];
  sourceTemplate?: { id: string; version: number };
  workflows?: Workflow[];
  publishing?: Publishing;
  branding?: Branding;
  about: string;
};
type Instance = { id: string; schemaId: string; slotId: string; values: Record<string, Scalar> };
type Doc = {
  formspudVersion: string;
  format: number;
  projectId: string;
  version: number;
  id: string;
  instances: Instance[];
  pageId: string;
};
type Results = {
  allowed: Record<string, boolean>;
  cards?: Record<string, { cardTitle?: string; cardSummary?: string }>;
  cells: Record<
    string,
    Record<string, Partial<Cell> & { options?: string[]; valid?: boolean; error?: string }>
  >;
  errors: string[];
};
const $ = <T extends HTMLElement = HTMLElement>(q: string, root: ParentNode = document) =>
  root.querySelector<T>(q)!;
const $$ = <T extends HTMLElement = HTMLElement>(q: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(q));
const uid = () => crypto.randomUUID();
const byId = <T extends { id?: string }>(a: T[], id?: string) => a.find((o) => o.id === id);
const esc = (x: unknown = '') =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const color = (x?: string, f = '') => (/^#[\da-f]{6}$/i.test(x || '') ? x! : f);
const clamp = (n: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(n) || lo));
const options = (a: Item[], id?: string) =>
  a
    .map(
      (x) =>
        `<option value="${esc(x.id)}" ${x.id === id ? 'selected' : ''}>${esc(x.name)}</option>`,
    )
    .join('');
const choice = (a: string[], v: unknown) =>
  options(
    a.map((name) => ({ name, id: name })),
    String(v),
  );
const paths: Record<string, string> = {
  workflows: 'M3 3h7v6H3zM14 15h7v6h-7zM7 9v6q0 3 3 3h4M10 6h5q3 0 3 3v6',
  email: 'M3 5h18v14H3zM3 6l9 7 9-7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M6 18L18 6',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  open: 'M3 17V5h7l2 3h9v3M2 19l3-8h17l-3 8z',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  print: 'M6 8V3h12v5M6 17H3V9h18v8h-3M6 14h12v7H6z',
  info: 'M12 8h.01M12 11v5M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'M5 12l4 4L19 6',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
};
function icon(name: string, size = 17) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
function btn(action: string, label: string, glyph = '', cls = '', title = '') {
  return `<button type="button" data-act="${esc(action)}" class="${cls}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${glyph ? icon(glyph) : ''}${esc(label)}</button>`;
}
function download(filename: string, body: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function pickFile(accept = '.json'): Promise<File> {
  return new Promise((res, rej) => {
    const f = document.createElement('input');
    f.type = 'file';
    f.accept = accept;
    f.onchange = () => f.files?.[0] && res(f.files[0]);
    f.oncancel = () => rej(new DOMException('Cancelled', 'AbortError'));
    f.click();
  });
}
async function readJSON(file: File) {
  if (file.size > 16 * 1024 * 1024) throw Error('File exceeds 16 MiB');
  return JSON.parse(await file.text());
}
function notify(msg: string) {
  let t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout((notify as any).timer);
  (notify as any).timer = setTimeout(() => t.classList.remove('show'), 3600);
}
function fail(e: any) {
  if (e.name !== 'AbortError') notify(e.message || String(e));
}
function dialog(title: string, body: string, saveLabel = '', save?: (f: FormData) => void) {
  const d = $<HTMLDialogElement>('#dialog');
  d.innerHTML = `<form><header><h2>${esc(title)}</h2>${btn('close', '', 'x', 'icon', 'Close')}</header><div class="body">${body}</div><p class="error" role="alert"></p>${saveLabel ? `<footer>${btn('close', 'Cancel', '', 'outline')}<button class="primary">${esc(saveLabel)}</button></footer>` : ''}</form>`;
  $$('[data-act=close]', d).forEach((b) => (b.onclick = () => d.close()));
  $('form', d).onsubmit = (e) => {
    e.preventDefault();
    try {
      save?.(new FormData(e.target as HTMLFormElement));
      d.close();
    } catch (e: any) {
      $('.error', d).textContent = e.message;
    }
  };
  if (!d.open) d.showModal();
}
const encoded = (id: string) => document.getElementById(id)!.textContent!.trim();
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const utf = new TextDecoder();
function base64(s: string) {
  let b = new TextEncoder().encode(s),
    a = '';
  for (let i = 0; i < b.length; i += 16384) a += String.fromCharCode(...b.subarray(i, i + 16384));
  return btoa(a);
}
const wasm = new WebAssembly.Instance(new WebAssembly.Module(decode(encoded('wasm'))))
  .exports as unknown as {
  prepare: (n: number) => number;
  evaluate: () => number;
  size: () => number;
  memory: WebAssembly.Memory;
};
function engine(input: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(input)),
    ptr = wasm.prepare(bytes.length);
  new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
  const result = wasm.evaluate(),
    output = JSON.parse(utf.decode(new Uint8Array(wasm.memory.buffer, result, wasm.size())));
  if (output.error) throw Error(output.error);
  return output;
}
function calculate(p: Project, instances: Instance[]): Results {
  // Calculation-only records never enter a customer document or a page slot.
  const tables = p.tables.map((t) => ({ id: t.id, name: t.name, table: true, cells: t.columns }));
  const rows = p.tables.flatMap((t) =>
    t.rows.map((row) => ({ schemaId: t.id, id: row.id, rowName: row.name, values: row.values })),
  );
  const cards = new Map(
    p.pages.flatMap((page) =>
      page.slots
        .filter((slot) => slot.kind === 'Collection' && (slot.cardTitle || slot.cardSummary))
        .map((slot) => [slot.id, slot] as const),
    ),
  );
  // Only trust card rules from the project, never from an imported instance.
  const forms = instances.map(({ id, slotId, schemaId, values }) => {
    const slot = cards.get(slotId);
    return { id, schemaId, values, cardTitle: slot?.cardTitle, cardSummary: slot?.cardSummary };
  });
  return engine({
    schemas: [...p.schemas, p.global, ...tables],
    variables: p.variables,
    formCount: instances.length + 1,
    instances: [...forms, makeInst('', p.global.id, p.global.id), ...rows],
  });
}
function makeInst(slotId: string, schemaId: string, id: string = uid()): Instance {
  return { id, schemaId, slotId, values: {} };
}
// Snapshot input defaults on creation so a compatible release cannot silently
// substitute new defaults for records a customer already saved.
function newRecord(p: Project, slotId: string, schemaId: string): Instance {
  const i = makeInst(slotId, schemaId);
  for (const c of byId(p.schemas, schemaId)?.cells || []) {
    if (
      c.id &&
      !c.calculationOnly &&
      !c.rules?.value &&
      c.editable !== false &&
      c.value !== undefined
    )
      i.values[c.id] = c.value;
  }
  return i;
}
function fresh(p: Project): Doc {
  const instances = p.pages.flatMap((page) =>
    page.slots.flatMap((s) =>
      s.kind === 'Schema'
        ? [newRecord(p, s.id, s.target!)]
        : s.kind === 'Collection'
          ? (s.initial || []).map((t) => newRecord(p, s.id, t.schemaId))
          : [],
    ),
  );
  return {
    formspudVersion: release,
    format: 1,
    projectId: p.id,
    version: p.version,
    id: uid(),
    pageId: p.pages[0]?.id || '',
    instances,
  };
}
function display(c: Partial<Cell>, v: unknown) {
  if (v === '' || v == null) return '';
  if (c.type === 'Currency' && Number.isFinite(Number(v)))
    return Number(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  return typeof v === 'number'
    ? v.toLocaleString('en-US', { maximumFractionDigits: 8 })
    : String(v);
}
function styles(c: Cell) {
  return [
    color(c.color) && 'background:' + color(c.color),
    color(c.ink) && 'color:' + color(c.ink),
    c.bold && 'font-weight:650',
    c.italic && 'font-style:italic',
    c.border && 'box-shadow:inset 0 0 0 1px #637a71',
    c.size && 'font-size:' + clamp(c.size, 10, 36) + 'px',
    ['left', 'right', 'center'].includes(c.align!) && 'text-align:' + c.align,
  ]
    .filter(Boolean)
    .join(';');
}
function findCell(s: Schema, x: number, y: number) {
  return s.cells.find((c) => x >= c.x && y >= c.y && x < c.x + (c.w || 1) && y < c.y + (c.h || 1));
}
function table(s: Schema, edit: boolean, nx: number, ny: number, td: (c: Cell) => string) {
  const x0 = edit ? 0 : Math.min(...s.cells.map((c) => c.x)),
    y0 = edit ? 0 : Math.min(...s.cells.map((c) => c.y));
  if (!edit && !s.cells.length) return '';
  const endX = edit ? nx : Math.max(...s.cells.map((c) => c.x + (c.w || 1))),
    endY = edit ? ny : Math.max(...s.cells.map((c) => c.y + (c.h || 1)));
  let cols = edit ? '<col style="width:43px">' : '',
    head = '<th></th>',
    rows = '',
    width = edit ? 43 : 0;
  const covered = new Set<number>(),
    grid = new Map<number, Cell>();
  for (const c of s.cells) {
    for (let y = c.y; y < c.y + (c.h || 1); y++)
      for (let x = c.x; x < c.x + (c.w || 1); x++) covered.add(y * 10000 + x);
    grid.set(c.y * 10000 + c.x, c);
  }
  for (let x = x0; x < endX; x++) {
    let w = clamp(s.widths[x] || 112, 25, 500);
    width += w;
    cols += '<col style="width:' + w + 'px">';
    head += `<th data-col="${x}">${col(x)}<i data-resize="x:${x}"></i></th>`;
  }
  for (let y = y0; y < endY; y++) {
    rows += `<tr style="height:${clamp(s.heights[y] || 34, 14, 180)}px">${edit ? `<th data-row="${y}">${y + 1}<i data-resize="y:${y}"></i></th>` : ''}`;
    for (let x = x0; x < endX; x++) {
      const k = y * 10000 + x,
        c = grid.get(k);
      if (c || !covered.has(k)) rows += td(c || { x, y });
    }
    rows += '</tr>';
  }
  return `<table class="sheet" style="width:${width}px"><colgroup>${cols}</colgroup>${edit ? '<thead><tr>' + head + '</tr></thead>' : ''}<tbody>${rows}</tbody></table>`;
}
function col(i: number): string {
  return (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
}
function addr(c: Pick<Cell, 'x' | 'y'>) {
  return col(c.x) + (c.y + 1);
}
function spans(c: Cell) {
  return `colspan="${c.w || 1}" rowspan="${c.h || 1}"`;
}
function publish(p: Project, doc?: Doc) {
  // Leave unused workflows and their destinations out of the portable app.
  const workflows = publishedWorkflows(p);
  const project = {
    ...p,
    formspudVersion: release,
    workflows: workflows.length ? workflows : undefined,
  };
  const data = base64(JSON.stringify({ project, doc }));
  const urls = [
    ...(p.publishing?.mode === 'rest' ? ["'self'"] : []),
    ...new Set(
      workflows.flatMap(({ delivery }) =>
        delivery.kind === 'Webhook' ? [endpoint(delivery.url)] : [],
      ),
    ),
  ];
  const html = utf
    .decode(decode(encoded('shell')))
    .replace("connect-src 'none'", () => 'connect-src ' + (urls.join(' ') || "'none'"))
    .replace('<!--DATA-->', data)
    .replace('<!--WASM-->', encoded('wasm'))
    .replace('<!--SHELL-->', encoded('shell'))
    .replace('<!--TITLE-->', () => esc(p.name));
  download(p.name + (doc ? ' - Filled' : '') + '.html', html, 'text/html');
}

function errorLabel(message: string) {
  const code = message.match(/#(?:NAME\?|REF!|N\/A|UNSUPPORTED!|CYCLE!|MULTIPLE!)/)?.[0];
  if (code) return code;
  if (message.includes('Division by zero')) return '#DIV/0!';
  if (/Missing (referenced|table|range)|Broken reference|Unknown variable/.test(message))
    return '#REF!';
  return message.includes('Expected') ? '#VALUE!' : '#ERROR';
}
