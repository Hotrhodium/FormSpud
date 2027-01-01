function validateDoc(p: Project, d: Doc) {
  if (d?.projectId !== p.id || d.format !== 1 || !compatibleRelease(d.formspudVersion))
    throw Error('This file belongs to another application or format.');
  if (d.version !== p.version)
    throw Error('Incompatible project version. Open with the original release.');
  const slots = p.pages.flatMap((page) => page.slots);
  if (
    !uuid(d.id) ||
    !Array.isArray(d.instances) ||
    d.instances.length > 500 ||
    !byId(p.pages, d.pageId)
  )
    throw Error('Invalid document or missing page');
  const ids = new Set<string>([
    p.global.id,
    ...p.tables.flatMap((t) => t.rows.map((row) => row.id)),
  ]);
  for (const i of d.instances) {
    const slot = byId(slots, i.slotId),
      s = byId(p.schemas, i.schemaId);
    if (
      !slot ||
      !s ||
      !(slot.kind === 'Schema'
        ? slot.target === s.id
        : slot.kind === 'Collection' && slot.target === s.categoryId)
    )
      throw Error('This document uses a different schema layout.');
    if (ids.has(i.id) || !uuid(i.id)) throw Error('Invalid instance ID');
    ids.add(i.id);
    if (!i.values || Array.isArray(i.values) || typeof i.values !== 'object')
      throw Error('Missing input values');
    for (const [k, v] of Object.entries(i.values)) {
      const c = byId(s.cells, k);
      if (
        !c ||
        c.rules?.value ||
        c.editable === false ||
        !(
          v === '' ||
          (typeof v ===
            (['Number', 'Currency'].includes(c.type!)
              ? 'number'
              : c.type === 'Boolean'
                ? 'boolean'
                : 'string') &&
            (typeof v !== 'number' || Number.isFinite(v)))
        )
      )
        throw Error('Incompatible field data');
    }
  }
  for (const slot of slots)
    if (slot.kind === 'Schema' && d.instances.filter((i) => i.slotId === slot.id).length !== 1)
      throw Error('Missing or duplicated required form');
}
function uuid(id: unknown) {
  return (
    typeof id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  );
}
function listValues(
  p: Project,
  c: Cell & { options?: string[] },
  results?: Results,
  recordId?: string,
): string[] {
  if (c.rules?.options)
    return (recordId ? results?.cells[recordId]?.[c.id!]?.options : c.options) || [];
  for (const t of p.tables) {
    const col = byId(t.columns, c.list);
    if (col)
      return [
        ...new Set(
          t.rows
            .map((row) =>
              String(
                (col.rules ? results?.cells[row.id]?.[col.id]?.value : row.values[col.id]) ?? '',
              ),
            )
            .filter(Boolean),
        ),
      ];
  }
  const v = byId(p.variables, c.list)?.value;
  return Array.isArray(v) ? v : [];
}
function eligibleSchemas(p: Project, r: Results, slot: Slot) {
  return p.schemas.filter((s) => s.categoryId === slot.target && r.allowed[s.id] !== false);
}
// Only an explicit edit can invalidate a previously valid choice. Opening a
// saved document or viewing a page must never rewrite the customer's answers.
function afterEdit(p: Project, d: Doc, previous: Results) {
  const original = new Map<Instance, Instance['values']>();
  let before = previous;
  for (let pass = 0; pass < 16; pass++) {
    const next = calculate(p, d.instances);
    let changed = false;
    for (const rec of d.instances) {
      for (const c of byId(p.schemas, rec.schemaId)!.cells) {
        if (
          !c.id ||
          c.calculationOnly ||
          c.type !== 'List' ||
          !c.invalidChoice ||
          c.invalidChoice === 'keep' ||
          c.rules?.value
        )
          continue;
        const now = next.cells[rec.id]?.[c.id],
          old = before.cells[rec.id]?.[c.id];
        if (
          !old ||
          !now ||
          now.error ||
          old.error ||
          (now.editable ?? c.editable) === false ||
          now.enabled === false ||
          now.visible === false ||
          !now.value ||
          old.value !== now.value
        )
          continue;
        const choices = listValues(p, c, next, rec.id);
        if (
          choices.includes(String(now.value)) ||
          !listValues(p, c, before, rec.id).includes(String(now.value))
        )
          continue;
        if (!original.has(rec)) original.set(rec, { ...rec.values });
        rec.values[c.id] = c.invalidChoice === 'first' ? choices[0] || '' : '';
        changed = true;
      }
    }
    if (!changed) return next;
    before = next;
  }
  // Cross-dependent automatic policies can oscillate. Keep the manual edit.
  for (const [rec, values] of original) rec.values = values;
  return calculate(p, d.instances);
}
function player(
  root: HTMLElement,
  p: Project,
  d: Doc = fresh(p),
  close?: () => void,
  exportHtml = publish,
  connection?: PlayerConnection,
) {
  let r: Results;
  const c = p.publishing,
    files = localStorageAdapter(p.name);
  const snapshot = () => structuredClone({ ...d, formspudVersion: release });
  const status = documentStatus(c, connection, snapshot);
  const show = (key: Tool) =>
    !c?.hidden.includes(key) &&
    !(c && c.mode !== 'local' && ['open', 'html'].includes(key)) &&
    !(connection?.readOnly && ['new', 'save'].includes(key));
  function top() {
    const actions = [
      show('new') && btn('new', 'New', 'plus'),
      show('open') && btn('open', 'Open', 'open'),
      show('save') && btn('save', 'Save', 'save', 'primary'),
      show('copy') && btn('copy', 'Export JSON'),
      show('html') && btn('html', 'Save filled HTML'),
      show('print') && btn('print', '', 'print', 'icon', 'Print page'),
      show('info') && btn('info', '', 'info', 'icon', 'About'),
      close && btn('back', 'Exit preview', 'x', 'outline'),
    ]
      .filter(Boolean)
      .join('');
    const brand = show('title') ? brandName(p.name, p.branding) : '';
    const message =
      connection && !connection.readOnly
        ? `<div id="save-status" role="status"><span></span>${btn('retry', 'Retry save', '', 'outline')}</div>`
        : '';
    return brand || actions
      ? `<div class="player-top">${brand}<div class="tools">${message}${actions}</div></div>`
      : message;
  }
  const records = (slot: Slot) => d.instances.filter((i) => i.slotId === slot.id);
  const expanded = new Map<string, boolean>();
  function isOpen(slot: Slot, i: Instance, n: number) {
    return (
      !slot.collapsible ||
      (expanded.get(i.id) ?? (!slot.startCollapsed && (!slot.accordion || n === 0)))
    );
  }
  function setOpen(slot: Slot, i: Instance, open: boolean) {
    if (slot.accordion && open) for (const other of records(slot)) expanded.set(other.id, false);
    expanded.set(i.id, open);
  }
  function cardHeader(slot: Slot, i: Instance, n: number) {
    const s = byId(p.schemas, i.schemaId)!,
      info = r.cards?.[i.id];
    const title = info?.cardTitle || s.name;
    const invalid = s.cells.some(
      (c) => c.id && invalidCell(p, { ...c, ...r.cells[i.id]?.[c.id] }, r),
    );
    const label = `<strong>${n + 1}. ${esc(title)}</strong>${info?.cardSummary ? `<span>${esc(info.cardSummary)}</span>` : ''}${invalid ? '<small>Check entry</small>' : ''}`;
    const open = isOpen(slot, i, n);
    return `<header data-card="${i.id}">${slot.collapsible ? `<button type="button" class="card-toggle" aria-expanded="${open}" aria-controls="body-${i.id}" data-act="fold:${i.id}">${icon(open ? 'down' : 'right')}${label}</button>` : `<div class="card-caption">${label}</div>`}${btn('delete:' + i.id, 'Remove', 'trash', 'quiet')}</header>`;
  }
  function renderCard(slot: Slot, i: Instance, n: number) {
    return `<div class="card">${cardHeader(slot, i, n)}${r.allowed[i.schemaId] === false ? '<p class="warning">This entry no longer meets the add condition. It is still included in totals.</p>' : ''}<div id="body-${i.id}" class="entry-body" ${isOpen(slot, i, n) ? '' : 'hidden'}>${renderSheet(i)}</div></div>`;
  }
  function renderSheet(i: Instance) {
    const s = byId(p.schemas, i.schemaId)!;
    return `<div class="rendered" data-instance="${i.id}">${table(
      { ...s, cells: s.cells.filter((c) => !c.calculationOnly) },
      false,
      0,
      0,
      (c) => {
        const cell = r.cells[i.id]?.[c.id!],
          m = { ...c, ...cell };
        const hidden = m.visible === false,
          value = m.value ?? '';
        let html = esc(c.label || '');
        const bad = invalidCell(p, m, r);
        if (c.id && !hidden) {
          const attrs = `${connection?.readOnly || m.enabled === false ? 'disabled' : ''} data-rec="${i.id}" data-field="${c.id}" aria-label="${esc(c.name || addr(c))}"`;
          if (cell?.error) html = errorLabel(cell.error);
          else if (c.rules?.value || m.editable === false) html = esc(display(c, value));
          else if (c.type === 'List') {
            const choices = listValues(p, c, r, i.id);
            const stale = value !== '' && !choices.includes(String(value));
            html = `<select ${attrs} ${stale ? 'aria-invalid="true"' : ''}><option value="">${choices.length ? 'Select…' : 'No options yet'}</option>${stale ? `<option value="${esc(value)}" selected disabled>${esc(value)} (unavailable)</option>` : ''}${choice(choices, value)}</select>`;
          } else if (c.type === 'Boolean')
            html = `<input ${attrs} type="checkbox" ${value === true ? 'checked' : ''}>`;
          else
            html = `<input ${attrs} type="${['Number', 'Currency'].includes(c.type!) ? 'number' : c.type === 'Date' ? 'date' : 'text'}" step="any" value="${esc(value)}">`;
        }
        return `<td ${spans(c)} style="${styles(m)}" class="${bad && !hidden ? 'bad' : ''}">${hidden ? '' : html}${bad && !hidden ? `<small>${esc(cell?.error || c.message || 'Check this value')}</small>` : ''}</td>`;
      },
    )}</div>`;
  }
  function slotView(slot: Slot) {
    const alignment = slot.alignment ?? defaultAlignment(slot.kind);
    const width =
      slot.kind === 'Chart' && slot.chart?.width
        ? ` style="width:min(100%,${clamp(slot.chart.width, 240, 2400)}px)"`
        : '';
    return `<div class="output-slot" data-kind="${slot.kind}" data-align="${alignment}"${width}>${slotContent(slot)}</div>`;
  }
  function slotContent(slot: Slot) {
    if (slot.kind === 'Button') {
      const w = byId(p.workflows || [], slot.target)!;
      const glyph =
        w.delivery.kind === 'Webhook' ? 'upload' : w.delivery.kind === 'Email' ? 'email' : 'save';
      return `<div style="${buttonStyle(slot)}">${btn('runFlow:' + slot.id, slot.title || w.name, glyph, 'primary')}</div>`;
    }
    if (slot.kind === 'Chart') return chart(p, d, r, slot);
    if (slot.kind === 'Text') return `<p class="prose">${esc(slot.title)}</p>`;
    if (slot.kind === 'Image') return `<img alt="${esc(slot.title)}" src="${esc(slot.image)}">`;
    if (slot.kind === 'Schema') return records(slot).map(renderSheet).join('');
    const heading = slot.title || byId(p.categories, slot.target)?.name;
    return `<section class="collection" style="${buttonStyle(slot)}"><header><h3>${heading === byId(p.pages, d.pageId)?.name ? records(slot).length + ' entries' : esc(heading)}</h3>${btn('add:' + slot.id, addText(p, slot), 'plus', 'primary')}</header>
  ${
    records(slot)
      .map((i, n) => renderCard(slot, i, n))
      .join('') || '<div class="empty">No entries yet.</div>'
  }</section>`;
  }
  // A blur can redraw the entire page just after someone opens the data table.
  // Restore the chart UI for both a full render and an incremental recalculation.
  function rememberCharts() {
    const states = $$('[data-chart]', root).map((el) => ({
      id: el.dataset.chart,
      open: !!$<HTMLDetailsElement>('details', el)?.open,
      scroll: $('.chart-scroll', el)?.scrollLeft,
    }));
    return () => {
      for (const state of states) {
        const el = $(`[data-chart="${state.id}"]`, root);
        if (!el) continue;
        const details = $<HTMLDetailsElement>('details', el),
          scroll = $('.chart-scroll', el);
        if (details && state.open) details.open = true;
        if (scroll && state.scroll) scroll.scrollLeft = state.scroll;
      }
    };
  }
  function render() {
    const restore = rememberCharts();
    r = calculate(p, d.instances);
    const page = byId(p.pages, d.pageId)!;
    const picture = page.picture === undefined ? p.branding?.picture : page.picture;
    const nav = p.pages
      .map((a) => btn('nav:' + a.id, a.name, '', a.id === d.pageId ? 'active' : ''))
      .join('');
    root.innerHTML = `<div class="player${c?.embedded ? ' embedded' : ''}${c?.transparent ? ' transparent' : ''}" style="${themeStyle(p.branding?.theme, page.background)}">
    ${top()}${show('nav') ? '<nav>' + nav + '</nav>' : ''}
   <div class="page-surface"><article><h1>${esc(page.name)}</h1>${r.errors.map((msg) => '<div class="warning">' + esc(msg) + '</div>').join('')}${page.slots.map(slotView).join('')}</article></div></div>`;
    if (connection?.readOnly)
      for (const el of $$<HTMLButtonElement>(
        '[data-act^="add:"],[data-act^="delete:"],[data-act^="runFlow:"]',
        root,
      ))
        el.disabled = true;
    if (!c?.transparent) paintPicture($('.page-surface', root), picture);
    status.paint();
    restore();
  }
  function update(el: HTMLInputElement) {
    const i = byId(d.instances, el.dataset.rec)!,
      k = el.dataset.field!;
    if (!i || !k) return;
    i.values[k] =
      el.type === 'checkbox'
        ? el.checked
        : el.type === 'number' && el.value !== ''
          ? Number(el.value)
          : el.value;
    status.changed();
    // Keep the live input and focus so typing, including partial decimals, isn't interrupted.
    const pos = el.parentElement!;
    const tmp = document.createElement('div');
    r = afterEdit(p, d, r);
    for (const area of $$('.rendered', root)) {
      const item = byId(d.instances, area.dataset.instance)!;
      tmp.innerHTML = renderSheet(item);
      const fresh = $$('td', tmp);
      $$('td', area).forEach((td, j) => {
        if (td !== pos) td.replaceWith(fresh[j]);
        else {
          td.className = fresh[j].className;
          td.style.cssText = fresh[j].style.cssText;
          td.querySelector('small')?.remove();
          const warning = fresh[j].querySelector('small');
          if (warning) td.append(warning);
        }
      });
    }
    const restore = rememberCharts();
    for (const slot of byId(p.pages, d.pageId)!.slots) {
      if (slot.kind === 'Collection')
        records(slot).forEach((i, n) => {
          const header = $(`[data-card="${i.id}"]`, root);
          if (header) header.outerHTML = cardHeader(slot, i, n);
        });
      if (slot.kind === 'Chart')
        $(`[data-chart="${slot.id}"]`, root).outerHTML = chart(p, d, r, slot);
    }
    restore();
  }
  if (!close)
    window.addEventListener('beforeunload', (e) => {
      if (status.dirty()) {
        e.preventDefault();
        e.returnValue = true;
      }
    });
  root.oninput = (e) => {
    if (!connection?.readOnly && (e.target as HTMLElement).dataset.rec)
      update(e.target as HTMLInputElement);
  };
  const focusOut = (e: FocusEvent) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.rec) return;
    setTimeout(() => {
      if (el.isConnected && !root.querySelector('[data-rec]:focus') && !$('#dialog:modal'))
        render();
    }, 120);
  };
  root.addEventListener('focusout', focusOut);
  root.onchange = (e) => {
    const el = e.target as HTMLInputElement;
    if (el.tagName === 'SELECT' || el.type === 'checkbox') render();
  };
  root.onclick = async (e) => {
    const action = (e.target as HTMLElement).closest('button')?.dataset.act;
    if (!action) return;
    const [a, id] = action.split(':'),
      page = byId(p.pages, d.pageId)!;
    try {
      if (a === 'back') {
        root.onclick = root.onchange = root.oninput = null;
        root.removeEventListener('focusout', focusOut);
        close?.();
        return;
      }
      if (connection?.readOnly && ['add', 'delete', 'runFlow', 'retry'].includes(a)) return;
      if (Object.hasOwn(toolbarLabels, a) && !show(a as Tool)) return;
      if (a === 'runFlow') {
        const slot = byId(page.slots, id)!;
        runWorkflow(p, d, byId(p.workflows || [], slot.target)!, !!close);
        return;
      }
      if (a === 'nav') {
        d.pageId = id;
        connection?.emit?.('pageChange', id);
      }
      if (a === 'add') {
        if (d.instances.length >= 500) throw Error('Document limit reached');
        const slot = byId(page.slots, id)!,
          choices = eligibleSchemas(p, r, slot);
        dialog(
          'Add entry',
          choices.length
            ? '<div class="choices">' +
                choices.map((s) => btn('choose:' + s.id, s.name, 'plus', 'outline')).join('') +
                '</div>'
            : 'No eligible schemas. Check the other pages.',
        );
        $$('[data-act^="choose:"]').forEach(
          (b) =>
            (b.onclick = () => {
              const entry = newRecord(p, id, b.dataset.act!.split(':')[1]);
              d.instances.push(entry);
              setOpen(
                slot,
                entry,
                slot.expandNew !== false || (!slot.startCollapsed && !slot.accordion),
              );
              afterEdit(p, d, r);
              status.changed();
              $<HTMLDialogElement>('#dialog').close();
              render();
            }),
        );
        return;
      }
      if (a === 'fold') {
        const i = byId(d.instances, id)!,
          slot = byId(page.slots, i.slotId)!;
        setOpen(slot, i, !isOpen(slot, i, records(slot).indexOf(i)));
        render();
        $(`[data-act="fold:${id}"]`, root).focus({ preventScroll: true });
        return;
      }
      if (a === 'delete') {
        if (!confirm('Remove this entry?')) return;
        d.instances = d.instances.filter((i) => i.id !== id);
        expanded.delete(id);
        afterEdit(p, d, r);
        status.changed();
      }
      if (a === 'new' || a === 'open') {
        if (status.busy()) throw Error('Wait for the current save.');
        if ((status.dirty() || connection) && !confirm('Replace this document with a new one?'))
          return;
        if (a === 'open') {
          const next = await files.open();
          validateDoc(p, next.doc);
          calculate(p, next.doc.instances);
          next.accept();
          d = next.doc;
        } else {
          files.reset();
          d = fresh(p);
        }
        expanded.clear();
        if (connection) status.changed();
        else status.clean();
      }
      if (a === 'copy' || a === 'save' || a === 'retry') {
        if (connection && a !== 'copy') {
          // The persistent status already displays failures and a retry action.
          await status.save().catch(() => {});
        } else if (close && c && c.mode !== 'local' && a === 'save')
          notify('Preview only. No data was sent.');
        else {
          await files.save(snapshot(), a === 'copy');
          if (!connection) status.clean();
        }
        return;
      }
      if (a === 'html') {
        exportHtml(p, d);
        status.clean();
        return;
      }
      if (a === 'print') {
        window.print();
        return;
      }
      if (a === 'info') {
        dialog(
          p.name,
          `${p.branding?.publisher ? '<b>' + esc(p.branding.publisher) + '</b>' : ''}<p class="prose">${esc(p.about)}</p>${p.branding?.license ? '<h3>Application license</h3><p class="prose">' + esc(p.branding.license) + '</p>' : ''}<p>Data version ${p.version} · Created with FormSpud ${release}</p><details><summary>Open-source notices</summary><pre>${esc(encoded('licenses'))}</pre></details>`,
        );
        return;
      }
      render();
    } catch (e) {
      fail(e);
    }
  };
  render();
  // The renderer has no public command dispatcher. Only a published adapter
  // can receive this session and expose the subset defined by its protocol.
  connection?.listen?.({
    get project() {
      return p;
    },
    set project(next) {
      p = next;
    },
    get doc() {
      return d;
    },
    set doc(next) {
      if (d.id !== next.id) expanded.clear();
      d = next;
    },
    get results() {
      return r;
    },
    status,
    snapshot,
    render,
  });
}

const defaults: Required<Theme> = {
  background: '#f6f8f7',
  header: '#ffffff',
  nav: '#ffffff',
  accent: '#17664c',
  button: '#17664c',
};
function foreground(bg: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const n = parseInt(bg.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14231c' : '#ffffff';
}
function paintPicture(el: HTMLElement, pic?: Backdrop | null, miniature = false) {
  if (!pic || !imagePattern.test(pic.src)) return;
  const size = {
    Cover: 'cover',
    Contain: 'contain',
    Tile: 'auto',
    Original: 'auto',
    Stretch: '100% 100%',
  }[pic.fit];
  // A separate layer keeps text, forms and buttons fully opaque.
  const layer = document.createElement('div');
  layer.className = 'picture-layer';
  Object.assign(layer.style, {
    backgroundImage: 'url("' + pic.src + '")',
    backgroundRepeat: pic.fit === 'Tile' ? 'repeat' : 'no-repeat',
    backgroundPosition: pic.anchor,
    backgroundSize: size,
    opacity: String(clamp(pic.opacity, 0, 100) / 100),
    backgroundAttachment: pic.fixed && !miniature ? 'fixed' : 'scroll',
  });
  el.prepend(layer);
}
function themeStyle(theme?: Theme, bg?: string) {
  const vars = Object.entries(defaults).map(([k, fallback]) => {
    const v = color(
      k === 'background' ? bg || theme?.background : theme?.[k as keyof Theme],
      fallback,
    );
    return '--app-' + k + ':' + v + ';--on-' + k + ':' + foreground(v);
  });
  return vars.join(';');
}
function addText(p: Project, slot: Slot) {
  return (
    slot.addLabel || 'Add ' + (byId(p.categories, slot.target)?.name.replace(/s$/i, '') || 'item')
  );
}
function buttonStyle(slot: Slot) {
  const fill = color(slot.addColor);
  return fill ? '--app-button:' + fill + ';--on-button:' + foreground(fill) : '';
}
function brandName(name: string, branding?: Branding) {
  return `<div class="app-name">${branding?.logo ? `<img src="${esc(branding.logo)}" alt="">` : ''}<div><strong>${esc(name)}</strong>${branding?.publisher ? `<small>${esc(branding.publisher)}</small>` : ''}</div></div>`;
}
