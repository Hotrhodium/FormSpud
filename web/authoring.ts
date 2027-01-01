// Studio commands only. Build a candidate without touching the live editor or calling
// generic UI actions. The same schema describes inputs to agents and checks them here.
type AgentShape = {
  type?: 'object' | 'array' | 'string' | 'boolean' | 'number' | 'integer';
  properties?: Record<string, AgentShape>;
  required?: string[];
  additionalProperties?: boolean;
  items?: AgentShape;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  description?: string;
  anyOf?: AgentShape[];
};
const aObject = (
  properties: Record<string, AgentShape> = {},
  required: string[] = [],
): AgentShape => ({ type: 'object', properties, required, additionalProperties: false });
const aText = (maxLength = 60, minLength = 1): AgentShape => ({
  type: 'string',
  minLength,
  maxLength,
});
const aChoice = (...values: string[]): AgentShape => ({ type: 'string', enum: values });
const aList = (items: AgentShape, maxItems: number, minItems = 1): AgentShape => ({
  type: 'array',
  items,
  maxItems,
  minItems,
});
const aInt = (minimum: number, maximum: number): AgentShape => ({
  type: 'integer',
  minimum,
  maximum,
});
const aBool: AgentShape = { type: 'boolean' };
const aScalar: AgentShape = { anyOf: [aText(8192, 0), { type: 'number' }, aBool] };
function checkAgentArgs(shape: AgentShape, v: any, path = 'input'): void {
  const bad = (why: string): never => {
    throw Error(path + ' · ' + why);
  };
  if (shape.anyOf) {
    for (const branch of shape.anyOf) {
      if (branch.properties?.op?.enum?.includes(v?.op)) return checkAgentArgs(branch, v, path);
      try {
        checkAgentArgs(branch, v, path);
        return;
      } catch {}
    }
    bad(shape.anyOf[0].properties?.op ? 'Unknown operation.' : 'Unexpected value type.');
  } else if (shape.type === 'object') {
    if (
      !v ||
      typeof v !== 'object' ||
      Array.isArray(v) ||
      Object.getPrototypeOf(v) !== Object.prototype
    )
      bad('Expected an object.');
    for (const k of shape.required!) if (!Object.hasOwn(v, k)) bad('Missing ' + k);
    for (const k of Object.keys(v)) {
      if (!Object.hasOwn(shape.properties!, k)) bad('Unexpected key ' + k);
      checkAgentArgs(shape.properties![k], v[k], path + '.' + k);
    }
  } else if (shape.type === 'array') {
    if (!Array.isArray(v) || v.length < shape.minItems! || v.length > shape.maxItems!)
      bad('Expected ' + shape.minItems + '–' + shape.maxItems + ' items.');
    for (let i = 0; i < v.length; i++) checkAgentArgs(shape.items!, v[i], path + '[' + i + ']');
  } else if (shape.type === 'integer') {
    if (!Number.isSafeInteger(v) || v < shape.minimum! || v > shape.maximum!)
      bad('Integer out of range.');
  } else if (typeof v !== shape.type || (shape.type === 'number' && !Number.isFinite(v)))
    bad('Expected ' + shape.type);
  else if (shape.enum && !shape.enum.includes(v)) bad('Choose ' + shape.enum.join(', '));
  else if (
    shape.type === 'string' &&
    (v.length < shape.minLength! || v.length > shape.maxLength! || v.includes('\0'))
  )
    bad('Invalid text or length.');
}
const agentName = aText(48);
const agentAddress = { ...aText(8), description: 'A1 address in this schema.' };
const agentRule = aText(8192);
const agentField = aObject({ name: agentName, type: aChoice(...kinds) }, ['name', 'type']);
const agentCell = aObject(
  {
    address: agentAddress,
    name: agentName,
    type: aChoice(...kinds),
    label: aText(4096, 0),
    value: aScalar,
    formula: agentRule,
    list: { ...aText(97), description: 'List variable or Table.Column' },
    options: { ...agentRule, description: 'Formula returning a list, e.g. =UNIQUE(Rooms.Name)' },
    invalidChoice: aChoice('keep', 'clear', 'first'),
    calculationOnly: aBool,
    editable: aBool,
    visible: aBool,
    enabled: aBool,
    required: aBool,
    message: aText(512, 0),
    color: aText(7),
    ink: aText(7),
    size: aInt(8, 36),
    bold: aBool,
    italic: aBool,
    border: aBool,
    align: aChoice('left', 'center', 'right'),
  },
  ['address'],
);
const agentOperations: Record<string, AgentShape> = {};
function defineChange(
  op: string,
  properties: Record<string, AgentShape>,
  required: string[],
  description: string,
) {
  agentOperations[op] = {
    ...aObject({ op: aChoice(op), ...properties }, ['op', ...required]),
    description,
  };
}
defineChange(
  'create_category',
  { name: agentName, fields: aList(agentField, 64) },
  ['name', 'fields'],
  'Shared fields for repeating entries.',
);
defineChange(
  'create_variable',
  {
    name: agentName,
    value: { anyOf: [aText(4096, 0), { type: 'number' }, aList(aText(512), 256)] },
  },
  ['name', 'value'],
  'Scalar or list of text choices.',
);
defineChange(
  'create_table',
  { name: agentName, columns: aList(agentField, 64), rows: aList(aList(aScalar, 64), 256) },
  ['name', 'columns', 'rows'],
  'Lookup table with literal row arrays in column order.',
);
defineChange(
  'create_schema',
  { name: agentName, category: agentName, allow: agentRule, cells: aList(agentCell, 500) },
  ['name'],
  'New grid. Include all category fields when assigning a category.',
);
defineChange(
  'update_cells',
  { schema: agentName, cells: aList(agentCell, 500) },
  ['schema', 'cells'],
  'Patch cells by address. Use label for static text, value for input defaults, formula for calculations. Global is supported.',
);
defineChange(
  'set_expression',
  {
    schema: agentName,
    address: agentAddress,
    attribute: aChoice(
      'value',
      'enabled',
      'editable',
      'visible',
      'required',
      'valid',
      'color',
      'options',
    ),
    formula: agentRule,
  },
  ['schema', 'address', 'attribute', 'formula'],
  'Set a rule on an active cell.',
);
defineChange('create_page', { name: aText() }, ['name'], 'Create an empty page.');
defineChange(
  'add_slot',
  {
    page: aText(),
    kind: aChoice('Schema', 'Collection', 'Chart', 'Text', 'Button'),
    target: aText(),
    title: aText(4096),
    alignment: aChoice(...slotAlignments),
    initial: aList(agentName, 100),
    addLabel: aText(),
    collapsible: aBool,
    startCollapsed: aBool,
    expandNew: aBool,
    accordion: aBool,
    cardTitle: agentRule,
    cardSummary: agentRule,
    by: agentName,
    metric: agentName,
    chartType: aChoice(...Object.keys(chartTypes)),
  },
  ['page', 'kind'],
  'Use target name for schema, collection category, chart category/schema or local workflow. Text uses title. Chart requires by and metric. Collection initial takes member schema names.',
);
defineChange(
  'update_branding',
  {
    publisher: aText(120),
    license: aText(8192),
    background: aText(7),
    header: aText(7),
    button: aText(7),
    accent: aText(7),
    nav: aText(7),
  },
  [],
  'Publisher, license text and #RRGGBB colors.',
);
defineChange(
  'create_workflow',
  { name: aText(), schema: agentName, fields: aList(agentName, 100) },
  ['name', 'schema', 'fields'],
  'Local JSON download of named cells. Use add_slot Button and target the workflow by name.',
);
const agentBatchShape = aObject(
  { changes: aList({ anyOf: Object.values(agentOperations) }, 100), dryRun: aBool },
  ['changes'],
);
function agentFind<T extends { name?: string }>(items: T[], name: string): T {
  const matches = items.filter((o) => same(o.name, name));
  if (!name || matches.length !== 1)
    throw Error('Expected one match for ' + (name || '(missing name)'));
  return matches[0];
}
function agentPos(address: string) {
  const pos = parseAddress(address);
  if (!pos || pos.lockX || pos.lockY) throw Error('Invalid cell address ' + address);
  return { x: pos.x, y: pos.y };
}
function agentColor(value: string) {
  if (!color(value)) throw Error('Use a six-digit hex color.');
  return value;
}
function checkAgentValue(type: Kind, value: Scalar) {
  if (
    value !== '' &&
    typeof value !==
      (['Number', 'Currency'].includes(type) ? 'number' : type === 'Boolean' ? 'boolean' : 'string')
  )
    throw Error('Wrong default type for ' + type);
}
function agentCandidate(original: Project, changes: any[]) {
  const draft = structuredClone(original);
  const formulas: (() => void)[] = [];
  // Deferred binding permits forward references, but never silently changes
  // the order of two assignments to the same field.
  const writes = new Set<string>();
  function reserve(c: Cell, key: string) {
    const id = c.id + ':' + key;
    if (writes.has(id)) throw Error('Assign ' + key + ' only once per cell in a batch.');
    writes.add(id);
  }
  const summary: string[] = [];
  let count = 0,
    focus: string | undefined;
  function patch(s: Schema, data: any) {
    if (++count > 500) throw Error('Limit batches to 500 cells.');
    const pos = agentPos(data.address);
    let cell = findCell(s, pos.x, pos.y);
    if (cell && (cell.x !== pos.x || cell.y !== pos.y))
      throw Error('Choose the top left of a merged cell.');
    if (!cell) {
      cell = { ...pos };
      s.cells.push(cell);
    }
    const c = cell;
    const active = [
      'type',
      'name',
      'value',
      'formula',
      'list',
      'options',
      'invalidChoice',
      'calculationOnly',
      'required',
      'enabled',
      'visible',
      'editable',
      'message',
    ].some((k) => Object.hasOwn(data, k));
    if (data.label !== undefined) {
      if (active || c.id) throw Error('Keep static labels separate from active cells.');
      c.label = data.label;
    }
    if (active) {
      if (!c.id && c.label)
        throw Error('Choose a blank or active cell instead of replacing a label.');
      c.id ??= uid();
      c.type =
        data.type ??
        c.type ??
        (data.list || data.options
          ? 'List'
          : data.formula
            ? formulaKind(data.formula)
            : typeof data.value === 'number'
              ? 'Number'
              : typeof data.value === 'boolean'
                ? 'Boolean'
                : 'Text');
      if (data.name) c.name = data.name;
      if (data.list) {
        if (data.options || c.type !== 'List') throw Error('Use list or options on a List cell.');
        const [table, column, ...extra] = data.list.split('.');
        if (extra.length || (!column && data.list.includes('.')))
          throw Error('Expected Table.Column');
        if (column) c.list = agentFind(agentFind(draft.tables, table).columns, column).id;
        else {
          const list = agentFind(draft.variables, table);
          if (!Array.isArray(list.value)) throw Error('Expected a list variable.');
          c.list = list.id;
        }
        if (c.rules) delete c.rules.options;
      }
      if (data.options) {
        reserve(c, 'options');
        formulas.push(() => {
          (c.rules ??= {}).options = compile(draft, s, data.options, c);
        });
      }
      if (c.type !== 'List') {
        if (data.options || data.invalidChoice) throw Error('Options require a List cell.');
        delete c.list;
        delete c.invalidChoice;
        if (c.rules) delete c.rules.options;
      }
      if (data.value !== undefined || data.formula) reserve(c, 'value');
      if (data.value !== undefined) {
        if (data.formula) throw Error('Choose a formula or a literal value.');
        c.value = data.value;
        if (c.rules) delete c.rules.value;
      }
      if (data.formula) {
        c.value = '';
        formulas.push(() => {
          (c.rules ??= {}).value = compile(draft, s, data.formula, c);
        });
      }
      checkAgentValue(c.type!, c.value ?? '');
    }
    for (const k of ['color', 'ink'] as const) if (data[k]) c[k] = agentColor(data[k]);
    for (const k of [
      'bold',
      'italic',
      'border',
      'size',
      'align',
      'invalidChoice',
      'calculationOnly',
      'required',
      'enabled',
      'visible',
      'editable',
      'message',
    ] as const)
      if (data[k] !== undefined) Object.assign(c, { [k]: data[k] });
  }
  for (const a of changes) {
    const name = a.name;
    if (name && !name.trim()) throw Error('Name is required.');
    switch (a.op) {
      case 'create_category':
        draft.categories.push({
          name,
          id: uid(),
          fields: a.fields.map((f: Field) => ({ ...f, id: uid() })),
        });
        break;
      case 'create_variable':
        draft.variables.push({ name, id: uid(), value: a.value });
        break;
      case 'create_table': {
        const columns: TableColumn[] = a.columns.map((col: Field) => ({ ...col, id: uid() }));
        const rows = a.rows.map((values: Scalar[]) => {
          if (values.length !== columns.length)
            throw Error('Table row width must match its columns.');
          return {
            id: uid(),
            name: '',
            values: Object.fromEntries(columns.map((col, i) => [col.id, values[i]])),
          };
        });
        draft.tables.push({ id: uid(), name, columns, rows });
        break;
      }
      case 'create_schema':
      case 'update_cells': {
        const s = a.op === 'create_schema' ? schema(name) : agentFind(sheets(draft), a.schema);
        if (a.op === 'create_schema') {
          if (a.category) s.categoryId = agentFind(draft.categories, a.category).id;
          if (a.allow)
            formulas.push(() => {
              s.allow = compile(draft, undefined, a.allow);
            });
          draft.schemas.push(s);
        }
        for (const cell of a.cells || []) patch(s, cell);
        focus = s.id;
        break;
      }
      case 'set_expression': {
        const s = agentFind(sheets(draft), a.schema);
        const pos = agentPos(a.address);
        const c = findCell(s, pos.x, pos.y);
        if (!c?.id || c.x !== pos.x || c.y !== pos.y) throw Error('Choose an active cell.');
        reserve(c, a.attribute);
        formulas.push(() => {
          (c.rules ??= {})[a.attribute] = compile(draft, s, a.formula, c);
        });
        focus = s.id;
        break;
      }
      case 'create_page':
        if (named(draft.pages, name)) throw Error('Page name already in use.');
        draft.pages.push({ id: uid(), name, slots: [] });
        break;
      case 'add_slot': {
        const page = agentFind(draft.pages, a.page);
        const slot: Slot = { kind: a.kind, id: uid(), title: a.title, alignment: a.alignment };
        if (a.kind === 'Schema') slot.target = agentFind(draft.schemas, a.target).id;
        if (a.kind === 'Text' && !a.title) throw Error('Text requires a title.');
        if (a.kind === 'Collection') {
          slot.target = agentFind(draft.categories, a.target).id;
          slot.addLabel = a.addLabel;
          const category = byId(draft.categories, slot.target)!;
          for (const k of ['collapsible', 'startCollapsed', 'expandNew', 'accordion'] as const)
            slot[k] = a[k];
          slot.cardTitle = cardRule(draft, category, a.cardTitle);
          slot.cardSummary = cardRule(draft, category, a.cardSummary);
          slot.initial = a.initial?.map((key: string) => ({
            id: uid(),
            schemaId: agentFind(draft.schemas, key).id,
          }));
        }
        if (a.kind === 'Button') {
          const flow = agentFind(draft.workflows || [], a.target);
          if (flow.delivery.kind !== 'Download')
            throw Error('Only local download buttons are supported.');
          slot.target = flow.id;
        }
        if (a.kind === 'Chart') {
          slot.target = agentFind([...draft.categories, ...draft.schemas] as Item[], a.target).id;
          const fields = chartSource(draft, slot.target)!.fields;
          slot.by = agentFind(fields, a.by).id;
          slot.metric = agentFind(fields, a.metric).id;
          slot.chart = { type: a.chartType || 'horizontal', aggregate: 'sum', order: 'original' };
        }
        page.slots.push(slot);
        break;
      }
      case 'create_workflow': {
        const s = agentFind(draft.schemas, a.schema);
        const fields = a.fields.map((key: string) => {
          const c = agentFind(s.cells, key);
          if (!c.id) throw Error('Choose a named active cell.');
          return { cellId: c.id, key: c.name! };
        });
        (draft.workflows ??= []).push({
          id: uid(),
          name,
          format: 'JSON',
          delivery: { kind: 'Download' },
          sources: [{ schemaId: s.id, key: s.name, fields }],
        });
        break;
      }
      case 'update_branding': {
        const branding = (draft.branding ??= {});
        if (a.publisher) branding.publisher = a.publisher;
        if (a.license) branding.license = a.license;
        for (const k of ['background', 'header', 'button', 'accent', 'nav'] as const)
          if (a[k]) (branding.theme ??= {})[k] = agentColor(a[k]);
        break;
      }
      default:
        throw Error('Unknown authoring operation.');
    }
    const label = name || a.schema || a.page || a.publisher || 'theme';
    const detail = a.cells
      ? a.cells.length + (a.cells.length === 1 ? ' cell' : ' cells')
      : a.op === 'add_slot'
        ? [a.kind, a.target || a.title].join(' · ')
        : a.op === 'set_expression'
          ? a.address + ' · ' + a.attribute
          : '';
    summary.push([a.op.replaceAll('_', ' '), label, detail].filter(Boolean).join(' · '));
  }
  for (const run of formulas) run();
  sheets(draft).forEach(compact);
  checkStructure(draft);
  const issues = inspect(draft).errors;
  if (issues.length) throw Error(issues.slice(0, 8).join('\n'));
  const doc = fresh(draft);
  if (draft.pages.length) {
    validateDoc(draft, doc);
    const result = calculate(draft, doc.instances);
    const errors = [
      ...result.errors,
      ...Object.values(result.cells).flatMap((row) =>
        Object.values(row).flatMap((c) => (c.error ? [c.error] : [])),
      ),
    ];
    if (errors.length) throw Error(errors.slice(0, 8).join('\n'));
  }
  return { draft, summary, focus, count };
}
