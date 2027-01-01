function listPage() {
  if (section === 'Workflows') return workflowPage();
  const kind = section.slice(0, -1),
    isPage = section === 'Pages',
    cat = section === 'Categories',
    isVar = section === 'Variables';
  const add = isPage ? 'Page' : cat ? 'Category' : isVar ? 'Variable' : 'Schema';
  const info = isPage
    ? 'Arrange the screens and slots in your published application.'
    : cat
      ? 'Define shared fields for schemas that can appear together.'
      : isVar
        ? 'Reuse lists and constants across your project.'
        : 'Create your first reusable sheetlet.';
  const cards = isPage
    ? p.pages
        .map(
          (
            page,
            i,
          ) => `<div class="card"><header><span class="count">${i + 1}</span><h3>${esc(page.name)}</h3><div class="grow"></div>${actionIcon('up:' + page.id, 'up', 'Move page up')}${actionIcon('down:' + page.id, 'down', 'Move page down')}${actionIcon('background:' + page.id, 'fill', 'Page background')}${actionIcon('page:' + page.id, 'edit', 'Rename page')}${actionIcon('remove:' + page.id, 'trash', 'Remove page')}</header>
 ${page.slots.map((sl) => `<div class="slot">${icon(({ Button: 'workflows', Schema: 'schema', Chart: 'chart', Image: 'image', Collection: 'categories' } as any)[sl.kind] || 'pages')}<b>${esc(sl.kind)}</b><span>${sl.kind === 'Schema' && byId(p.schemas, sl.target) ? btn('schema:' + sl.target, byId(p.schemas, sl.target)!.name, '', 'schema-jump') : esc(sl.title || byId(p.workflows || [], sl.target)?.name || byId(p.schemas, sl.target)?.name || byId(p.categories, sl.target)?.name)}</span>${sl.kind === 'Chart' ? `<small class="slot-label">${chartTypes[sl.chart?.type || 'horizontal']}</small>` : ''}${sl.kind === 'Collection' ? `<small class="slot-label">+ ${esc(addText(p, sl))}</small>` : ''}<div class="grow"></div><span class="slot-placement" title="Slot alignment">${icon(alignmentIcon(sl.alignment ?? defaultAlignment(sl.kind)), 14)}${alignmentLabels[sl.alignment ?? defaultAlignment(sl.kind)]}</span>${actionIcon('up:' + sl.id, 'up', 'Move up')}${actionIcon('down:' + sl.id, 'down', 'Move down')}${actionIcon('slot:' + page.id + ':' + sl.id, 'edit', 'Edit slot')}${actionIcon('remove:' + sl.id, 'trash', 'Remove slot')}</div>`).join('')}
 ${btn('slot:' + page.id, 'Add slot', 'plus', 'add-link')}</div>`,
        )
        .join('')
    : cat
      ? p.categories
          .map(
            (g) =>
              `<div class="card"><header><h3>${esc(g.name)}</h3><div class="grow"></div>${actionIcon('category:' + g.id, 'edit', 'Edit category')}${actionIcon('remove:' + g.id, 'trash', 'Delete category')}</header>${g.fields.map((f) => `<div class="slot"><b>${esc(f.name)}</b>${esc(f.type)}</div>`).join('')}<p>Members: ${esc(
                p.schemas
                  .filter((s) => s.categoryId === g.id)
                  .map((s) => s.name)
                  .join(', ') || 'Assign schemas in schema settings',
              )}</p></div>`,
          )
          .join('')
      : isVar
        ? p.variables
            .map(
              (v) =>
                `<div class="card"><header><h3>${esc(v.name)}</h3><div class="grow"></div>${actionIcon('variable:' + v.id, 'edit', 'Edit variable')}${actionIcon('remove:' + v.id, 'trash', 'Delete variable')}</header><p>${esc(Array.isArray(v.value) ? v.value.join(' · ') : v.value)}</p></div>`,
            )
            .join('')
        : '';
  return `<main class="listpage"><div><header><h1>${esc(section)}</h1>${btn('new' + add, 'Add ' + add.toLowerCase(), 'plus', 'primary')}</header><p>${info}</p>${cards || '<div class="empty">Nothing here yet.</div>'}</div></main>`;
}
function namedForm(title: string, value: string, done: (v: string) => void, save = 'Save') {
  dialog(
    title,
    box('Name', input('name', value, 'required maxlength="60" autofocus')),
    save,
    (f) => {
      const name = String(f.get('name')).trim();
      if (!name) throw Error('Enter a name');
      done(name);
    },
  );
}
function schemaForm(create = false) {
  const s = create ? schema('') : active();
  dialog(
    create ? 'New schema' : 'Schema settings',
    box('Name', input('name', s.name, 'autofocus required')) +
      box(
        'Category',
        `<select name="category"><option value="">None</option>${options(p.categories, s.categoryId)}</select>`,
      ) +
      '<p class="hint" id="categoryHint"></p>' +
      box(
        'Allow adding when',
        input(
          'allow',
          source(p, undefined, s.allow),
          'placeholder="=HouseData.Type &lt;&gt; &quot;Apartment&quot;"',
        ),
      ) +
      '<p class="hint">Leave blank to always allow. This condition applies to collection buttons.</p>',
    create ? 'Create schema' : 'Save',
    (f) => {
      const name = String(f.get('name')).trim();
      unique([...p.schemas, ...p.categories, ...p.variables], name, s.id);
      const g = byId(p.categories, String(f.get('category'))),
        rule = String(f.get('allow')).trim();
      if (g && !create && missing(s, g).length)
        throw Error(
          'Add required fields first: ' +
            missing(s, g)
              .map((x) => x.name + ' (' + x.type + ')')
              .join(', '),
        );
      const allow = rule ? compile(p, undefined, rule) : undefined;
      mutate(() => {
        const target = create ? s : active();
        target.name = name;
        target.allow = allow;
        target.categoryId = g?.id;
        if (create) {
          g?.fields.forEach((field, i) => {
            s.cells.push(
              { x: 0, y: i, label: field.name },
              { x: 1, y: i, id: uid(), name: field.name, type: field.type, value: '' },
            );
          });
          p.schemas.push(s);
          sid = s.id;
          section = 'Schemas';
          selectAt(0, 0);
        }
      });
    },
  );
  const el = $<HTMLSelectElement>('#dialog select');
  const hint = () => {
    const g = byId(p.categories, el.value);
    $('#categoryHint').textContent = g
      ? (create ? 'Creates fields: ' : 'Required fields: ') +
        g.fields.map((f) => f.name + ' (' + f.type + ')').join(', ')
      : 'Optional. Categories let you group schemas into collections.';
  };
  el.onchange = hint;
  hint();
}
function variableForm(id?: string) {
  const old = byId(p.variables, id),
    v = old?.value;
  dialog(
    old ? 'Edit variable' : 'New variable',
    box('Name', input('name', old?.name, 'required autofocus')) +
      box(
        'Type',
        `<select name="type">${choice(['List', 'Number', 'Text'], Array.isArray(v) || !old ? 'List' : typeof v === 'number' ? 'Number' : 'Text')}</select>`,
      ) +
      box(
        'Value · one option per line for lists',
        `<textarea name="value" rows="6" required>${esc(Array.isArray(v) ? v.join('\n') : v)}</textarea>`,
      ),
    'Save',
    (f) => {
      const name = String(f.get('name')).trim(),
        raw = String(f.get('value')).trim(),
        t = f.get('type');
      unique([...p.schemas, ...p.categories, ...p.variables], name, id);
      if (t === 'Number' && !Number.isFinite(Number(raw))) throw Error('Enter a number');
      const value =
        t === 'List'
          ? [
              ...new Set(
                raw
                  .split(/[\n,]/)
                  .map((x) => x.trim())
                  .filter(Boolean),
              ),
            ]
          : t === 'Number'
            ? Number(raw)
            : raw;
      mutate(() => {
        if (id) Object.assign(byId(p.variables, id)!, { name, value });
        else p.variables.push({ name, value, id: uid() });
      });
    },
  );
}
function categoryForm(id?: string) {
  const old = byId(p.categories, id);
  dialog(
    old ? 'Edit category' : 'New category',
    box('Name', input('name', old?.name, 'required autofocus')) +
      '<p>Shared fields</p><div id="fields"></div>' +
      btn('field', 'Add field', 'plus', 'add-link') +
      '<p class="hint">Members must expose these named fields with matching types.</p>',
    'Save',
    (f) => {
      const name = String(f.get('name')).trim();
      unique([...p.schemas, ...p.categories, ...p.variables], name, id);
      const fields: Field[] = [];
      for (const row of $$('#fields .slot')) {
        const key = $<HTMLInputElement>('input', row).value.trim();
        unique(fields, key);
        fields.push({
          name: key,
          type: $<HTMLSelectElement>('select', row).value as Kind,
          id: row.dataset.key!,
        });
      }
      if (!fields.length) throw Error('Add at least one shared field');
      mutate(() => {
        const g = { name, fields, id: id || uid() };
        if (id) {
          const old = byId(p.categories, id)!;
          for (const s of p.schemas.filter((s) => s.categoryId === id)) {
            for (const c of s.cells)
              if (c.fieldId && byId(fields, c.fieldId)) c.name = byId(fields, c.fieldId)!.name;
            if (missing(s, g).length) throw Error('First update the fields in ' + s.name);
          }
          Object.assign(old, g);
        } else p.categories.push(g);
      });
    },
  );
  function row(field?: Field) {
    const div = document.createElement('div');
    div.className = 'slot';
    div.dataset.key = field?.id || uid();
    div.innerHTML =
      input('field', field?.name, 'placeholder="SqrFt" required') +
      `<select>${choice(kinds, field?.type || 'Number')}</select>` +
      actionIcon('del', 'x', 'Remove field');
    $('button', div).onclick = () => div.remove();
    $('#fields').append(div);
  }
  if (old) old.fields.forEach(row);
  else row();
  $('#dialog [data-act=field]').onclick = () => row();
}
const alignmentLabels: Record<SlotAlignment, string> = {
  full: 'Full width',
  left: 'Left',
  center: 'Center',
  right: 'Right',
};
const alignmentIcon = (a: SlotAlignment) => (a === 'right' ? 'alignRight' : a);
function alignmentControl(slot?: Slot) {
  const current = slot?.alignment ?? defaultAlignment(slot?.kind ?? 'Schema');
  return `<fieldset class="slot-alignment"><legend>Slot alignment</legend>
 ${slotAlignments
   .map(
     (
       a,
     ) => `<label><input type="radio" name="alignment" value="${a}" ${a === current ? 'checked' : ''}>
 <span>${icon(alignmentIcon(a), 16)}${alignmentLabels[a]}</span></label>`,
   )
   .join('')}
 </fieldset>`;
}
function slotForm(pageId: string, id?: string) {
  const page = byId(p.pages, pageId)!,
    old = byId(page.slots, id);
  let image = old?.image,
    initial = structuredClone(old?.initial || []);
  dialog(
    old ? 'Edit slot' : 'New slot',
    box(
      'Slot type',
      `<select name="kind">${choice(['Schema', 'Collection', 'Chart', 'Text', 'Image', 'Button'], old?.kind)}</select>`,
    ) +
      '<div id="slotfields"></div>' +
      alignmentControl(old),
    'Save slot',
    (f) => {
      const kind = String(f.get('kind')),
        target = String(f.get('target') || ''),
        title = String(f.get('title') || '');
      const slot: Slot = {
        kind,
        id: id || uid(),
        target,
        title,
        alignment: f.get('alignment') as SlotAlignment,
      };
      if (kind === 'Button') {
        if (!byId(p.workflows || [], target)) throw Error('Create a workflow in Workflows first.');
        slot.title = title.trim();
        if (f.has('addColorCustom')) slot.addColor = String(f.get('addColor'));
      }
      if (kind === 'Image') {
        if (!image) throw Error('Select an image');
        slot.image = image;
      }
      if (['Chart', 'Schema', 'Collection'].includes(kind) && !target)
        throw Error('Create a compatible schema or category first');
      if (kind === 'Collection') {
        slot.initial = initial;
        const g = byId(p.categories, target)!;
        slot.cardTitle = cardRule(p, g, String(f.get('cardTitle') || ''));
        slot.cardSummary = cardRule(p, g, String(f.get('cardSummary') || ''));
        slot.collapsible = f.has('collapsible');
        slot.startCollapsed = f.has('startCollapsed');
        slot.expandNew = f.has('expandNew');
        slot.accordion = f.has('accordion');
        slot.addLabel = String(f.get('addLabel') || '').trim() || undefined;
        if (f.has('addColorCustom')) slot.addColor = String(f.get('addColor'));
      }
      if (kind === 'Chart') {
        Object.assign(slot, readChart(f));
        if (!validChartSource(p, slot))
          throw Error('Choose a group and a numeric value, or count entries.');
      }
      mutate(() => {
        const a = byId(p.pages, pageId)!.slots;
        if (old) a[a.findIndex((x) => x.id === id)] = slot;
        else a.push(slot);
      });
    },
  );
  const select = $<HTMLSelectElement>('#dialog [name=kind]');
  function build() {
    const k = select.value;
    if (k === 'Chart') {
      chartEditor(old);
      return;
    }
    if (k === 'Button') {
      $('#slotfields').innerHTML = p.workflows?.length
        ? box('Workflow', `<select name="target">${options(p.workflows, old?.target)}</select>`) +
          box(
            'Button label',
            input('title', old?.title, 'maxlength="60" placeholder="Use workflow name"'),
          ) +
          overrideColor(
            'addColor',
            'Button color',
            old?.addColor,
            p.branding?.theme?.button || defaults.button,
          )
        : '<p class="hint">Create a workflow in Workflows first, then return to add a button.</p>';
      if (p.workflows?.length) wireOverride();
      return;
    }
    $('#slotfields').innerHTML =
      (k === 'Schema'
        ? box('Schema', `<select name="target">${options(p.schemas, old?.target)}</select>`)
        : box(
            k === 'Text' ? 'Text' : k === 'Image' ? 'Image description' : 'Title',
            input('title', old?.title),
          ) +
          (k === 'Image'
            ? box(
                'Image · up to 2 MiB',
                '<input type="file" accept="image/png,image/jpeg,image/gif,image/webp">',
              )
            : k === 'Text'
              ? ''
              : box(
                  'Category',
                  `<select name="target">${options(p.categories, old?.target)}</select>`,
                ))) + '<div id="extra"></div>';
    if (k === 'Schema')
      $('#slotfields').insertAdjacentHTML(
        'afterbegin',
        '<p class="hint">Displays one fixed form. Choose Collection for repeatable entries with an Add button.</p>',
      );
    if (k === 'Collection') {
      $('#slotfields').insertAdjacentHTML(
        'afterbegin',
        '<p class="hint">A collection lets users add and remove entries from the selected category.</p>',
      );
      $('#extra').insertAdjacentHTML(
        'beforebegin',
        box('Add button label', input('addLabel', old?.addLabel, 'maxlength="60"')) +
          overrideColor(
            'addColor',
            'Button color',
            old?.addColor,
            p.branding?.theme?.button || defaults.button,
          ),
      );
      const flag = (
        k: 'collapsible' | 'startCollapsed' | 'expandNew' | 'accordion',
        label: string,
      ) =>
        `<label><input type="checkbox" name="${k}" ${(old?.[k] ?? k === 'expandNew') ? 'checked' : ''}> ${label}</label>`;
      $('#extra').insertAdjacentHTML(
        'beforebegin',
        `<section class="card-settings"><b>Entry cards</b>
        ${flag('collapsible', 'Allow collapsing')}<div id="fold-settings">
        ${flag('startCollapsed', 'Initially collapsed')}${flag('expandNew', 'Expand new entries')}${flag('accordion', 'Only one expanded at a time')}</div>
        <div id="card-fields"></div></section>`,
      );
      const fold = $<HTMLInputElement>('[name=collapsible]');
      const showFold = () => {
        $('#fold-settings').hidden = !fold.checked;
      };
      fold.onchange = showFold;
      showFold();
      wireOverride();
    }
    if (k === 'Image')
      $('#dialog input[type=file]').onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        if (file.size > 2097152) {
          notify('Image too large');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          image = String(reader.result);
        };
        reader.readAsDataURL(file);
      };
    if (k !== 'Collection') return;
    const sel = $<HTMLSelectElement>('#slotfields select');
    function extra() {
      const g = byId(p.categories, sel.value);
      if (!g) return;
      $<HTMLInputElement>('[name=addLabel]').placeholder = addText(p, {
        kind: k,
        id: '',
        target: g.id,
      });
      const fields = $('#card-fields');
      if (fields.dataset.category !== g.id) {
        fields.dataset.category = g.id;
        const existing = old?.target === g.id ? old : undefined;
        fields.innerHTML =
          box(
            'Card title · ƒx',
            input(
              'cardTitle',
              cardSource(p, g, existing?.cardTitle),
              'placeholder="Default schema name"',
            ),
          ) +
          box(
            'Card summary · ƒx',
            input(
              'cardSummary',
              cardSource(p, g, existing?.cardSummary),
              'placeholder="Optional formula"',
            ),
          ) +
          `<p class="hint">Use = and a shared field name. ${esc(g.fields.map((f) => f.name).join(', '))}</p>`;
      }
      const members = p.schemas.filter((s) => s.categoryId === g.id);
      initial = initial.filter((i) => byId(members, i.schemaId));
      $('#extra').innerHTML =
        '<p>Starting entries</p>' +
        initial
          .map(
            (i, n) =>
              `<div class="slot">${esc(byId(members, i.schemaId)?.name)}${actionIcon('minus:' + n, 'x', 'Remove entry')}</div>`,
          )
          .join('') +
        (members.length
          ? `<div class="slot"><select>${options(members)}</select>${btn('initial', 'Add', 'plus', 'outline')}</div>`
          : 'Assign schemas to this category in schema settings.');
      $$('#extra button').forEach(
        (b) =>
          (b.onclick = () => {
            if (b.dataset.act === 'initial')
              initial.push({ id: uid(), schemaId: $<HTMLSelectElement>('#extra select').value });
            else initial.splice(Number(b.dataset.act!.split(':')[1]), 1);
            extra();
          }),
      );
    }
    sel.onchange = extra;
    extra();
  }
  let alignmentChosen = !!old;
  $('.slot-alignment').onchange = () => {
    alignmentChosen = true;
  };
  select.onchange = () => {
    if (!alignmentChosen)
      $<HTMLInputElement>(`[name=alignment][value="${defaultAlignment(select.value)}"]`).checked =
        true;
    build();
  };
  build();
}
function fxForm(k: string) {
  const c = current(),
    s = active();
  dialog(
    k === 'valid' ? 'Data validation' : 'Formula · ' + k,
    box(
      'Expression',
      `<textarea name="expr" rows="3" autofocus placeholder="${k === 'options' ? '=FILTER(Rates.Material,Rates.Group=A1)' : '=IF(B4 &gt; 0, TRUE, FALSE)'}" >${esc(source(p, s, c.rules?.[k]))}</textarea>`,
    ) +
      (k === 'valid' ? box('Error message', input('message', c.message)) : '') +
      `<p class="hint">${k === 'options' ? 'Return a list, range or column. Try =IF(A1="x",ListA,ListB) or =UNIQUE(Rooms.RoomName). Blank choices and duplicates are skipped.' : k === 'color' ? 'Return a hex color, e.g. =IF(Value &gt; 100, "#e1f3e9", "#ffffff")' : k === 'value' ? 'Use a field name, address or SUM(Category.Field).' : 'Return TRUE or FALSE. Use Value for this cell’s value.'} Clear to remove.</p>`,
    'Apply',
    (f) => {
      const expr = String(f.get('expr')).trim(),
        rule = expr ? compile(p, s, expr, c) : undefined;
      mutate(() => {
        const cell = current();
        cell.rules ??= {};
        if (!rule) delete cell.rules[k];
        else cell.rules[k] = rule;
        if (k === 'valid') cell.message = String(f.get('message'));
      });
    },
  );
}
