const kinds: Kind[] = ['Text', 'Number', 'Currency', 'List', 'Boolean', 'Date'];
function same(a?: string, b?: string) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
function named<T extends { name?: string }>(a: T[], name: string) {
  return a.find((o) => same(o.name, name));
}
function unique(a: { name?: string; id?: string }[], name: string, id?: string) {
  if (
    !/^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(name) ||
    /^(true|false|this|value)$/i.test(name) ||
    /^(?:[A-Z]|[A-I][A-Z])[1-9]\d*$/i.test(name)
  )
    throw Error('Use an identifier like FloorArea, not an address or reserved word.');
  if (a.some((x) => same(x.name, name) && (!id || x.id !== id)))
    throw Error(name + ' is already in use');
}
function schema(name: string): Schema {
  return { id: uid(), name, cells: [], heights: {}, widths: {} };
}
function blank(name: string): Project {
  return {
    id: uid(),
    name,
    format: 1,
    version: 1,
    about: '',
    categories: [],
    variables: [],
    schemas: [],
    pages: [],
  };
}
function group(p: Project, s: Schema) {
  return byId(p.categories, s.categoryId);
}
function syncFields(p: Project, s: Schema) {
  for (const c of s.cells) {
    const f = c.id && c.name ? named(group(p, s)?.fields || [], c.name) : undefined;
    if (f && c.type === f.type) c.fieldId = f.id;
    else delete c.fieldId;
  }
}
function missing(s: Schema, g: Category) {
  return g.fields.filter(
    (f) => !s.cells.some((c) => !!c.id && same(c.name, f.name) && c.type === f.type),
  );
}
function parseAddress(token: string) {
  const m = /^(\$?)([a-z]{1,2})(\$?)([1-9]\d*)$/i.exec(token);
  if (!m) return;
  const x = Array.from(m[2].toUpperCase()).reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0) - 1;
  const y = Number(m[4]) - 1;
  if (x >= 256 || y >= 5000) return;
  return { x, y, lockX: !!m[1], lockY: !!m[3] };
}
function refAddress(pos: { x: number; y: number }, r: Pick<Ref, 'lockX' | 'lockY'>) {
  return (r.lockX ? '$' : '') + col(pos.x) + (r.lockY ? '$' : '') + (pos.y + 1);
}
function bindAddress(s: Schema, r: Ref, x: number, y: number) {
  if (x < 0 || x >= 256 || y < 0 || y >= 5000)
    throw Error('Reference would leave the sheet. Lock the row or column with $.');
  const c = findCell(s, x, y);
  if (c?.id) {
    r.cell = c.id;
    delete r.pending;
  } else {
    delete r.cell;
    r.pending = { x, y };
  }
}
// Store bound references alongside the expression. The display string is regenerated from IDs.
function compile(p: Project, s: Schema | undefined, raw: string, cell?: Cell): Rule {
  const refs: Ref[] = [],
    src = raw.trim().replace(/^=/, '');
  const code = src.replace(/"(?:[^"]|"")*"|[A-Za-z_$][A-Za-z0-9_.$]*|@/g, (word, offset) => {
    if (
      word.startsWith('"') ||
      /^(true|false)$/i.test(word) ||
      /^\s*\(/.test(src.slice(offset + word.length))
    )
      return word;
    const parts = word.split('.');
    if (parts.length > 1 && same(parts.at(-1), 'value')) parts.pop();
    const token = parts.at(-1)!,
      r: Ref = {},
      first = parts[0];
    const g = parts.length > 1 && named(p.categories, first);
    const v = parts.length === 1 && !named(s?.cells || [], first) && named(p.variables, first);
    if (parts.length > 3 || word === '@') throw Error('Invalid reference');
    if (g && parts.length === 2) {
      const f = named(g.fields, token);
      if (!f) throw Error('Unknown shared field ' + token);
      r.category = g.id;
      r.field = f.id;
    } else if (v) {
      r.variable = v.id;
    } else {
      let target = s;
      if (parts.length > 1 && !same(first, 'This')) {
        target = named(p.schemas, parts[parts.length - 2]);
        if (!target || (parts.length === 3 && (!g || target.categoryId !== g.id)))
          throw Error('Unknown schema in ' + word);
        r.schema = target.id;
        if (g) r.category = g.id;
        if (/\bALL\s*\(\s*$/i.test(src.slice(0, offset))) r.all = true;
      }
      const address = parseAddress(token);
      if (address && target) {
        r.address = true;
        if (address.lockX) r.lockX = true;
        if (address.lockY) r.lockY = true;
        bindAddress(target, r, address.x, address.y);
      } else {
        const self = same(token, 'Value') && parts.length === 1;
        const c = self ? cell : target?.cells.find((c) => c.id && same(c.name, token));
        if (!c?.id) throw Error('Unknown or inactive cell: ' + word);
        r.cell = c.id;
        if (self) r.self = true;
      }
    }
    refs.push(r);
    return '@' + (refs.length - 1);
  });
  engine({ check: code });
  return { code, refs };
}
function source(p: Project, s: Schema | undefined, rule?: Rule): string {
  if (!rule) return '';
  return (
    '=' +
    rule.code.replace(/"(?:[^"]|"")*"|@(\d+)/g, (token, n) => {
      if (token.startsWith('"')) return token;
      const r = rule.refs[n];
      if (!r) return '#REF!';
      if (r.variable) return byId(p.variables, r.variable)?.name || '#REF!';
      const g = byId(p.categories, r.category);
      if (r.field) return g?.name + '.' + (byId(g?.fields || [], r.field)?.name || '#REF!');
      const target = r.schema ? byId(p.schemas, r.schema) : s,
        c = byId(target?.cells || [], r.cell);
      if (r.self) return 'Value';
      if (r.pending && target) return (r.schema ? target.name + '.' : '') + refAddress(r.pending, r);
      if (!c || !c.id || (r.category && (!g || target?.categoryId !== g.id))) return '#REF!';
      return (
        (g ? g.name + '.' : '') +
        (r.schema ? target!.name + '.' : '') +
        (r.address || !c.name ? refAddress(c, r) : c.name)
      );
    })
  );
}
function assign(c: Cell, value: string, s: Schema, p: Project) {
  c.rules ??= {};
  if (value.trim().startsWith('=')) {
    c.rules.value = compile(p, s, value, c);
    return;
  }
  delete c.rules.value;
  if (value !== '' && ['Number', 'Currency'].includes(c.type!)) {
    if (!Number.isFinite(Number(value))) throw Error('Enter a number or a formula starting with =');
    c.value = Number(value);
  } else c.value = c.type === 'Boolean' ? value === 'true' : value;
}
function checkStructure(p: Project) {
  const check = (v: unknown, msg = 'Invalid project structure') => {
    if (!v) throw Error(msg);
  };
  check(JSON.stringify(p).length < 15000000, 'Project too large. Use smaller images.');
  check(
    p?.format === 1 && typeof p.name === 'string' && Number.isInteger(p.version),
    'Open a FormSpud project JSON file.',
  );
  const ids = new Set<string>();
  function register(o: { id?: string }) {
    check(uuid(o.id) && !ids.has(o.id!), 'Missing or duplicate UUID');
    ids.add(o.id!);
  }
  register(p);
  check(
    p.pages.length <= 256 &&
      p.schemas.length <= 256 &&
      p.variables.length <= 1000 &&
      p.categories.length <= 256,
  );
  checkBranding(p);
  checkWorkflows(p, register);
  const names = [...p.schemas, ...p.categories, ...p.variables];
  for (const o of names) {
    check(typeof o.name === 'string');
    register(o);
    unique(names, o.name, o.id);
  }
  for (const g of p.categories)
    for (const f of g.fields) {
      register(f);
      unique(g.fields, f.name, f.id);
      check(kinds.includes(f.type));
    }
  for (const s of p.schemas) {
    check(s.widths && s.heights && Array.isArray(s.cells) && s.cells.length <= 8000);
    const covered = new Set<number>();
    for (const c of s.cells) {
      if (c.id) {
        register(c);
        if (c.name) unique(s.cells, c.name, c.id);
        check(kinds.includes(c.type!));
      }
      check(!c.name || typeof c.name === 'string');
      check(!c.label || typeof c.label === 'string');
      check(!c.value || ['number', 'string', 'boolean'].includes(typeof c.value));
      for (const prop of [c.ink, c.color]) check(!prop || (typeof prop === 'string' && !!color(prop)));
      for (const rule of Object.values(c.rules || {}))
        check(typeof rule.code === 'string' && Array.isArray(rule.refs));
      if (c.rules && !c.id) throw Error('Inactive cell with rules');
      for (const n of [c.x, c.y, c.h ?? 1, c.w ?? 1]) check(Number.isInteger(n));
      check(
        c.x >= 0 &&
          c.y >= 0 &&
          c.x < 256 &&
          c.y < 5000 &&
          (c.h ?? 1) > 0 &&
          (c.w ?? 1) > 0 &&
          (c.h ?? 1) <= 50 &&
          (c.w ?? 1) <= 32,
      );
      for (let y = c.y; y < c.y + (c.h || 1); y++)
        for (let x = c.x; x < c.x + (c.w || 1); x++) {
          check(!covered.has(y * 10000 + x), 'Merged cells overlap');
          covered.add(y * 10000 + x);
        }
      check(covered.size <= 20000, 'Sheetlet is too large');
    }
    if (s.cells.length) {
      const xs = s.cells.map((c) => c.x),
        ys = s.cells.map((c) => c.y);
      check(
        (1 + Math.max(...xs) - Math.min(...xs)) * (1 + Math.max(...ys) - Math.min(...ys)) <= 25000,
        'Keep each sheetlet within 25,000 grid positions.',
      );
    }
    syncFields(p, s);
  }
  // Only drafts can bind by coordinates. Deleted UUIDs must stay broken.
  for (const s of p.schemas) {
    for (const rule of [s.allow, ...s.cells.flatMap((c) => Object.values(c.rules || {}))]) {
      if (!rule) continue;
      for (const ref of rule.refs) {
        if (!ref.pending) continue;
        const target = ref.schema ? byId(p.schemas, ref.schema) : s;
        const { x, y } = ref.pending;
        check(Number.isInteger(x) && Number.isInteger(y));
        if (target) bindAddress(target, ref, x, y);
      }
    }
  }
  for (const v of p.variables)
    check(
      typeof v.value === 'number' ||
        typeof v.value === 'string' ||
        (Array.isArray(v.value) && v.value.every((x) => typeof x === 'string')),
    );
  for (const a of p.pages) {
    register(a);
    check(typeof a.name === 'string' && a.slots.length <= 256);
    for (const sl of a.slots) {
      register(sl);
      check(['Collection', 'Schema', 'Text', 'Chart', 'Image', 'Button'].includes(sl.kind));
      check(
        sl.alignment === undefined || slotAlignments.includes(sl.alignment),
        'Invalid slot alignment',
      );
      if (sl.kind === 'Chart' && sl.chart !== undefined)
        check(validChartOptions(sl.chart), 'Invalid chart settings');
      if (sl.kind === 'Image')
        check(/^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(sl.image!));
      for (const i of sl.initial || []) register(i);
    }
  }
}
function inspect(p: Project) {
  const errors: string[] = [],
    instances = p.schemas.map((s) => makeInst('', s.id, s.id));
  const r = calculate(p, instances);
  for (const s of p.schemas) {
    const g = group(p, s);
    if (s.categoryId && (!g || missing(s, g).length)) errors.push(s.name + ': missing category fields');
    const test = (rule: Rule, c?: Cell) => {
      try {
        for (const ref of rule.refs)
          if (ref.pending) throw Error('Activate ' + addr(ref.pending) + ' to use it in a formula');
        const src = source(p, s, rule);
        if (src.includes('#REF!')) throw Error('Broken reference');
        engine({ check: rule.code });
      } catch (e: any) {
        errors.push(s.name + ' ' + (c ? addr(c) : '') + ': ' + e.message);
      }
    };
    if (s.allow) test(s.allow);
    for (const c of s.cells)
      if (c.id) {
        for (const rule of Object.values(c.rules || {})) test(rule, c);
        if (c.type === 'List' && !listValues(p, c).length)
          errors.push(s.name + ' ' + addr(c) + ': choose a list');
        const err = r.cells[s.id]?.[c.id]?.error;
        if (err) errors.push(s.name + ' ' + addr(c) + ': ' + err);
      }
  }
  for (const page of p.pages)
    for (const sl of page.slots) {
      const g = byId(p.categories, sl.target);
      if (
        (sl.kind === 'Button' && !byId(p.workflows || [], sl.target)) ||
        (sl.kind === 'Schema' && !byId(p.schemas, sl.target)) ||
        (sl.kind === 'Collection' &&
          (!g || sl.initial?.some((i) => byId(p.schemas, i.schemaId)?.categoryId !== g.id))) ||
        (sl.kind === 'Chart' && !validChartSource(p, sl))
      )
        errors.push(page.name + ': incomplete ' + sl.kind + ' slot');
    }
  for (const w of p.workflows || []) {
    const issue = workflowIssue(p, w);
    if (issue) errors.push(w.name + ' · ' + issue);
  }
  return { r, errors: [...new Set([...errors, ...r.errors])] };
}
