// Published HTML entry point only. Studio and its previews never execute this module.
// Profile values replace scalar defaults only for this running session.
function withInputs(p: Project, inputs: Record<string, Scalar>) {
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs))
    throw Error('Expected a map of input names and values.');
  const variables = p.variables.map((v) => ({ ...v }));
  for (const [name, value] of Object.entries(inputs)) {
    const f = p.publishing?.fields.find((f) => f.kind === 'variable' && f.key === name);
    const v = f && byId(variables, f.id);
    if (
      !v ||
      typeof v.value !== typeof value ||
      !(typeof value === 'string' ? value.length <= 65536 : Number.isFinite(value))
    )
      throw Error('Unknown profile input or incorrect value type.');
    v.value = value;
  }
  return { ...p, variables };
}

const documentLimit = 4 * 1024 * 1024;
function checkedDocument(p: Project, doc: Doc) {
  validateDoc(p, doc);
  // Copy only the public document fields. Never accept a project or behavior from a host.
  const { formspudVersion, format, id, projectId, version, pageId } = doc;
  const instances = doc.instances.map(({ id, slotId, schemaId, values }) => ({
    id,
    slotId,
    schemaId,
    values: Object.fromEntries(Object.entries(values)),
  }));
  const next = { formspudVersion, format, id, projectId, version, pageId, instances };
  if (new TextEncoder().encode(JSON.stringify(next)).length > documentLimit)
    throw Error('Connected documents must fit in 4 MiB.');
  calculate(p, instances);
  return next;
}

async function readRemote(response: Response): Promise<Doc> {
  if (
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '') ||
    !response.body
  )
    throw Error('Expected an application/json document.');
  const reader = response.body.getReader();
  let bytes = 0;
  const chunks: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > documentLimit) {
      await reader.cancel();
      throw Error('Document exceeds 4 MiB.');
    }
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}
function storageError(status: number) {
  if (status === 401) return 'Sign in again with the same account.';
  if (status === 403) return 'Access denied or the active account has changed.';
  if (status === 409 || status === 412)
    return 'Another copy changed. Keep your edits and compare with the latest copy before reloading.';
  return 'Storage request failed (HTTP ' + status + ').';
}
function revisionOf(response: Response) {
  const tag = response.headers.get('ETag');
  if (!tag || !/^"[!\x23-\x7e]{1,200}"$/.test(tag)) throw Error('Expected a strong document ETag.');
  return tag;
}
async function website(p: Project, path: string) {
  if (!secureSite(new URL(location.href)) || location.origin === 'null')
    throw Error('Serve this application on its HTTPS website.');
  // Never send session cookies to a configured third party, including via redirects.
  const request = (options: RequestInit) =>
    fetch(path, {
      ...options,
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
    });
  const response = await request({ headers: { Accept: 'application/json' } });
  if (response.status !== 200 && response.status !== 204)
    throw Error(storageError(response.status));
  // The server must bind this opaque value to the authenticated owner, even on first creation.
  const scope = response.headers.get('FormSpud-Scope');
  if (!scope || !/^[a-zA-Z0-9_-]{1,200}$/.test(scope))
    throw Error('Missing or invalid FormSpud-Scope.');
  const doc = response.status === 204 ? fresh(p) : checkedDocument(p, await readRemote(response));
  let tag = response.status === 204 ? null : revisionOf(response);
  const connection: PlayerConnection = {
    async save(current) {
      const response = await request({
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'FormSpud-Scope': scope,
          ...(tag ? { 'If-Match': tag } : { 'If-None-Match': '*' }),
        },
        body: JSON.stringify(checkedDocument(p, current)),
      });
      if (![200, 201, 204].includes(response.status)) throw Error(storageError(response.status));
      tag = revisionOf(response);
    },
  };
  player($('#root'), p, doc, undefined, publish, connection);
}

function playerCommand(
  session: PlayerSession,
  connection: PlayerConnection,
  method: string,
  args: any[],
) {
  const { project: p, doc: d, results: r, status, snapshot, render } = session;
  const [key, value] = args;
  const readOnly = connection.readOnly;
  if (method === 'getDocument') return snapshot();
  if (method === 'validate') {
    let invalid = 0;
    for (const i of d.instances) {
      for (const cell of byId(p.schemas, i.schemaId)!.cells) {
        if (cell.id && invalidCell(p, { ...cell, ...r.cells[i.id]?.[cell.id] }, r)) invalid++;
      }
    }
    return { valid: !invalid && !r.errors.length, invalid, errors: r.errors };
  }
  if (method === 'save') return status.save();
  if (method === 'setReadOnly') {
    if (typeof key !== 'boolean' || status.busy() || status.dirty())
      throw Error('Save or reload before switching mode.');
    connection.readOnly = key;
    $<HTMLDialogElement>('#dialog').close();
  } else if (method === 'goToPage') {
    const target = byId(p.pages, key);
    if (!target) throw Error('Unknown page ID.');
    d.pageId = target.id;
    connection.emit?.('pageChange', d.pageId);
  } else if (method === 'load' || method === 'reset') {
    if (status.busy() || (status.dirty() && value?.discard !== true))
      throw Error('Save changes or explicitly discard them first.');
    if (method === 'reset' && readOnly) throw Error('Read only.');
    const next = method === 'load' ? checkedDocument(p, key) : fresh(p);
    $<HTMLDialogElement>('#dialog').close();
    session.doc = next;
    if (method === 'load') status.clean();
    else status.changed();
  } else if (method === 'setInputs') {
    const next = withInputs(p, key);
    calculate(next, d.instances);
    session.project = next;
    connection.emit?.('inputsChanged', Object.keys(key));
  } else {
    const field = p.publishing?.fields.find((f) => f.key === key && f.kind !== 'variable');
    if (!field) throw Error('Unknown API field.');
    const record = d.instances.find((i) => i.slotId === field.slotId);
    const result = r.cells[record?.id || p.global.id]?.[field.id];
    if (method === 'getValue' || (method === 'getOutput' && field.kind === 'output')) {
      if (!result || result.error) throw Error('Cannot calculate this field.');
      return result.value ?? '';
    }
    const cell = { ...bindingCell(p, field), ...result };
    if (
      method !== 'setValue' ||
      readOnly ||
      !record ||
      field.kind !== 'input' ||
      cell.enabled === false ||
      cell.editable === false ||
      cell.calculationOnly ||
      cell.visible === false
    )
      throw Error('This field is unavailable for writing.');
    const next = snapshot();
    byId(next.instances, record.id)!.values[field.id] = value;
    const checked = checkedDocument(p, next);
    afterEdit(p, checked, r);
    session.doc = checked;
    status.changed();
  }
  render();
}

const hostProtocol = 'formspud.player.v1';
function parentPort(origin: string, projectId: string) {
  if (window === parent || !secureSite(new URL(location.href)))
    throw Error('Open this app inside its configured HTTPS parent website.');
  return new Promise<MessagePort>((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', accept);
      reject(Error('No connection from the configured parent application.'));
    }, 20000);
    function accept(e: MessageEvent) {
      if (
        e.source !== parent ||
        e.origin !== origin ||
        e.data?.protocol !== hostProtocol ||
        e.data.projectId !== projectId ||
        e.data.type !== 'connect' ||
        !uuid(e.data.nonce) ||
        e.ports.length !== 1
      )
        return;
      clearTimeout(timer);
      window.removeEventListener('message', accept);
      const port = e.ports[0];
      port.postMessage({ type: 'connected', nonce: e.data.nonce, projectId });
      resolve(port);
    }
    window.addEventListener('message', accept);
  });
}
async function embedded(p: Project, origin: string) {
  const port = await parentPort(origin, p.id);
  let pending: { id: string; done: (ok: boolean) => void } | undefined;
  const emit = (event: string, value: unknown) => port.postMessage({ type: 'event', event, value });
  const connection: PlayerConnection = {
    emit,
    save(doc) {
      const snapshot = checkedDocument(p, doc);
      return new Promise<void>((resolve, reject) => {
        const id = uid();
        const done = (ok: boolean) => {
          clearTimeout(timer);
          pending = undefined;
          if (ok) resolve();
          else reject(Error('The host did not confirm saving. Your changes are still open.'));
        };
        const timer = setTimeout(() => done(false), 30000);
        pending = { id, done };
        port.postMessage({ type: 'save', id, doc: snapshot });
      });
    },
    listen(state) {
      port.onmessage = async ({ data: m }) => {
        if (m?.type === 'ack' && pending && m.id === pending.id) {
          pending.done(m.ok === true);
          return;
        }
        if (
          m?.type !== 'call' ||
          !uuid(m.id) ||
          typeof m.method !== 'string' ||
          !Array.isArray(m.args)
        )
          return;
        try {
          const value = await playerCommand(state, connection, m.method, m.args);
          port.postMessage({ type: 'result', id: m.id, value });
        } catch (e: any) {
          port.postMessage({ type: 'result', id: m.id, error: e.message || 'Command failed.' });
        }
      };
    },
  };
  try {
    const init = await new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Parent did not load a document.')), 30000);
      port.onmessage = ({ data }) => {
        if (data?.type === 'abort') {
          clearTimeout(timeout);
          reject(Error('The host could not load your document.'));
          return;
        }
        if (data?.type !== 'init') return;
        clearTimeout(timeout);
        resolve(data);
      };
    });
    connection.readOnly = init.readOnly === true;
    const session = withInputs(p, init.inputs);
    const doc = init.doc === null ? fresh(session) : checkedDocument(session, init.doc);
    calculate(session, doc.instances);
    player($('#root'), session, doc, undefined, publish, connection);
    emit('ready', {
      projectId: p.id,
      version: p.version,
      pages: p.pages.map(({ id, name }) => ({ id, name })),
    });
    new ResizeObserver(() =>
      emit('resize', Math.ceil($('#root').getBoundingClientRect().height)),
    ).observe($('#root'));
  } catch (e: any) {
    emit('error', e.message);
    port.close();
    throw e;
  }
}
const { project, doc }: { project: Project; doc?: Doc } = JSON.parse(
  utf.decode(decode(encoded('payload'))),
);
async function runPublished() {
  const c = project.publishing;
  checkPublishing(c);
  if (!c || c.mode === 'local') return player($('#root'), project, doc);
  $('#root').innerHTML = '<div class="connection-state" role="status">Loading your document…</div>';
  if (c.mode === 'rest') return website(project, c.path!);
  return embedded(project, c.origin!);
}
runPublished().catch((e) => {
  const retry =
    project.publishing?.mode === 'parent'
      ? '<p>Reopen the host page to reconnect.</p>'
      : btn('reload', 'Try again', '', 'outline');
  $('#root').innerHTML =
    `<section class="connection-state" role="alert"><h2>Could not open this document</h2>
    <p>${esc(e.message)}</p>${retry}</section>`;
  $('[data-act=reload]')?.addEventListener('click', () => location.reload());
});
