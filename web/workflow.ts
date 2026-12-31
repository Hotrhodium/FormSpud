// A workflow binds by UUID. Output names are separate so renaming a cell
// or moving it on the sheet doesn't silently change a receiver's contract.
type SourceGroup = {
  schemaId: string;
  key: string;
  fields: { cellId: string; key: string }[];
};
type Delivery =
  | { kind: 'Download' }
  | { kind: 'Webhook'; url: string }
  | { kind: 'Email'; recipient: string };
type Workflow = Item & {
  sources: SourceGroup[];
  format: 'JSON' | 'Text';
  delivery: Delivery;
};
type ResponseData = Record<string, Record<string, Scalar>[]>;

function endpoint(raw: string) {
  // These canonical URLs also become CSP source expressions in the player.
  const bad =
    'Use an HTTPS address with a plain path, without credentials, query or fragment. HTTP is allowed on localhost or 127.0.0.1 for testing.';
  if (
    typeof raw !== 'string' ||
    raw.length > 2048 ||
    !/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[a-z0-9._~/-]*)?$/i.test(raw)
  )
    throw Error(bad);
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw Error(bad);
  }
  if (
    u.protocol !== 'https:' &&
    !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))
  )
    throw Error(bad);
  if (!/^[a-z0-9.-]+$/.test(u.hostname) || u.hostname.includes('..') || !/^[a-z0-9]/.test(u.hostname))
    throw Error(bad);
  return u.href;
}
function publishedWorkflows(p: Project) {
  const used = new Set(
    p.pages.flatMap((page) => page.slots.filter((s) => s.kind === 'Button').map((s) => s.target)),
  );
  return (p.workflows || []).filter((w) => used.has(w.id));
}
function invalidCell(p: Project, m: Cell & { valid?: boolean; error?: string }, results: Results) {
  const value = m.value ?? '';
  return (
    m.error ||
    m.valid === false ||
    (m.required && value === '') ||
    (m.type === 'List' && value !== '' && !listValues(p, m, results).includes(String(value)))
  );
}
function responseData(p: Project, d: Doc, r: Results, w: Workflow, sample = false) {
  const data: ResponseData = Object.create(null);
  let count = 0;
  for (const group of w.sources) {
    const schema = byId(p.schemas, group.schemaId);
    if (!schema) throw Error('A selected schema is missing.');
    const fields = group.fields.map((f) => {
      const cell = byId(schema.cells, f.cellId);
      if (!cell) throw Error('A selected cell is missing.');
      return { key: f.key, cell };
    });
    const rows: Record<string, Scalar>[] = [];
    for (const instance of d.instances) {
      if (instance.schemaId !== schema.id) continue;
      const row: Record<string, Scalar> = Object.create(null);
      for (const { key, cell } of fields) {
        const result = r.cells[instance.id]?.[cell.id!];
        if (!result) throw Error('Could not calculate the selected fields.');
        const m = { ...cell, ...result };
        if (m.visible === false || m.enabled === false) continue;
        if (!sample && invalidCell(p, m, r)) {
          const page = p.pages.find((a) => byId(a.slots, instance.slotId));
          throw Error(
            `Check ${cell.name || addr(cell)} in ${schema.name} on ${page?.name}. ${m.error || m.message || 'Enter a valid value before continuing.'}`,
          );
        }
        row[key] = m.value ?? '';
        count++;
      }
      if (Object.keys(row).length) rows.push(row);
    }
    data[group.key] = rows;
  }
  if (!sample && !count)
    throw Error('There are no visible, enabled fields to include. Add an entry or check your answers.');
  return data;
}
function formatResponse(data: ResponseData, format: Workflow['format']) {
  if (format === 'JSON') return JSON.stringify(data, null, 2);
  return Object.entries(data)
    .flatMap(([name, rows]) =>
      rows.map((row, i) =>
        [
          name + (rows.length > 1 ? ' ' + (i + 1) : ''),
          ...Object.entries(row).map(([k, v]) => k + ': ' + v),
        ].join('\n'),
      ),
    )
    .join('\n\n');
}
function emailAddress(address: string) {
  if (
    typeof address !== 'string' ||
    address.length > 254 ||
    !/^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(address)
  )
    throw Error('Use one email address without a display name.');
  return address;
}
function emailDraft(w: Workflow, recipient: string, body: string) {
  return (
    'mailto:' +
    emailAddress(recipient) +
    '?subject=' +
    encodeURIComponent(w.name) +
    '&body=' +
    encodeURIComponent(body)
  );
}
async function postResponse(url: string, body: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint(url), {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
  } finally {
    clearTimeout(timeout);
  }
}
function runWorkflow(p: Project, d: Doc, w: Workflow, preview: boolean) {
  const data = responseData(p, d, calculate(p, d.instances), w);
  const body = formatResponse(data, w.format);
  const json = w.format === 'JSON';
  const save = () =>
    download(
      w.name + (json ? '.json' : '.txt'),
      body,
      json ? 'application/json' : 'text/plain;charset=utf-8',
    );
  const delivery = w.delivery;
  const hook = delivery.kind === 'Webhook' ? endpoint(delivery.url) : '';
  const email = delivery.kind === 'Email' ? emailAddress(delivery.recipient) : '';
  const external = !!(hook || email);
  const draft = email ? emailDraft(w, email, body) : '';
  const long = draft.length > 2000;
  const description = hook
    ? 'Send these answers to the following address?'
    : email
      ? 'Open a draft in your email app for this recipient? You decide when to send it.'
      : 'Download these answers to your device.';
  const label = hook ? 'Send response' : email ? 'Open email app' : 'Download ' + w.format;
  dialog(
    'Review response',
    `<div class="response-review">${preview ? '<p class="warning">Studio preview · Nothing will be sent.</p>' : ''}
 <p>${description}</p>${external ? `<strong dir="ltr">${esc(hook || email)}</strong>` : ''}
 ${email ? `<p>Subject · ${esc(w.name)}</p>` : ''}
 <pre dir="ltr">${esc(body)}</pre>
 ${long ? '<p class="warning">This draft is too long for an email link. Download and attach the response instead.</p>' : ''}
 <footer>${external ? btn('localResponse', 'Download ' + w.format, 'save', 'outline') : ''}${btn('close', external && preview ? 'Done' : 'Cancel', '', 'outline')}
 ${external && (preview || long) ? '' : btn('deliver', label, hook ? 'upload' : email ? 'email' : 'save', 'primary')}</footer></div>`,
  );
  const modal = $<HTMLDialogElement>('#dialog');
  const run = $<HTMLButtonElement>('[data-act=deliver]', modal);
  const local = $<HTMLButtonElement>('[data-act=localResponse]', modal);
  if (local) local.onclick = save;
  if (!run) return;
  run.onclick = async () => {
    if (run.disabled) return;
    if (!external) {
      save();
      modal.close();
      return;
    }
    if (preview) return;
    if (email) {
      location.href = draft;
      modal.close();
      return;
    }
    run.disabled = true;
    run.textContent = 'Sending…';
    const cancel = (e: Event) => e.preventDefault();
    modal.addEventListener('cancel', cancel);
    for (const b of $$<HTMLButtonElement>('[data-act=close]', modal)) b.disabled = true;
    try {
      await postResponse(hook, body);
      dialog(
        'Response accepted',
        `<p>${esc(hook)} accepted your response.</p><footer>${btn('close', 'Done', '', 'primary')}</footer>`,
      );
    } catch (e) {
      const detail = e instanceof Error && /^HTTP \d{3}$/.test(e.message) ? ' (' + e.message + ')' : '';
      dialog(
        'Delivery unconfirmed',
        `<p>We could not confirm delivery${detail}. The receiver may have your answers. Check before sending again.</p><p>Your form is unchanged. You can save a copy of this response.</p><footer>${btn('localResponse', 'Download ' + w.format, 'save', 'outline')}${btn('close', 'Back to form', '', 'primary')}</footer>`,
      );
      $('[data-act=localResponse]', modal).onclick = save;
    } finally {
      modal.removeEventListener('cancel', cancel);
    }
  };
}
