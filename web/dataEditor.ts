let tableId: string | undefined;
function currentTable() {
  return byId(p.tables, tableId) || p.tables[0];
}
function listSources(): Item[] {
  return [
    ...p.variables.filter((v) => Array.isArray(v.value)),
    ...p.tables.flatMap((t) => t.columns.map((c) => ({ id: c.id, name: t.name + '.' + c.name }))),
  ];
}
function tableValue(type: Kind, raw: string): Scalar {
  if (raw === '' || type === 'Text') return raw;
  if (type === 'Boolean') {
    if (!/^(true|false)$/i.test(raw)) throw Error('Enter TRUE or FALSE.');
    return same(raw, 'true');
  }
  if (type === 'Date') {
    if (!/^\d{4}-\d\d-\d\d$/.test(raw) || isNaN(Date.parse(raw))) throw Error('Use YYYY-MM-DD dates.');
    return raw;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) throw Error('Enter a number or change the column type.');
  return value;
}
function addTable() {
  dialog(
    'New table',
    box('Table name', input('name', '', 'autofocus required placeholder="FlooringCosts"')) +
      box(
        'Paste data with headers (optional)',
        '<textarea rows="5" name="data" placeholder="Material&#9;Grade&#9;Price&#10;Carpet&#9;Basic&#9;2.50"></textarea>',
      ) +
      '<p class="hint">Copy rows from a spreadsheet. The first row becomes column names. Use letters, numbers and underscores.</p>',
    'Create table',
    (f) => {
      const input = String(f.get('data') || '').trim();
      const [head, ...data] = input
        ? parseTSV(input)
        : [
            ['Item', 'Price'],
            ['', ''],
          ];
      const t: DataTable = { id: uid(), name: String(f.get('name')).trim(), columns: [], rows: [] };
      if (head.length > 128 || data.length > 5000 || data.some((row) => row.length > head.length))
        throw Error('Check your header row and table size.');
      t.columns = head.map((name, i) => {
        const values = data.map((r) => r[i]).filter(Boolean);
        const numeric =
          values.length && values.every((v) => Number.isFinite(Number(v)) && !/^0\d/.test(v));
        return {
          id: uid(),
          name: name.trim().replace(/\s+/g, '_'),
          type: numeric || (!input && i === 1) ? 'Number' : 'Text',
        };
      });
      t.rows = data.map((values) => ({
        id: uid(),
        name: '',
        values: Object.fromEntries(t.columns.map((c, i) => [c.id, tableValue(c.type, values[i] || '')])),
      }));
      if (!t.rows.length) t.rows.push({ id: uid(), name: '', values: {} });
      mutate(() => {
        p.tables.push(t);
        tableId = t.id;
      });
    },
  );
}
function editColumn(t: DataTable, id?: string) {
  const col = byId(t.columns, id);
  const expr = source(p, tableSheet(t), col?.rules?.value);
  const example = t.columns.find((c) => c.id !== id)?.name || 'Price';
  dialog(
    col ? 'Edit column' : 'Add column',
    box('Column name', input('name', col?.name, 'required autofocus')) +
      box(
        'Data type',
        `<select name="type">${choice(
          kinds.filter((k) => k !== 'List'),
          col?.type || 'Text',
        )}</select>`,
      ) +
      box(
        'Formula for every row (optional)',
        input('formula', expr, `placeholder="=This.${esc(example)} * 1.1"`),
      ) +
      '<p class="hint">This refers to the current row. A formula overrides stored values until cleared.</p>' +
      `<label><input type="checkbox" name="key" ${t.key && t.key === id ? 'checked' : ''}> Require unique, nonempty keys</label>` +
      (col
        ? '<div class="column-actions"><button type="button" data-dir="-1">Move left</button><button type="button" data-dir="1">Move right</button><button type="button" data-dir="0">Delete column</button></div>'
        : ''),
    col ? 'Save column' : 'Add column',
    (f) =>
      mutate(() => {
        const table = byId(p.tables, t.id)!;
        const field: TableColumn = byId(table.columns, id) || { id: uid(), name: '', type: 'Text' };
        if (!col) table.columns.push(field);
        field.name = String(f.get('name')).trim();
        field.type = String(f.get('type')) as Kind;
        if (f.has('key')) table.key = field.id;
        else if (table.key === field.id) delete table.key;
        for (const row of table.rows)
          row.values[field.id] = tableValue(field.type, String(row.values[field.id] ?? ''));
        const raw = String(f.get('formula')).trim();
        const sheet = tableSheet(table);
        if (raw && raw !== expr)
          field.rules = { value: draftFormula(p, sheet, raw, byId(sheet.cells, field.id)) };
        if (!raw) delete field.rules;
      }),
  );
  for (const b of $$<HTMLButtonElement>('#dialog [data-dir]')) {
    const delta = Number(b.dataset.dir);
    const index = t.columns.findIndex((c) => c.id === id);
    b.disabled = delta === 0 ? t.columns.length === 1 : !t.columns[index + delta];
    b.onclick = () => {
      if (!delta && !confirm('Delete this column and its values? Linked formulas will show #REF!.'))
        return;
      $<HTMLDialogElement>('#dialog').close();
      mutate(() => {
        const table = byId(p.tables, t.id)!;
        const [column] = table.columns.splice(index, 1);
        if (delta) table.columns.splice(index + delta, 0, column);
        else {
          for (const row of table.rows) delete row.values[column.id];
          if (table.key === column.id) delete table.key;
        }
      });
    };
  }
}
function tablePage() {
  const t = currentTable();
  const tabs = p.tables
    .map((item) => btn('data:select:' + item.id, item.name, 'grid', item === t ? 'on' : ''))
    .join('');
  const top = `<header><h1>Tables</h1><div class="grow"></div>${btn('data:new', 'New table', 'plus', 'primary')}</header>`;
  if (!t)
    return `<main class="data-page">${top}<div class="empty"><h2>Build a lookup table</h2><p>Paste a price list, rate matrix or other shared data with column headers.</p>${btn('data:new', 'Create table', 'plus', 'outline')}</div></main>`;
  const sheet = tableSheet(t);
  function rowView(row: TableRow, i: number) {
    const cells = t.columns
      .map((col, j) => {
        const calc = diag.r.cells[row.id]?.[col.id];
        const error = calc?.error;
        const label = esc(col.name + ' ' + (i + 1));
        if (col.rules)
          return `<td class="computed" title="${esc(error || source(p, sheet, col.rules.value))}">${esc(error ? errorLabel(error) : display(col, calc?.value))}</td>`;
        return `<td><input data-entry="${i},${j}" aria-label="${label}" value="${esc(row.values[col.id])}"></td>`;
      })
      .join('');
    return `<tr><th>${i + 1}</th><td><input data-entry="${i},-1" aria-label="Row name ${i + 1}" placeholder="Optional" value="${esc(row.name)}"></td>${cells}<td>${actionIcon('data:deleteRow:' + row.id, 'trash', 'Delete row ' + (i + 1))}</td></tr>`;
  }
  const head = t.columns
    .map(
      (col) =>
        `<th><button data-act="data:column:${col.id}"><span>${esc(col.name)}<small>${col.type}${t.key === col.id ? ' · Key' : ''}${col.rules ? ' · ƒx' : ''}</small></span>${icon('edit', 14)}</button></th>`,
    )
    .join('');
  const from = t.columns[0],
    to = t.columns.at(-1)!;
  const sample = t.rows[0]?.values[from.id];
  const term =
    typeof sample === 'number'
      ? String(sample)
      : '"' + String(sample || 'item').replaceAll('"', '""') + '"';
  return `<main class="data-page">${top}<nav>${tabs}</nav>
    <header><h2>${esc(t.name)}</h2>${actionIcon('data:rename', 'edit', 'Rename table')}${actionIcon('data:remove', 'trash', 'Delete table')}
    <div class="grow"></div>${actionIcon('undo', 'undo', 'Undo')}${actionIcon('redo', 'redo', 'Redo')}
    ${btn('data:addRow', 'Add row', 'plus', 'outline')}${btn('data:column', 'Add column', 'plus', 'outline')}</header>
    <div class="data-scroll"><table><thead><tr><th></th><th>Row name</th>${head}<th></th></tr></thead><tbody>${t.rows.map(rowView).join('')}</tbody></table></div>
    <footer><button data-act="issues" class="${diag.errors.length ? 'warn' : ''}">${icon(diag.errors.length ? 'info' : 'ok', 16)}${diag.errors.length ? diag.errors.length + ' issues' : 'No issues'}</button>${t.rows.length} rows · ${t.columns.length} columns</footer>
    <div class="table-example"><b>Look up a value</b><code>${esc(`=LOOKUP(${t.name}.${to.name}, ${t.name}.${from.name}, ${term})`)}</code><p class="hint">Select a column heading to edit its type, key or formula. Name a row to reference it directly.</p></div></main>`;
}
function tableAction(action: string, id: string) {
  const t = currentTable();
  switch (action) {
    case 'new':
      addTable();
      break;
    case 'select':
      tableId = id;
      render(true);
      break;
    case 'rename':
      namedForm('Rename table', t.name, (name) => mutate(() => (currentTable().name = name)));
      break;
    case 'remove':
      if (confirm('Delete ' + t.name + ' and all its rows?'))
        mutate(() => (p.tables = p.tables.filter((item) => item !== t)));
      break;
    case 'column':
      editColumn(t, id);
      break;
    case 'addRow':
      mutate(() => t.rows.push({ id: uid(), name: '', values: {} }));
      $<HTMLInputElement>(`[data-entry="${t.rows.length - 1},0"]`)?.focus();
      break;
    case 'deleteRow':
      if (confirm('Delete this row?')) mutate(() => (t.rows = t.rows.filter((r) => r.id !== id)));
      break;
  }
}
function updateEntries(el: HTMLInputElement, rows: string[][]) {
  const t = currentTable(),
    [y, x] = el.dataset.entry!.split(',').map(Number);
  if (y + rows.length > 5000 || rows.some((row) => row.length + x > t.columns.length))
    throw Error('Add columns first or paste a smaller selection.');
  mutate(() => {
    rows.forEach((items, j) => {
      const row = (t.rows[y + j] ??= { id: uid(), name: '', values: {} });
      items.forEach((value, i) => {
        if (x + i < 0) {
          row.name = value.trim();
          return;
        }
        const col = t.columns[x + i];
        if (col.rules) throw Error('Paste into input columns only.');
        row.values[col.id] = tableValue(col.type, value);
      });
    });
  });
}
function rangeDialog(id?: string) {
  const old = byId(p.global.ranges || [], id);
  const area = old || range();
  dialog(
    old ? 'Edit named range' : 'Name range',
    box('Name', input('name', old?.name, 'autofocus required')) +
      box('Global cells', input('area', areaName(area), 'required')) +
      (old ? '<button type="button" id="remove-range">Delete range</button>' : ''),
    'Save range',
    (f) => {
      const [a, b, ...rest] = String(f.get('area')).trim().split(':').map(parseAddress);
      if (!a || !b || rest.length) throw Error('Use a range like A1:B10.');
      const named = { ...rectangle(a, b), id: old?.id || uid(), name: String(f.get('name')).trim() };
      mutate(() => {
        const ranges = (p.global.ranges ??= []);
        if (old) Object.assign(byId(ranges, old.id)!, named);
        else ranges.push(named);
      });
    },
  );
  if (old)
    $('#remove-range').onclick = () => {
      $<HTMLDialogElement>('#dialog').close();
      mutate(() => (p.global.ranges = p.global.ranges!.filter((r) => r.id !== id)));
    };
}
function rangesPanel() {
  return `<section class="ranges"><div class="eyebrow">Named ranges</div>${(p.global.ranges || []).map((r) => btn('range:' + r.id, r.name + ' · ' + areaName(r), 'edit', 'quiet')).join('')}${btn('range', 'Name selection', 'plus', 'outline')}</section>`;
}
