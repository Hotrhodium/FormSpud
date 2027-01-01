function publishingForm() {
  const current = p.publishing;
  const mode = current?.mode || 'local';
  const modes = [
    ['local', 'Local files', 'Open and save on this device.', 'open'],
    ['rest', 'Website API', 'Load and save on this site.', 'upload'],
    ['parent', 'Parent app', 'Connect through the JS SDK.', 'grid'],
  ];
  const toggle = (key: string, text: string, on = false) =>
    `<label><input type="checkbox" name="${key}" ${on ? 'checked' : ''}>${text}</label>`;
  const keys = Object.keys(toolbarLabels) as Tool[];
  const sources: { label: string; field: Binding }[] = [];
  for (const v of p.variables)
    if (!Array.isArray(v.value))
      sources.push({
        label: 'Profile · ' + v.name,
        field: { kind: 'variable', id: v.id, key: v.name },
      });
  function addCells(s: Schema, label: string, slotId?: string) {
    for (const c of s.cells) {
      if (!c.id) continue;
      const key = c.name || addr(c);
      const field = { key, id: c.id, slotId };
      const name = label + ' · ' + key;
      if (slotId && !c.calculationOnly && !c.rules?.value && c.editable !== false)
        sources.push({ label: 'Input · ' + name, field: { ...field, kind: 'input' } });
      sources.push({ label: 'Output · ' + name, field: { ...field, kind: 'output' } });
    }
  }
  addCells(p.global, 'Global');
  for (const page of p.pages)
    page.slots.forEach((slot, n) => {
      const schema = byId(p.schemas, slot.target);
      if (slot.kind === 'Schema' && schema)
        addCells(schema, page.name + ' / ' + (n + 1) + ' ' + schema.name, slot.id);
    });
  dialog(
    'Publishing & integration',
    `<div class="pub-editor">
    <h3>Document storage</h3>
    <div class="pub-modes">${modes
      .map(
        ([k, title, description, glyph]) =>
          `<label><input type="radio" name="mode" value="${k}" ${mode === k ? 'checked' : ''}>
       ${icon(glyph)}<strong>${title}</strong><small>${description}</small></label>`,
      )
      .join('')}</div>
    <div data-mode="rest">${box('Same-origin API path', input('path', current?.path, 'placeholder="/api/calculators/book-roi" maxlength="512"'))}
      <p>GET loads one document for the signed-in user. PUT saves it. Your server must verify ownership, scope and revision.</p></div>
    <div data-mode="parent">${box('Trusted parent origin', input('origin', current?.origin, 'placeholder="https://books.example" maxlength="512"'))}
      <p>The parent can read and replace the full document. Connect only to a trusted website.</p>
      <div class="pub-id">Project ID <code>${p.id}</code></div>
      <h3>Named inputs and outputs</h3>
      <p>Map profile inputs to scalar variables, or expose a single slot’s cells. Use a global formula for totals from repeating entries.</p>
      <div id="api-fields"></div>
      ${btn('binding', 'Add API field', 'plus', 'outline')}</div>
    <div data-mode="remote" class="pub-remote">
      ${toggle('autosave', 'Save automatically after editing', current?.autosave)}
      <p>Only published apps connect. Studio previews use sample data. Open and Save filled HTML are disabled for connected apps.</p></div>
    <div class="pub-groups">
      <section><h3>Presentation</h3>
        ${toggle('embedded', 'Compact embed layout', current?.embedded)}
        ${toggle('transparent', 'Transparent background', current?.transparent)}
        ${keys
          .slice(0, 2)
          .map((k) => toggle(k, toolbarLabels[k], !current?.hidden.includes(k)))
          .join('')}
      </section>
      <section><h3>Show toolbar actions</h3>
        <div class="pub-actions">${keys
          .slice(2)
          .map((k) => toggle(k, toolbarLabels[k], !current?.hidden.includes(k)))
          .join('')}</div>
      </section>
    </div>
    <p class="pub-notice"><b>Visible to recipients</b> · Published HTML contains the formulas, hidden cells and lookup tables. Keep secrets out of the project. Your server controls access to saved documents.</p>
    ${btn('apiGuide', 'API guide (.md)', 'save', 'outline')}
    ${btn('apiSDK', 'Browser SDK (.js)', 'save', 'outline')}
  </div>`,
    'Save settings',
    (data) => {
      const mode = data.get('mode') as Publishing['mode'];
      const fields: Binding[] = [];
      if (mode === 'parent') {
        for (const row of $$('.pub-mapping', editor)) {
          const index = $<HTMLSelectElement>('select', row).value;
          if (!index) throw Error('Select a source for each API field.');
          fields.push({
            ...sources[Number(index)].field,
            key: $<HTMLInputElement>('input', row).value.trim(),
          });
        }
      }
      const publishing: Publishing = {
        mode,
        fields,
        embedded: data.has('embedded'),
        transparent: data.has('transparent'),
        autosave: mode !== 'local' && data.has('autosave'),
        hidden: keys.filter((k) => !data.has(k)),
      };
      if (mode === 'rest') publishing.path = String(data.get('path')).trim();
      if (mode === 'parent')
        publishing.origin = String(data.get('origin')).trim().replace(/\/$/, '');
      checkPublishing(publishing);
      mutate(() => {
        p.publishing = publishing;
        p.formspudVersion = release;
      });
    },
  );
  const editor = $('.pub-editor');
  editor.oninput = () => {
    $('#dialog .error').textContent = '';
  };
  $('[data-act=apiGuide]', editor).onclick = () =>
    download('FormSpud-integration.md', utf.decode(decode(encoded('api-guide'))), 'text/markdown');
  $('[data-act=apiSDK]', editor).onclick = () =>
    download('formspud.js', utf.decode(decode(encoded('sdk-file'))), 'text/javascript');
  function addRow(old?: Binding) {
    const row = document.createElement('div');
    row.className = 'pub-mapping';
    const options = sources
      .map(({ label, field }, i) => {
        const selected =
          old && old.id === field.id && old.kind === field.kind && old.slotId === field.slotId;
        return `<option value="${i}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
      })
      .join('');
    row.innerHTML = `<select aria-label="API source"><option value="">Choose a source…</option>${options}</select>
      ${input('alias', old?.key, 'aria-label="API name" maxlength="48" placeholder="API name"')}
      ${actionIcon('removeBinding', 'trash', 'Remove field')}`;
    $('select', row).onchange = () => {
      const index = $<HTMLSelectElement>('select', row).value;
      const alias = $<HTMLInputElement>('input', row);
      if (index && !alias.value) alias.value = sources[Number(index)].field.key;
    };
    $('button', row).onclick = () => row.remove();
    $('#api-fields', editor).append(row);
  }
  current?.fields.forEach(addRow);
  $('[data-act=binding]', editor).onclick = () => addRow();
  function sync(changed: boolean) {
    const active = $<HTMLInputElement>('[name=mode]:checked', editor).value;
    const remote = active !== 'local';
    for (const panel of $$('[data-mode]', editor))
      panel.hidden = panel.dataset.mode === 'remote' ? !remote : panel.dataset.mode !== active;
    for (const k of ['open', 'html']) $<HTMLInputElement>(`[name=${k}]`, editor).disabled = remote;
    if (changed) {
      for (const k of ['open', 'html', 'copy', 'new'])
        $<HTMLInputElement>(`[name=${k}]`, editor).checked = !remote;
      $<HTMLInputElement>('[name=embedded]', editor).checked = active === 'parent';
      $<HTMLInputElement>('[name=save]', editor).checked = true;
    }
  }
  for (const radio of $$('[name=mode]', editor)) radio.onchange = () => sync(true);
  sync(false);
}
