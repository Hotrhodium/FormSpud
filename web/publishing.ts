// Configuration and value checks shared with Studio. No listeners or network code here.
const toolbarLabels = {
  title: 'App header',
  nav: 'Page navigation',
  new: 'New',
  open: 'Open',
  save: 'Save',
  copy: 'Export JSON',
  html: 'Save filled HTML',
  print: 'Print',
  info: 'About',
};
type Tool = keyof typeof toolbarLabels;
type Binding = { key: string; kind: 'variable' | 'input' | 'output'; id: string; slotId?: string };
type Publishing = {
  mode: 'local' | 'rest' | 'parent';
  path?: string;
  origin?: string;
  embedded: boolean;
  transparent: boolean;
  autosave: boolean;
  hidden: Tool[];
  fields: Binding[];
};
type PlayerSession = {
  project: Project;
  doc: Doc;
  readonly results: Results;
  status: ReturnType<typeof documentStatus>;
  snapshot(): Doc;
  render(): void;
};
type PlayerConnection = {
  save(doc: Doc): Promise<void>;
  readOnly?: boolean;
  emit?(event: string, value: unknown): void;
  listen?(session: PlayerSession): void;
};
function secureSite(u: URL) {
  return (
    u.protocol === 'https:' ||
    (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
  );
}
function checkPublishing(c?: Publishing) {
  if (c === undefined) return;
  if (
    !c ||
    !['local', 'rest', 'parent'].includes(c.mode) ||
    ![c.embedded, c.transparent, c.autosave].every((v) => typeof v === 'boolean') ||
    !Array.isArray(c.hidden) ||
    c.hidden.some((k) => typeof k !== 'string' || !Object.hasOwn(toolbarLabels, k)) ||
    !Array.isArray(c.fields) ||
    c.fields.length > 256 ||
    (c.mode !== 'parent' && (c.fields.length || c.origin !== undefined)) ||
    (c.mode !== 'rest' && c.path !== undefined) ||
    (c.mode === 'local' && c.autosave)
  )
    throw Error('Invalid publishing settings.');
  if (c.mode === 'rest') {
    if (
      typeof c.path !== 'string' ||
      c.path.length > 512 ||
      !/^\/[a-z0-9_-][a-z0-9_./-]*$/i.test(c.path) ||
      c.path.includes('//') ||
      c.path.split('/').some((v) => v === '.' || v === '..')
    )
      throw Error('Use a path on this website, such as /api/books, without a query or fragment.');
    if (c.hidden.includes('save') && !c.autosave)
      throw Error('Show Save or enable automatic saving for the website API.');
  }
  if (c.mode === 'parent') {
    let origin;
    try {
      origin = new URL(c.origin!);
    } catch {}
    if (!origin || origin.origin !== c.origin || !secureSite(origin))
      throw Error('Enter the exact HTTPS parent origin, such as https://books.example (no path).');
  }
  const keys = new Set<string>();
  for (const f of c.fields) {
    if (
      !f ||
      !uuid(f.id) ||
      !['input', 'output', 'variable'].includes(f.kind) ||
      (f.slotId !== undefined && !uuid(f.slotId)) ||
      typeof f.key !== 'string' ||
      !/^[a-z][a-z0-9_]{0,47}$/i.test(f.key) ||
      /^(constructor|prototype|__proto__)$/i.test(f.key) ||
      keys.has(f.key.toLowerCase())
    )
      throw Error(
        'Give each API field a unique name starting with a letter. Use letters, digits or underscores.',
      );
    keys.add(f.key.toLowerCase());
  }
}
function bindingCell(p: Project, f: Binding) {
  const slot = p.pages
    .flatMap((page) => page.slots)
    .find((s) => s.id === f.slotId && s.kind === 'Schema');
  const schema = f.slotId ? slot && byId(p.schemas, slot.target) : p.global;
  return schema && byId(schema.cells, f.id);
}
function bindingIssue(p: Project) {
  for (const f of p.publishing?.fields || []) {
    const cell = bindingCell(p, f);
    const variable = byId(p.variables, f.id);
    if (
      f.kind === 'variable'
        ? !variable || Array.isArray(variable.value) || f.slotId
        : !cell ||
          (f.kind === 'input' &&
            (!f.slotId || cell.calculationOnly || cell.editable === false || cell.rules?.value))
    )
      return 'Publishing · Choose a new source for ' + f.key + ' or remove the API field.';
  }
}
