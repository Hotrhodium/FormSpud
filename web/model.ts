const kinds: Kind[] = ['Text', 'Number', 'Currency', 'List', 'Boolean', 'Date'];
function same(a?: string, b?: string) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
function named<T extends { name?: string }>(a: T[], name: string) {
  return a.find((o) => same(o.name, name));
}
function unique(
  a: { name?: string; id?: string }[],
  name: string,
  id?: string,
  tableField = false,
) {
  if (
    !/^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(name) ||
    (!tableField && /^(true|false|this|value)$/i.test(name)) ||
    (!tableField && /^(?:[A-Z]|[A-I][A-Z])[1-9]\d*$/i.test(name))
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
    formspudVersion: release,
    global: { ...schema('Global'), ranges: [] },
    tables: [],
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
function sheets(project: Project) {
  return [...project.schemas, project.global];
}
function tableSheet(t: DataTable): Schema {
  return {
    id: t.id,
    name: t.name,
    cells: t.columns.map((column, x) => ({ ...column, x, y: 0 })),
    widths: {},
    heights: {},
  };
}
// Card expressions bind local names to shared field IDs. Each entry supplies
// its own matching cell, even if the member schemas use different layouts.
function cardSheet(g: Category): Schema {
  return {
    id: g.id,
    name: g.name,
    cells: g.fields.map((f, x) => ({ ...f, x, y: 0 })),
    widths: {},
    heights: {},
  };
}
function cardSource(p: Project, g: Category, rule?: Rule) {
  if (!rule) return '';
  return source(p, cardSheet(g), { ...rule, refs: rule.refs.map((ref) => ({ cell: ref.field })) });
}
function cardRule(p: Project, g: Category, expr?: string) {
  if (!expr?.trim()) return;
  const rule = compile(p, cardSheet(g), expr.trim());
  rule.refs = rule.refs.map((ref) => {
    if (
      !ref.cell ||
      ref.address ||
      ref.schema ||
      ref.category ||
      ref.all ||
      !byId(g.fields, ref.cell)
    )
      throw Error(
        'Use shared field names in card formulas. Available fields: ' +
          g.fields.map((f) => f.name).join(', '),
      );
    return { field: ref.cell };
  });
  return rule;
}
function rectangle(a: Position, b: Position): Rect {
  const area = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x) + 1,
    h: Math.abs(a.y - b.y) + 1,
  };
  checkArea(area);
  return area;
}
function checkArea(area: Rect) {
  if (
    ![area.x, area.y, area.w, area.h].every(Number.isInteger) ||
    area.x < 0 ||
    area.y < 0 ||
    area.w < 1 ||
    area.h < 1 ||
    area.x + area.w > 256 ||
    area.y + area.h > 5000 ||
    area.w * area.h > 8000
  )
    throw Error('Choose a range of up to 8,000 cells inside the sheet.');
}
function areaName(a: Rect, r: Ref = {}) {
  return (
    refAddress(a, r) +
    ':' +
    refAddress({ x: a.x + a.w - 1, y: a.y + a.h - 1 }, { lockX: r.endLockX, lockY: r.endLockY })
  );
}
function resolveWord(p: Project, s: Schema | undefined, word: string, cell?: Cell): Ref {
  const parts = word.split('.');
  const first = parts[0];
  const local = parts.length === 1 && named(s?.cells || [], first);
  const t = !local && named(p.tables, first);
  if (t) {
    if (parts.length === 1) return { table: t.id };
    const row = named(t.rows, parts[1]);
    const column = named(t.columns, parts.at(-1)!);
    if (parts.length === 2 && (row || column))
      return { table: t.id, row: row?.id, column: column?.id };
    if (parts.length === 3 && row && column) return { table: t.id, row: row.id, column: column.id };
    return { unresolved: word };
  }
  if (
    parts.length > 1 &&
    same(parts.at(-1), 'value') &&
    !(same(first, 'This') && byId(p.tables, s?.id))
  )
    parts.pop();
  const token = parts.at(-1)!;
  if (parts.length > 3 || word === '@') throw Error('Invalid reference');
  const g = parts.length > 1 && named(p.categories, first);
  if (g && parts.length === 2) {
    const f = named(g.fields, token);
    return f ? { category: g.id, field: f.id } : { unresolved: word };
  }
  if (!local && parts.length === 1) {
    const v = named(p.variables, first);
    if (v) return { variable: v.id };
    const global = named(p.global.cells, first);
    if (global?.id) return { schema: p.global.id, cell: global.id };
  }
  if (!local && (parts.length === 1 || same(first, 'Global'))) {
    const range = named(p.global.ranges || [], token);
    if (range) return { range: range.id, schema: p.global.id };
  }
  let target = s;
  const ref: Ref = {};
  if (parts.length > 1 && !same(first, 'This')) {
    target = named(sheets(p), parts[parts.length - 2]);
    if (!target || (parts.length === 3 && (!g || target.categoryId !== g.id)))
      return { unresolved: word };
    ref.schema = target.id;
    if (g) ref.category = g.id;
  }
  const [start, finish] = token.split(':').map(parseAddress);
  if (start && target && !byId(p.tables, target.id)) {
    if (token.includes(':') && !finish) return { unresolved: word };
    ref.lockX = start.lockX;
    ref.lockY = start.lockY;
    if (finish) {
      ref.area = rectangle(start, finish);
      ref.endLockX = finish.lockX;
      ref.endLockY = finish.lockY;
    } else {
      ref.address = true;
      bindAddress(target, ref, start.x, start.y);
    }
    return ref;
  }
  const self = parts.length === 1 && same(token, 'Value');
  const c = self ? cell : named(target?.cells || [], token);
  if (!c?.id) return { unresolved: word };
  if (self) ref.self = true;
  ref.cell = c.id;
  return ref;
}
function compile(p: Project, s: Schema | undefined, raw: string, cell?: Cell): Rule {
  if (raw.length > 8192) throw Error('Formula too long');
  const refs: Ref[] = [];
  const src = raw.trim().replace(/^=/, '').replace(/[“”]/g, '"');
  const code = src.replace(
    /"(?:[^"]|"")*"|#REF!(?:\([^()"]+\))?|[A-Za-z_$][A-Za-z0-9_.$]*(?::\$?[a-zA-Z]{1,2}\$?\d+)?|@/g,
    (word, offset) => {
      if (
        word.startsWith('"') ||
        /^(true|false)$/i.test(word) ||
        /^\s*\(/.test(src.slice(offset + word.length))
      )
        return word;
      const r: Ref = word.startsWith('#REF!')
        ? { external: word.slice(6, -1) || '#REF!' }
        : resolveWord(p, s, word, cell);
      if (/\bALL\s*\(\s*$/i.test(src.slice(0, offset))) r.all = true;
      refs.push(r);
      return '@' + (refs.length - 1);
    },
  );
  engine({ check: code });
  return { code, refs };
}
function draftFormula(p: Project, s: Schema, raw: string, c?: Cell): Rule {
  try {
    return compile(p, s, raw, c);
  } catch (err: any) {
    return { code: '', refs: [], raw, issue: err.message };
  }
}
function rulesIn(s: Schema) {
  const rules: { rule: Rule; cell?: Cell }[] = [];
  if (s.allow) rules.push({ rule: s.allow });
  for (const cell of s.cells)
    for (const rule of Object.values(cell.rules || {})) rules.push({ rule, cell });
  return rules;
}
function ruleSheets(project: Project) {
  return [...sheets(project), ...project.tables.map(tableSheet)];
}
function source(p: Project, s: Schema | undefined, rule?: Rule): string {
  if (!rule) return '';
  if (rule.raw) return rule.raw;
  return (
    '=' +
    rule.code.replace(/"(?:[^"]|"")*"|@(\d+)/g, (token, n) => {
      if (token.startsWith('"')) return token;
      const r = rule.refs[n];
      if (!r) return '#REF!';
      if (r.unresolved) return r.unresolved;
      if (r.external) return r.external === '#REF!' ? '#REF!' : '#REF!(' + r.external + ')';
      if (r.table) {
        const t = byId(p.tables, r.table);
        if (!t) return '#REF!';
        return [
          t.name,
          r.row && (byId(t.rows, r.row)?.name || '#REF!'),
          r.column && (byId(t.columns, r.column)?.name || '#REF!'),
        ]
          .filter(Boolean)
          .join('.');
      }
      if (r.range) return 'Global.' + (byId(p.global.ranges || [], r.range)?.name || '#REF!');
      if (r.variable) return byId(p.variables, r.variable)?.name || '#REF!';
      const g = byId(p.categories, r.category);
      if (r.field) return g?.name + '.' + (byId(g?.fields || [], r.field)?.name || '#REF!');
      const target = r.schema ? byId(sheets(p), r.schema) : s,
        c = byId(target?.cells || [], r.cell);
      if (r.area) return (r.schema ? (target?.name || '#REF!') + '.' : '') + areaName(r.area, r);
      if (r.self) return 'Value';
      if (r.pending && target)
        return (r.schema ? target.name + '.' : '') + refAddress(r.pending, r);
      if (c?.id && c.name && !r.schema && byId(p.tables, s?.id)) return 'This.' + c.name;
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
    c.rules.value = draftFormula(p, s, value, c);
    if (c.rules.value.issue) notify(c.rules.value.issue);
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
  check(
    compatibleRelease(p.formspudVersion) && p.global?.name === 'Global' && Array.isArray(p.tables),
    'Open a versioned FormSpud 1.x project supported by this Studio release. Pre-release files cannot be imported.',
  );
  check(p.version >= 1 && Number.isSafeInteger(p.version));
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
  checkPublishing(p.publishing);
  checkWorkflows(p, register);
  const names = [
    ...sheets(p),
    ...p.categories,
    ...p.variables,
    ...p.tables,
    ...(p.global.ranges || []),
  ];
  for (const area of p.global.ranges || []) checkArea(area);
  check(!p.global.categoryId && !p.global.allow);
  check(p.tables.length <= 128);
  let stored = 0;
  for (const t of p.tables) {
    check(t.columns.length > 0 && t.columns.length <= 128 && t.rows.length <= 5000);
    stored += t.columns.length * t.rows.length;
    check(stored <= 50000, 'Keep lookup tables under 50,000 cells per project.');
    const fields = new Set<string>();
    function tableName(name: string) {
      unique([], name, undefined, true);
      if (fields.has(name.toLowerCase())) throw Error(name + ' is already in use in this table.');
      fields.add(name.toLowerCase());
    }
    for (const column of t.columns) {
      register(column);
      tableName(column.name);
      check(kinds.includes(column.type) && column.type !== 'List');
      if (column.rules)
        check(
          typeof column.rules.value.code === 'string' && Array.isArray(column.rules.value.refs),
        );
    }
    if (t.key) check(byId(t.columns, t.key), 'Missing key column.');
    for (const row of t.rows) {
      register(row);
      check(typeof row.name === 'string');
      if (row.name) tableName(row.name);
      for (const [k, v] of Object.entries(row.values)) {
        const column = byId(t.columns, k);
        check(
          column &&
            (v === '' ||
              typeof v ===
                (numericField(column)
                  ? 'number'
                  : column.type === 'Boolean'
                    ? 'boolean'
                    : 'string')),
          'Invalid table data.',
        );
      }
    }
  }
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
  for (const s of sheets(p)) {
    check(s.widths && s.heights && Array.isArray(s.cells) && s.cells.length <= 8000);
    const covered = new Set<number>();
    for (const c of s.cells) {
      if (c.id) {
        register(c);
        if (c.name) {
          unique(s.cells, c.name, c.id);
          if (s === p.global) unique(names, c.name);
        }
        check(kinds.includes(c.type!));
      }
      check(c.calculationOnly === undefined || (c.id && typeof c.calculationOnly === 'boolean'));
      check(c.invalidChoice === undefined || ['keep', 'clear', 'first'].includes(c.invalidChoice));
      check(!c.rules?.options || c.type === 'List', 'Options formulas require a List cell.');
      check(!c.name || typeof c.name === 'string');
      check(!c.label || typeof c.label === 'string');
      check(!c.value || ['number', 'string', 'boolean'].includes(typeof c.value));
      for (const prop of [c.ink, c.color])
        check(!prop || (typeof prop === 'string' && !!color(prop)));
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
          c.x + (c.w ?? 1) <= 256 &&
          c.y + (c.h ?? 1) <= 5000 &&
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
  for (const s of ruleSheets(p)) {
    for (const { rule, cell } of rulesIn(s)) {
      for (const ref of rule.refs) {
        if (ref.area) checkArea(ref.area);
        if (ref.unresolved) {
          const next = resolveWord(p, cell ? s : undefined, ref.unresolved, cell);
          if (!next.unresolved) {
            delete ref.unresolved;
            Object.assign(ref, next);
          }
        }
        if (!ref.pending) continue;
        const target = ref.schema ? byId(sheets(p), ref.schema) : s;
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
      for (const prop of [sl.collapsible, sl.startCollapsed, sl.expandNew, sl.accordion])
        check(prop === undefined || typeof prop === 'boolean');
      for (const rule of [sl.cardTitle, sl.cardSummary])
        if (rule)
          check(
            sl.kind === 'Collection' &&
              typeof rule.code === 'string' &&
              Array.isArray(rule.refs) &&
              rule.refs.every((ref) => ref.field && Object.keys(ref).length === 1),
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
  const bindingError = bindingIssue(p);
  if (bindingError) errors.push(bindingError);
  const r = calculate(p, instances);
  for (const s of ruleSheets(p)) {
    const g = group(p, s);
    if (s.categoryId && (!g || missing(s, g).length))
      errors.push(s.name + ': missing category fields');
    const test = (rule: Rule, c?: Cell) => {
      try {
        if (rule.issue) throw Error(rule.issue);
        for (const ref of rule.refs) {
          if (ref.unresolved) throw Error('#NAME? Unknown name ' + ref.unresolved);
          if (ref.external) throw Error('#REF! Review pasted reference ' + ref.external);
          if (ref.pending) throw Error('Activate ' + addr(ref.pending) + ' to use it in a formula');
        }
        const src = source(p, s, rule);
        if (src.replace(/"(?:[^"]|"")*"/g, '').includes('#REF!')) throw Error('Broken reference');
        engine({ check: rule.code });
      } catch (e: any) {
        errors.push(s.name + ' ' + (c ? addr(c) : '') + ': ' + e.message);
      }
    };
    if (s.allow) test(s.allow);
    for (const c of s.cells)
      if (c.id) {
        for (const rule of Object.values(c.rules || {})) test(rule, c);
        if (
          c.type === 'List' &&
          !c.rules?.options &&
          !p.tables.some((t) => byId(t.columns, c.list)) &&
          !listValues(p, c, r).length
        )
          errors.push(s.name + ' ' + addr(c) + ': choose a list');
        const err = r.cells[s.id]?.[c.id]?.error;
        if (err) errors.push(s.name + ' ' + addr(c) + ': ' + err);
      }
  }
  for (const t of p.tables) {
    const seen = new Set<string>();
    for (const [index, row] of t.rows.entries()) {
      const values = r.cells[row.id];
      for (const col of t.columns) {
        const error = values?.[col.id]?.error;
        if (error) errors.push(`${t.name} · ${row.name || index + 1} · ${col.name} · ${error}`);
      }
      if (t.key) {
        const v = String(values?.[t.key]?.value ?? '').toLowerCase();
        if (!v || seen.has(v)) errors.push(t.name + ' · Key values must be filled in and unique');
        seen.add(v);
      }
    }
  }
  for (const page of p.pages)
    for (const sl of page.slots) {
      const g = byId(p.categories, sl.target);
      if (g && sl.kind === 'Collection') {
        for (const rule of [sl.cardTitle, sl.cardSummary])
          if (rule) {
            try {
              if (rule.refs.some((ref) => !byId(g.fields, ref.field)))
                throw Error('Missing shared field');
              engine({ check: rule.code });
            } catch (e: any) {
              errors.push(page.name + ' · Card formula · ' + e.message);
            }
          }
      }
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
