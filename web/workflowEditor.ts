function checkWorkflows(p: Project, register: (o: Item) => void) {
  if (p.workflows === undefined) return;
  const bad = () => {
    throw Error('Invalid workflow. Check names, fields, format and destination.');
  };
  if (!Array.isArray(p.workflows) || p.workflows.length > 256) bad();
  const keys = new Set<string>();
  const checkKey = (seen: Set<string>, key: string) => {
    if (
      typeof key !== 'string' ||
      !/^[a-z_][a-z0-9_]{0,47}$/i.test(key) ||
      /^(constructor|__proto__|prototype)$/i.test(key) ||
      seen.has(key.toLowerCase())
    )
      throw Error(
        'Output names must be unique within their group. Use letters, digits and underscores, beginning with a letter or underscore.',
      );
    seen.add(key.toLowerCase());
  };
  for (const w of p.workflows) {
    register(w);
    if (
      typeof w.name !== 'string' ||
      !w.name.trim() ||
      w.name.length > 60 ||
      /[\r\n]/.test(w.name) ||
      keys.has(w.name.toLowerCase())
    )
      throw Error('Choose a unique workflow name.');
    keys.add(w.name.toLowerCase());
    if (
      !['Text', 'JSON'].includes(w.format) ||
      !Array.isArray(w.sources) ||
      !w.sources.length ||
      w.sources.length > 256
    )
      bad();
    const delivery = w.delivery;
    if (delivery.kind === 'Webhook') {
      if (w.format !== 'JSON') bad();
      endpoint(delivery.url);
    } else if (delivery.kind === 'Email') emailAddress(delivery.recipient);
    else if (delivery.kind !== 'Download') bad();
    const seen = new Set<string>(),
      groups = new Set<string>();
    for (const group of w.sources) {
      if (
        !uuid(group.schemaId) ||
        seen.has(group.schemaId) ||
        !Array.isArray(group.fields) ||
        !group.fields.length ||
        group.fields.length > 8000
      )
        bad();
      seen.add(group.schemaId);
      checkKey(groups, group.key);
      const fields = new Set<string>();
      for (const f of group.fields) {
        if (!uuid(f.cellId) || seen.has(f.cellId)) bad();
        seen.add(f.cellId);
        checkKey(fields, f.key);
      }
    }
  }
}
function workflowIssue(p: Project, w: Workflow) {
  for (const group of w.sources) {
    const s = byId(p.schemas, group.schemaId);
    if (!s || group.fields.some((f) => !byId(s.cells, f.cellId)))
      return 'A source was removed. Edit the workflow to choose its fields again.';
    if (
      !p.pages.some((page) =>
        page.slots.some(
          (sl) =>
            (sl.kind === 'Schema' && sl.target === s.id) ||
            (sl.kind === 'Collection' && s.categoryId && sl.target === s.categoryId),
        ),
      )
    )
      return 'Place ' + s.name + ' on a page or in a collection.';
  }
}
function buttonsFor(p: Project, w: Workflow) {
  return p.pages.flatMap((page) =>
    page.slots.filter((s) => s.kind === 'Button' && s.target === w.id).map((slot) => ({ page, slot })),
  );
}
function reviewPublish(p: Project, doc?: Doc) {
  const connected = publishedWorkflows(p).filter((w) => w.delivery.kind !== 'Download');
  const finish = () => {
    publish(p, doc);
    notify('HTML download requested');
  };
  const settings = p.publishing;
  const remote = settings && settings.mode !== 'local';
  if (!connected.length && !remote) return finish();
  const storage = remote
    ? `<section class="publish-target"><b>${settings.mode === 'rest' ? 'Website API' : 'Parent application'}</b>
      <pre>${esc(settings.path || settings.origin)}</pre>
      <p>This destination can read and replace the entire saved document. ${settings.autosave ? 'Changes save automatically.' : 'Saving is manual.'} Only publish to a site you trust.</p></section>`
    : '';
  dialog(
    'Review destinations',
    `${storage}${doc ? '<p class="warning">This copy includes the full document and live destinations, even when saved from Preview.</p>' : ''}${connected.length ? '<p>This app can share selected answers after confirmation. Addresses are public in the HTML. Never include secrets.</p>' : ''}${connected
      .map((w) => {
        const d = w.delivery;
        return `<section class="publish-target"><b>${esc(w.name)} · ${esc(d.kind)}</b><pre>${esc(d.kind === 'Webhook' ? endpoint(d.url) : d.kind === 'Email' ? d.recipient : '')}</pre>${w.sources.map((g) => '<p>' + esc(g.key) + ' · ' + esc(g.fields.map((f) => f.key).join(', ')) + '</p>').join('')}</section>`;
      })
      .join('')}`,
    'Publish HTML',
    finish,
  );
}
function placeButton(id: string) {
  const w = byId(p.workflows || [], id)!;
  if (!p.pages.length) throw Error('Create a page in Pages first.');
  dialog(
    'Add workflow button',
    box('Page', `<select name="page">${options(p.pages)}</select>`) +
      box('Button label', input('title', w.name, 'maxlength="60" required')) +
      '<p class="hint">Edit the slot in Pages to change alignment, color or placement.</p>',
    'Add button',
    (f) => {
      mutate(() =>
        byId(p.pages, String(f.get('page')))!.slots.push({
          id: uid(),
          kind: 'Button',
          title: String(f.get('title')).trim(),
          target: id,
          alignment: 'left',
        }),
      );
    },
  );
}
function removeWorkflow(id: string) {
  const w = byId(p.workflows || [], id)!;
  const used = buttonsFor(p, w).length;
  if (confirm('Delete ' + w.name + (used ? ' and its ' + used + ' button(s)' : '') + '?'))
    mutate(() => {
      for (const { page, slot } of buttonsFor(p, w)) page.slots = page.slots.filter((s) => s !== slot);
      p.workflows = p.workflows!.filter((flow) => flow !== w);
    });
}
const destinationNames = { Download: 'Download file', Email: 'Email draft', Webhook: 'Send webhook' };
const deliveryIcon = (kind: Delivery['kind']) =>
  kind === 'Download' ? 'save' : kind === 'Webhook' ? 'upload' : 'email';
function workflowPage() {
  const node = (glyph: string, name: string, detail: string) =>
    `<div class="flow-node">${icon(glyph, 20)}<div><b>${esc(name)}</b><small>${esc(detail)}</small></div></div>`;
  const chain = (nodes: string[]) => '<div class="flow-chain">' + nodes.join(icon('right')) + '</div>';
  return `<main class="listpage"><div><header><h1>Workflows</h1>${btn('workflow', 'New workflow', 'plus', 'primary')}</header>
 <p>Connect a page button to a set of answers. People review the data before sharing it.</p>
 ${
   p.workflows
     ?.map((w) => {
       const d = w.delivery,
         issue = workflowIssue(p, w),
         buttons = buttonsFor(p, w);
       const count = w.sources.reduce((n, g) => n + g.fields.length, 0);
       return `<section class="card flow-card"><header><h2>${esc(w.name)}</h2><div class="grow"></div>${btn('workflow:' + w.id, 'Edit', 'edit', 'quiet')}${actionIcon('removeFlow:' + w.id, 'trash', 'Delete workflow')}</header>
    ${chain([node('schema', count + ' field' + (count === 1 ? '' : 's'), w.sources.map((g) => g.key).join(', ')), node('pages', w.format, 'Review response'), node(deliveryIcon(d.kind), destinationNames[d.kind], d.kind === 'Webhook' ? new URL(d.url).host : d.kind === 'Email' ? d.recipient : 'On this device')])}
    ${issue ? `<p class="warning">${esc(issue)}</p>` : ''}
    <footer>${buttons.map(({ page, slot }) => btn('slot:' + page.id + ':' + slot.id, page.name + ' · ' + (slot.title || w.name), 'pages', 'quiet')).join('') || '<span>No button placed yet</span>'}<div class="grow"></div>${btn('placeButton:' + w.id, 'Add button', 'plus', 'outline')}</footer></section>`;
     })
     .join('') ||
   `<section class="card flow-card"><h2>Start with a response</h2>
 ${chain([node('schema', 'Select fields', 'Choose answers'), node('pages', 'Format', 'JSON or text'), node('save', 'Deliver', 'File, email or webhook')])}
 <p>Create a workflow here, then add its button to a page. A single workflow can power several buttons.</p>
 ${btn('home', 'Browse templates', 'open', 'outline')}</section>`
 }
 </div></main>`;
}

function workflowForm(id?: string) {
  const old = byId(p.workflows || [], id);
  const delivery = old?.delivery;
  const schemas = p.schemas.filter((s) => s.cells.some((c) => c.id));
  if (!schemas.length && !old) throw Error('Activate at least one schema cell first.');
  const groups = schemas
    .map((s, i) => {
      const g = old?.sources.find((group) => group.schemaId === s.id);
      const cells = s.cells.filter((c) => c.id).sort((a, b) => a.y - b.y || a.x - b.x);
      return `<details ${g || (!old && !i) ? 'open' : ''}><summary>${esc(s.name)} <small></small></summary>
   <div class="map-row"><span>Group name</span>${input('g' + s.id, g?.key || s.name, 'maxlength="48" aria-label="Group name"')}</div>
   ${cells
     .map((c) => {
       const f = g?.fields.find((field) => field.cellId === c.id);
       return `<div class="map-row"><label><input type="checkbox" name="include" value="${c.id}" ${f ? 'checked' : ''}><span>${esc(c.name || addr(c))} <small>${esc(c.type)}</small></span></label>
    ${input('k' + c.id, f?.key || c.name || addr(c), 'maxlength="48" aria-label="Output name for ' + esc(c.name || addr(c)) + '"')}</div>`;
     })
     .join('')}</details>`;
    })
    .join('');
  const missing = old?.sources.some((g) =>
    g.fields.some((f) => !byId(byId(p.schemas, g.schemaId)?.cells || [], f.cellId)),
  );
  const nextId = id || uid();
  dialog(
    old ? 'Edit workflow' : 'New workflow',
    `<div class="flow-editor">
 <div>${box('Workflow name', input('name', old?.name || '', 'required maxlength="60" autofocus placeholder="Survey response"'))}
 <h3><span class="count">1</span> Select fields</h3>
 <p class="hint">Include every matching entry across pages. Only visible, enabled fields are shared. Edit output names on the right.</p>
 ${missing ? '<p class="warning">Some fields no longer exist. Saving will remove their links.</p>' : ''}
 <div class="mapping">${groups}</div>
 <div class="flow-options"><div><h3><span class="count">2</span> Format</h3>
 <select name="format" aria-label="Response format">${choice(['JSON', 'Text'], old?.format)}</select>
 </div><div><h3><span class="count">3</span> Destination</h3>
 <select name="delivery" aria-label="Destination">${options(
   Object.entries(destinationNames).map(([id, name]) => ({ id, name })),
   delivery?.kind,
 )}</select>
 </div></div><div id="hookSettings">${box('Public endpoint', input('url', delivery?.kind === 'Webhook' ? delivery.url : '', 'placeholder="https://example.org/responses" maxlength="2048"'))}
 <p class="hint">POST · JSON only. Never enter secrets. The receiver must support browser requests and CORS. Preview never sends data.</p></div>
 <div id="mailSettings">${box('Recipient', input('recipient', delivery?.kind === 'Email' ? delivery.recipient : '', 'placeholder="team@example.org" maxlength="254"'))}
 <p class="hint">Opens an email draft using the workflow name as the subject. The recipient is public in the HTML.</p></div>
 </div>
 <aside><h3>${icon('eye')} Sample response</h3><p class="hint">Based on starting values and entries. Required fields can be blank here.</p><pre></pre>
 <p class="hint" id="flowNote"></p></aside>
 </div>`,
    'Save workflow',
    (f) => {
      const w = read(f);
      if (!w.name) throw Error('Enter a name.');
      if (!w.sources.length) throw Error('Select at least one field.');
      mutate(() => {
        const list = (p.workflows ??= []);
        const index = list.findIndex((flow) => flow.id === w.id);
        if (index < 0) list.push(w);
        else list[index] = w;
      });
    },
  );
  const editor = $('.flow-editor');
  const form = $<HTMLFormElement>('#dialog form');
  const kind = $<HTMLSelectElement>('[name=delivery]', editor);
  const format = $<HTMLSelectElement>('[name=format]', editor);
  const doc = fresh(p);
  let results: Results | undefined;
  try {
    results = calculate(p, doc.instances);
  } catch {
    /* Allow repairing a broken project. */
  }
  function read(f: FormData, sample = false): Workflow {
    const selected = new Set(f.getAll('include'));
    const value = (k: string) => String(f.get(k) || '').trim();
    return {
      id: nextId,
      name: value('name'),
      format: kind.value === 'Webhook' ? 'JSON' : (format.value as Workflow['format']),
      sources: schemas
        .map((s) => ({
          schemaId: s.id,
          key: value('g' + s.id),
          fields: s.cells
            .filter((c) => c.id && selected.has(c.id))
            .map((c) => ({ cellId: c.id!, key: value('k' + c.id) })),
        }))
        .filter((g) => g.fields.length),
      delivery: sample
        ? { kind: 'Download' }
        : kind.value === 'Webhook'
          ? { kind: 'Webhook', url: endpoint(value('url')) }
          : kind.value === 'Email'
            ? { kind: 'Email', recipient: emailAddress(value('recipient')) }
            : { kind: 'Download' },
    };
  }
  function updateSample() {
    const hook = kind.value === 'Webhook',
      email = kind.value === 'Email';
    $('#hookSettings').hidden = !hook;
    $('#mailSettings').hidden = !email;
    if (hook) format.value = 'JSON';
    format.disabled = hook;
    for (const group of $$('details', editor)) {
      const count = $$('input:checked', group).length;
      $('summary small', group).textContent = count ? count + ' selected' : '';
    }
    $('#flowNote').textContent = hook
      ? 'The user reviews the endpoint and answers before sending.'
      : email
        ? 'The user reviews the recipient and answers before opening a draft.'
        : 'The user reviews and downloads the response on their device.';
    const output = $('pre', editor);
    try {
      const w = read(new FormData(form), true);
      if (!w.sources.length) {
        output.textContent = 'Select fields to see a sample.';
        return;
      }
      checkWorkflows({ ...p, workflows: [{ ...w, name: w.name || 'Example' }] }, () => {});
      if (!results) throw Error('Resolve project issues to preview data.');
      output.textContent = formatResponse(responseData(p, doc, results, w, true), w.format);
      $('#flowNote').textContent = workflowIssue(p, w) || $('#flowNote').textContent;
    } catch (e: any) {
      output.textContent = e.message;
    }
  }
  kind.onchange = () => {
    if (kind.value !== 'Download')
      $(kind.value === 'Webhook' ? '#hookSettings' : '#mailSettings').scrollIntoView({
        block: 'nearest',
      });
  };
  editor.oninput = updateSample;
  updateSample();
}
