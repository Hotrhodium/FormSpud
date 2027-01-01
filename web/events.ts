function forRange(fn: (c: Cell) => void) {
  const s = active(),
    r = range(),
    seen = new Set<Cell>();
  if (r.w * r.h > 2000) throw Error('Select a smaller area');
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      const c = ensure(findCell(s, x, y) || { x, y });
      if (!seen.has(c)) {
        seen.add(c);
        fn(c);
      }
    }
}
function setInput(c: Cell, value: string) {
  if (!c.id && !value.startsWith('=') && isNaN(Number(value))) {
    ensure(c);
    c.label = value;
    return;
  }
  if (!c.id && !value) {
    delete c.label;
    return;
  }
  if (!c.id) {
    activate(c);
    c.type = value.startsWith('=') ? formulaKind(value) : 'Number';
  }
  assign(c, value, active(), p);
  if (c.rules?.value && formulaKind(value) === 'Text' && c.type === 'Number') c.type = 'Text';
}
function property(k: string, v: string) {
  mutate(() => {
    const s = active(),
      c = current();
    if (['ink', 'color', 'size'].includes(k)) {
      forRange((c) => Object.assign(c, { [k]: k === 'size' ? Number(v) : v }));
      return;
    }
    if (k === 'value') {
      setInput(c, v);
      return;
    }
    if (k === 'label') {
      ensure(c);
      c.label = v;
      return;
    }
    if (k === 'name') {
      if (v.trim()) unique(s.cells, v.trim(), c.id);
      c.name = v.trim();
      return;
    }
    if (k === 'type') {
      c.type = v as Kind;
      if (v !== 'List') {
        delete c.list;
        delete c.invalidChoice;
        if (c.rules) delete c.rules.options;
      }
      if (v === 'List') {
        c.list = listSources()[0]?.id;
        c.value = '';
      } else if (v === 'Boolean') c.value = false;
      else if (v === 'Number' || v === 'Currency')
        c.value = c.value !== '' && isFinite(Number(c.value)) ? Number(c.value) : '';
      else c.value = String(c.value ?? '');
      return;
    }
    if (k === 'invalidChoice') c.invalidChoice = v as Cell['invalidChoice'];
    if (k === 'list') {
      if (c.rules) delete c.rules.options;
      c.list = v;
      c.value = '';
    }
  });
}
function menu(title: string, actions: string[][]) {
  dialog(
    title,
    '<div class="choices">' + actions.map(([a, t, g]) => btn(a, t, g)).join('') + '</div>',
  );
  $$('#dialog .choices button').forEach(
    (b) =>
      (b.onclick = () => {
        $<HTMLDialogElement>('#dialog').close();
        run(b.dataset.act!);
      }),
  );
}
function run(action: string) {
  execute(action).catch(fail);
}
async function execute(action: string) {
  const [a, id, extra] = action.split(':'),
    s = active();
  if (a === 'data') return tableAction(id, extra);
  if (a === 'range') return rangeDialog(id);
  if (a === 'axis') return axisAction(id);
  if (a === 'copyCells') toolbarCopy();
  if (a === 'pasteCells') pasteCells();
  if (a === 'workflow') workflowForm(id);
  if (a === 'placeButton') placeButton(id);
  if (a === 'removeFlow') removeWorkflow(id);
  if (a === 'home') showHome();
  if (a === 'recovery') manageRecovery();
  if (a === 'webmcp') studioMcp.settings();
  if (a === 'publishing') publishingForm();
  if (a === 'branding') brandingForm();
  if (a === 'background') backgroundForm(id);
  if (a === 'menu')
    menu(p.name, [
      ['new', 'New project', 'plus'],
      ['metadata', 'Project settings', 'edit'],
      ['publishing', 'Publishing & integration', 'upload'],
      ['branding', 'Branding & license', 'branding'],
      ['open', 'Open project JSON', 'open'],
      ['save', 'Download project JSON', 'save'],
      ['home', 'Home & templates', 'grid'],
      ['recovery', 'Local recovery', 'save'],
      ['about', 'About FormSpud', 'info'],
    ]);
  if (a === 'about')
    dialog(
      'FormSpud Studio',
      `<p>Version ${release} · Apache-2.0</p><details><summary>License notices</summary><pre>` +
        esc(encoded('licenses')) +
        '</pre></details>',
    );
  if (a === 'metadata')
    dialog(
      'Project settings',
      box('Project name', input('name', p.name, 'required maxlength="80"')) +
        box(
          'Data version',
          input('version', p.version, 'type="number" min="1" step="1" required'),
        ) +
        '<p class="hint">Increase before publishing breaking changes. Other data versions cannot be opened.</p>' +
        box('About / contact', `<textarea name="about" rows="5">${esc(p.about)}</textarea>`),
      'Save',
      (f) =>
        mutate(() => {
          p.name = String(f.get('name'));
          p.version = Number(f.get('version'));
          p.about = String(f.get('about'));
        }),
    );
  if (a === 'new')
    namedForm('New project', '', (v) => replaceProject(blank(v), 'new'), 'Create project');
  if (a === 'open') replaceProject(await readJSON(await pickFile()));
  if (a === 'save') {
    p.formspudVersion = release;
    download(p.name + '.formspud.json', JSON.stringify(p, null, 2));
    saved = JSON.stringify(p);
    notify('Project JSON download requested');
  }
  if (a === 'preview' || a === 'publish') {
    checkStructure(p);
    diag = inspect(p);
    if (diag.errors.length) {
      run('issues');
      return;
    }
    if (!p.pages.length || !p.pages.some((page) => page.slots.length))
      throw Error('Add a page with a slot first.');
    const d = fresh(p);
    validateDoc(p, d);
    const actual = calculate(p, d.instances);
    const errors = Object.values(actual.cells)
      .flatMap((rec) => Object.values(rec).map((c) => c.error))
      .filter(Boolean);
    errors.push(...actual.errors);
    if (errors.length) throw Error(errors.join(', '));
    if (a === 'publish') {
      reviewPublish(p);
      return;
    }
    studioMcp.stop();
    viewing = true;
    const r = $('#preview');
    r.hidden = false;
    root.hidden = true;
    player(
      r,
      p,
      d,
      () => {
        root.hidden = false;
        r.hidden = true;
        r.innerHTML = '';
        viewing = false;
      },
      reviewPublish,
    );
    return;
  }
  if (a === 'section') {
    section = id;
    selectAt(0, 0);
    render(true);
  }
  if (a === 'schema') {
    section = 'Schemas';
    sid = id;
    selectAt(0, 0);
    render(true);
  }
  if (a === 'newSchema') schemaForm(true);
  if (a === 'settings') schemaForm();
  if (a === 'schemaMenu')
    menu(s.name, [
      ['settings', 'Schema settings', 'edit'],
      ['duplicate', 'Duplicate schema', 'copy'],
      ['deleteSchema', 'Delete schema', 'trash'],
    ]);
  if (a === 'duplicate')
    namedForm('Duplicate schema', s.name + 'Copy', (name) =>
      mutate(() => {
        const n = structuredClone(s);
        n.id = uid();
        n.name = name;
        const ids = new Map<string, string>();
        for (const c of n.cells)
          if (c.id) {
            const id = uid();
            ids.set(c.id, id);
            c.id = id;
          }
        for (const c of n.cells)
          for (const r of Object.values(c.rules || {}))
            for (const ref of r.refs) if (!ref.schema && ref.cell) ref.cell = ids.get(ref.cell);
        p.schemas.push(n);
        sid = n.id;
      }),
    );
  if (a === 'deleteSchema' && confirm('Delete ' + s.name + '?')) {
    mutate(() => {
      p.schemas = p.schemas.filter((t) => t !== s);
      sid = p.schemas[0]?.id;
      selectAt(0, 0);
    });
  }
  if (a === 'newPage' || a === 'page')
    namedForm(id ? 'Rename page' : 'New page', byId(p.pages, id)?.name || '', (v) =>
      mutate(() => {
        if (id) byId(p.pages, id)!.name = v;
        else p.pages.push({ id: uid(), name: v, slots: [] });
      }),
    );
  if (a === 'slot') slotForm(id, extra);
  if (a === 'newVariable' || a === 'variable') variableForm(id);
  if (a === 'newCategory' || a === 'category') categoryForm(id);
  if (['remove', 'up', 'down'].includes(a))
    mutate(() => {
      const list: any[] = [p.pages, p.variables, p.categories, ...p.pages.map((a) => a.slots)].find(
        (list: any[]) => byId(list, id),
      )!;
      const i = list.findIndex((x) => x.id === id);
      if (a === 'remove') {
        if (confirm('Remove this item?')) list.splice(i, 1);
      } else {
        const j = i + (a === 'up' ? -1 : 1);
        if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      }
    });
  if (a === 'undo' || a === 'redo') {
    headerSelection = undefined;
    const from = a === 'undo' ? historyBack : historyForward,
      to = a === 'undo' ? historyForward : historyBack;
    if (!from.length) return;
    to.push(JSON.stringify(p));
    p = JSON.parse(from.pop()!);
    if (!active()) sid = p.schemas[0]?.id;
    diag = inspect(p);
    render();
  }
  if (a === 'fx') fxForm(id);
  if (a === 'activate')
    mutate(() => {
      const c = current();
      if (c.id) {
        c.label = c.rules?.value ? '' : String(c.value ?? '');
        for (const k of [
          'id',
          'name',
          'type',
          'value',
          'rules',
          'list',
          'fieldId',
          'calculationOnly',
          'invalidChoice',
          'enabled',
          'editable',
          'visible',
          'required',
          'message',
        ])
          delete (c as any)[k];
      } else activate(c);
    });
  if (a === 'toggle')
    mutate(() => {
      const c = current() as any;
      c[id] = id === 'required' || id === 'calculationOnly' ? !c[id] : c[id] === false;
    });
  if (a === 'style' || a === 'align' || a === 'color' || a === 'clearStyle')
    mutate(() => {
      const toggle = !(current() as any)[id];
      forRange((c) => {
        if (a === 'style') (c as any)[id] = toggle;
        if (a === 'align') c.align = id;
        if (a === 'color') c.color = id;
        if (a === 'clearStyle')
          for (const key of ['ink', 'color', 'bold', 'size', 'align', 'border', 'italic'])
            delete (c as any)[key];
      });
    });
  if (a === 'merge')
    mutate(() => {
      const r = range(),
        c = current();
      if (c.w || c.h) {
        delete c.w;
        delete c.h;
        end = { ...point };
        return;
      }
      if (r.w === 1 && r.h === 1) throw Error('Drag across adjacent cells before merging');
      const base = ensure(findCell(s, r.x, r.y) || { x: r.x, y: r.y });
      const others = new Set<Cell>();
      forRange((c) => {
        if (c !== base) {
          if (c.id || c.label || c.h || c.w) throw Error('Only the top left cell may contain data');
          others.add(c);
        }
      });
      s.cells = s.cells.filter((c) => !others.has(c));
      base.w = r.w;
      base.h = r.h;
      selectAt(r.x, r.y);
    });
  if (['zoom', 'in', 'out'].includes(a)) {
    zoom = a === 'zoom' ? 100 : clamp(zoom + (a === 'in' ? 10 : -10), 60, 160);
    render();
  }
  if (a === 'issues')
    dialog(
      'Project checks',
      diag.errors.map((err) => '<p>' + esc(err) + '</p>').join('') ||
        '<p>No formula or reference issues found.</p>',
    );
  if (a === 'guide')
    dialog(
      'Formula guide',
      `<p>Type <b>=</b> and click a cell or use the arrows. Move again to change that reference. Type an operator to start another. Enter applies and Escape cancels. F4 cycles A1, $A$1, A$1 and $A1.</p>
 <pre>=B4 * D4
=IF(B7="yes", B6, 0)
=ROUND(Length * Width, 2)
=SUM(Rooms.SqrFt)
=SUM(ALL(Rooms.Kitchen.SqrFt))
=HouseData.Type &lt;&gt; "Apartment"</pre>
 <p>Use a category for all matching instances. A direct schema reference needs exactly one instance.</p>
 <p><b>Functions</b></p><p>${engine({ functions: true }).sort().join(', ')}</p>
 <p><b>List options</b> · Choose ƒx beside Options and return a list, range or column. Use the current entry’s A1 to filter a table.</p>
 <pre>=IF(A1="x",ListA,ListB)
=FILTER(Rates.Material,Rates.Group=A1)
=UNIQUE(Rooms.RoomName)</pre>
 <p><b>Calculations</b> · Use Global for shared totals or Calculation only for a hidden field in each entry.</p>
 <pre>=MEDIAN(Rooms.SqrFt)
=CEILING(SqrFt/BoxCoverage,1)
=MINIFS(Rates.Price,Rates.Material,"Oak")</pre>
 <pre>=FirstName &amp; " " &amp; LastName
=SUM(A1:A10)
=SUM(Global.Expenses)
=SUMIF(Rooms.FlooringType,"Tile",Rooms.SqrFt)
=LOOKUP(Costs.Price,Costs.Material,Material,Costs.Grade,Grade)
=XLOOKUP(SKU,Costs.SKU,Costs.Price)
=INTERSECT(Rates,Method,Zone)
=Costs.Oak.Price</pre><p>LOOKUP takes the result column followed by search column and value pairs. Use rows for horizontal search. Each match must be unique. Use This.Price in a calculated column.</p><p>Text functions include CONCAT, TEXTJOIN, LEN, LEFT, RIGHT, UPPER, LOWER, TRIM and SUBSTITUTE.</p>
 <p>For validation and formatting, <b>Value</b> refers to this cell.</p><pre>=IF(Value &gt; 50, "#e1f3e9", "#ffffff")</pre>`,
    );
  if (a === 'help')
    dialog(
      'Working in FormSpud',
      `<p>Use the project name menu to start fresh or edit project settings. Save JSON downloads your editable project. Open it to continue later.</p>
 <p>Click a cell and type, or double-click to edit in the formula bar. Text starts as a label. Numbers and formulas create active cells. Drag to format or merge a range. Click or Shift-click headers to select rows or columns. Right-click to insert or delete. Drag edges to resize.</p><p>Use the pencil to assign a category. Create pages and add slots to place your forms, repeat collections and build charts.</p>
 <p>Workflows let a button collect selected answers for a file, an email draft or a webhook. Preview uses temporary data and never sends answers. Publish downloads an HTML app that works offline. Sending to a webhook requires a connection.</p><pre>Ctrl C    Copy cells (drag or Shift + arrows)
Ctrl V    Paste cells and adjust references
Ctrl S    Save project
Ctrl Z    Undo
Ctrl Y    Redo
F2        Edit value
Delete    Clear selection</pre>`,
    );
}
let dragging = false,
  block = false,
  lastClick = '',
  lastTime = 0;
root.onclick = (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el) run(el.dataset.act!);
};
function commit(el: HTMLInputElement) {
  const k = el.id === 'formula' ? 'value' : el.dataset.prop;
  if (el.dataset.entry && el.isConnected && el.defaultValue !== el.value) {
    try {
      updateEntries(el, [[el.value]]);
    } catch (err) {
      fail(err);
      render();
    }
    return;
  }
  if (!k || !el.isConnected) return;
  if (el.tagName === 'INPUT' && el.value === el.defaultValue) return;
  try {
    property(k, el.value);
  } catch (e) {
    fail(e);
    render();
  }
}
root.onchange = (e) => {
  const el = e.target as HTMLInputElement;
  if (!block) commit(el);
};
// Commit text edits before pointer actions so replacing the sheet never eats a click.
root.addEventListener(
  'pointerdown',
  (e) => {
    if (!(e.target as HTMLElement).closest('[data-xy]')) lastClick = '';
    const focused = document.activeElement as HTMLInputElement;
    if (
      focused === e.target ||
      focused?.tagName !== 'INPUT' ||
      !root.contains(focused) ||
      focused.type === 'color' ||
      focused.value === focused.defaultValue
    )
      return;
    const t = e.target as HTMLElement,
      b = t.closest<HTMLElement>('[data-act]'),
      td = t.closest<HTMLElement>('[data-xy]'),
      prop = t.closest<HTMLElement>('[data-prop]');
    block = true;
    commit(focused);
    block = false;
    if (t.dataset.entry) {
      e.preventDefault();
      $<HTMLInputElement>(`[data-entry="${t.dataset.entry}"]`)?.select();
    } else if (t.hasAttribute('data-row') || t.hasAttribute('data-col')) {
      e.preventDefault();
      selectHeader(t, e.shiftKey);
    } else if (td) {
      selectAt(...coords(td));
      render();
      $('.canvas').focus();
    } else if (b) {
      e.preventDefault();
      run(b.dataset.act!);
    } else if (prop) $(`[data-prop="${prop.dataset.prop}"]`)?.focus();
  },
  true,
);
function coords(t: HTMLElement) {
  return t.dataset.xy!.split(',').map(Number) as [number, number];
}
root.onmousedown = (e) => {
  const el = e.target as HTMLElement,
    td = el.closest<HTMLElement>('[data-xy]');
  if (el.dataset.resize) {
    e.preventDefault();
    const [axis, n] = el.dataset.resize.split(':'),
      x = axis === 'x',
      i = Number(n),
      s = active();
    const start = x ? e.clientX : e.clientY,
      v = (x ? s.widths[i] : s.heights[i]) || (x ? 112 : 34);
    document.onmouseup = (ev) => {
      document.onmouseup = null;
      mutate(() => {
        (x ? s.widths : s.heights)[i] = Math.round(
          clamp(
            v + (((x ? ev.clientX : ev.clientY) - start) * 100) / zoom,
            x ? 25 : 14,
            x ? 500 : 180,
          ),
        );
      });
    };
    return;
  }
  if (e.button === 0 && (el.hasAttribute('data-row') || el.hasAttribute('data-col'))) {
    e.preventDefault();
    selectHeader(el, e.shiftKey);
    return;
  }
  if (!td || e.button !== 0 || !td.isConnected) return;
  e.preventDefault();
  const [x, y] = coords(td);
  if (
    !headerSelection &&
    x === point.x &&
    y === point.y &&
    td.dataset.xy === lastClick &&
    performance.now() - lastTime < 350
  ) {
    lastClick = '';
    $<HTMLInputElement>('#formula').select();
    return;
  }
  lastTime = performance.now();
  lastClick = td.dataset.xy!;
  headerSelection = undefined;
  if (e.shiftKey) end = { x, y };
  else selectAt(x, y);
  dragging = true;
  highlight();
  $('.inspector').innerHTML = inspector(active(), current());
  const bar = $<HTMLInputElement>('#formula');
  bar.defaultValue = bar.value = formula(active(), current());
  $('.formula strong').textContent = addr(current());
  $('.canvas').focus({ preventScroll: true });
};
root.onmouseover = (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-xy]');
  if (t && dragging) {
    const [x, y] = coords(t);
    end = { x, y };
    highlight();
  }
};
document.addEventListener('mouseup', () => {
  if (dragging) {
    dragging = false;
    render();
    $('.canvas').focus({ preventScroll: true });
  }
});
root.addEventListener(
  'scroll',
  (e) => {
    const el = e.target as HTMLElement;
    if (!el.classList?.contains('canvas')) return;
    let changed = false;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80 && ny < 5000) {
      ny = Math.min(5000, ny + 40);
      changed = true;
    }
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 80 && nx < 256) {
      nx = Math.min(256, nx + 12);
      changed = true;
    }
    if (changed) {
      $('#grid').innerHTML = grid(active());
      highlight();
    }
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (root.hidden || viewing || $<HTMLDialogElement>('#dialog').open) return;
  const el = e.target as HTMLInputElement,
    mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (el.tagName === 'INPUT') commit(el);
    el.blur();
    run('save');
    return;
  }
  if (el.dataset.entry && (e.key === 'Enter' || e.key === 'Tab')) {
    e.preventDefault();
    const inputs = $$<HTMLInputElement>('[data-entry]');
    const [y, x] = el.dataset.entry.split(',').map(Number);
    const next =
      e.key === 'Tab'
        ? inputs[inputs.indexOf(el) + (e.shiftKey ? -1 : 1)]?.dataset.entry
        : `${y + (e.shiftKey ? -1 : 1)},${x}`;
    commit(el);
    (
      $<HTMLInputElement>(`[data-entry="${next}"]`) ||
      $<HTMLInputElement>(`[data-entry="${y},${x}"]`)
    )?.select();
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
    if (!mod && !e.altKey && !e.shiftKey && isFormula(el) && formulaKey(el, e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab' && isFormula(el)) {
      e.preventDefault();
      commit(el);
      selectAt(clamp(point.x + (e.shiftKey ? -1 : current().w || 1), 0, nx - 1), point.y);
      render();
      $('.canvas').focus({ preventScroll: true });
      $('.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if (e.key === 'Enter' && el.tagName === 'INPUT') {
      e.preventDefault();
      commit(el);
      if (el.isConnected) el.blur();
      $('.canvas')?.focus();
    }
    if (e.key === 'Escape') {
      el.value = el.defaultValue;
      el.blur();
      $('.canvas')?.focus();
    }
    return;
  }
  if (mod && ['z', 'y'].includes(e.key)) {
    e.preventDefault();
    run(e.key === 'y' || e.shiftKey ? 'redo' : 'undo');
    return;
  }
  if (!active() || !editingGrid() || el.tagName === 'BUTTON') return;
  if (e.key === 'Escape') {
    clearCopy();
    return;
  }
  const c = current();
  if (headerSelection && ['Backspace', 'Delete'].includes(e.key)) {
    e.preventDefault();
    run('axis:clear');
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key)) {
    e.preventDefault();
    headerSelection = undefined;
    const dx =
      e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)
        ? -1
        : e.key === 'ArrowRight' || e.key === 'Tab'
          ? c.w || 1
          : 0;
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' || e.key === 'Enter' ? c.h || 1 : 0;
    if (e.shiftKey && e.key.startsWith('Arrow')) {
      const t = findCell(active(), end.x, end.y);
      const x = clamp(end.x + (dx > 0 ? t?.w || 1 : dx), 0, nx - 1),
        y = clamp(end.y + (dy > 0 ? t?.h || 1 : dy), 0, ny - 1);
      const dest = findCell(active(), x, y);
      end = dest ? { x: dest.x, y: dest.y } : { x, y };
    } else selectAt(clamp(point.x + dx, 0, nx - 1), clamp(point.y + dy, 0, ny - 1));
    render();
    $(`[data-xy="${end.x},${end.y}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('.canvas').focus({ preventScroll: true });
  } else if (['Delete', 'Backspace'].includes(e.key)) {
    try {
      mutate(() => {
        const cells = new Set<Cell>();
        forRange((c) => cells.add(c));
        active().cells = active().cells.filter((c) => !cells.has(c));
      });
      $('.canvas').focus();
    } catch (err) {
      fail(err);
    }
  } else if (e.key === 'F2' || (!mod && !e.altKey && e.key.length === 1)) {
    const f = $<HTMLInputElement>('#formula');
    f.select();
    if (e.key !== 'F2') {
      e.preventDefault();
      f.value = e.key;
      f.setSelectionRange(1, 1);
    }
  }
});
window.addEventListener('beforeunload', (e) => {
  if (saved !== JSON.stringify(p)) {
    e.preventDefault();
    e.returnValue = true;
  }
});
startHome();
