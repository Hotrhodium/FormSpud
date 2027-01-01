// A file picker resolves when the write finishes. A download can only confirm dispatch.
function localStorageAdapter(name: string) {
  let handle: any;
  return {
    reset() {
      handle = undefined;
    },
    async open() {
      const h =
        'showOpenFilePicker' in window
          ? (await (window as any).showOpenFilePicker())[0]
          : undefined;
      const doc = await readJSON(h ? await h.getFile() : await pickFile());
      return {
        doc,
        accept() {
          handle = h;
        },
      };
    },
    async save(doc: Doc, copy = false) {
      const file = name + ' - Data.json',
        data = JSON.stringify(doc, null, 2);
      if (!copy && 'showSaveFilePicker' in window) {
        try {
          handle ??= await (window as any).showSaveFilePicker({ suggestedName: file });
          const stream = await handle.createWritable();
          await stream.write(data);
          await stream.close();
          notify('Document saved');
          return;
        } catch (e: any) {
          if (e.name === 'AbortError') throw e;
          handle = undefined;
        }
      }
      download(file, data);
      notify('JSON download requested');
    },
  };
}

// A save acknowledges its own snapshot only. Later edits must stay dirty.
function documentStatus(
  c: Publishing | undefined,
  connection: PlayerConnection | undefined,
  snapshot: () => Doc,
) {
  let revision = 0,
    dirty = false,
    busy = false,
    timer = 0,
    error = '';
  function paint() {
    const bar = $('#save-status');
    if (!bar) return;
    bar.hidden = !connection;
    bar.classList.toggle('save-error', !!error);
    $('span', bar).textContent =
      error || (busy ? 'Saving…' : dirty ? 'Unsaved changes' : 'Up to date');
    $('button', bar).hidden = !error;
  }
  function schedule() {
    clearTimeout(timer);
    if (connection && c?.autosave && !busy && dirty && !error)
      timer = window.setTimeout(() => save().catch(() => {}), 1200);
  }
  function clean() {
    dirty = false;
    error = '';
    clearTimeout(timer);
    paint();
  }
  function changed() {
    revision++;
    dirty = true;
    paint();
    schedule();
    connection?.emit?.('change', { revision });
  }
  async function save() {
    if (!connection || connection.readOnly) throw Error('Saving is unavailable.');
    if (busy) throw Error('Already saving. Please wait.');
    clearTimeout(timer);
    const start = revision;
    busy = true;
    error = '';
    paint();
    try {
      await connection.save(snapshot());
      if (start === revision) clean();
      connection.emit?.('saved', { revision: start, dirty });
    } catch (e: any) {
      error = e.message || 'Save failed. Your work is still open.';
      connection.emit?.('error', error);
      throw e;
    } finally {
      busy = false;
      paint();
      schedule();
    }
  }
  return { changed, clean, save, paint, dirty: () => dirty, busy: () => busy };
}
