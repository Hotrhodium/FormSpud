Object.assign(paths, {
  horizontal: 'M3 3v18M6 5h14v2H6zM6 11h8v2H6zM6 17h11v2H6z',
  vertical: 'M3 21h18M5 18V9h2v9zM11 18V3h2v15zM17 18V6h2v12z',
  line: 'M3 3v18h18M6 15l5-7 4 4 6-8',
  pie: 'M10 3a9 9 0 1 0 11 11H10zM13 2v9h9a9 9 0 0 0-9-9Z',
  donut: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10',
});
function readChart(f: FormData) {
  const text = (k: string) => String(f.get(k) || '').trim();
  const chart: ChartOptions = {
    type: text('chartType') as ChartOptions['type'],
    aggregate: text('aggregate') as ChartOptions['aggregate'],
    order: text('order') as ChartOptions['order'],
    values: f.has('values'),
    percentages: f.has('percentages'),
    legend: f.has('legend'),
    colors: f.getAll('chartColor').map(String),
    background: f.has('transparent') ? 'transparent' : text('background'),
    xTitle: text('xTitle') || undefined,
    yTitle: text('yTitle') || undefined,
    width: Number(text('chartWidth')) || undefined,
    height: Number(text('chartHeight')) || undefined,
  };
  return { by: text('by'), metric: chart.aggregate === 'count' ? undefined : text('metric'), chart };
}
function chartEditor(old?: Slot) {
  const root = $('#slotfields'),
    form = $<HTMLFormElement>('#dialog form');
  const c = old?.kind === 'Chart' ? old.chart : undefined;
  const menu = (items: Record<string, string>, id?: string) =>
    options(
      Object.entries(items).map(([id, name]) => ({ id, name })),
      id,
    );
  const group = (label: string, items: Item[]) =>
    items.length ? `<optgroup label="${label}">${options(items, old?.target)}</optgroup>` : '';
  const collections = p.pages.flatMap((page) =>
    page.slots.flatMap((slot, index) =>
      slot.kind === 'Collection' && slot.id !== old?.id
        ? [
            {
              id: slot.id,
              name:
                page.name +
                ' · ' +
                (slot.title || byId(p.categories, slot.target)?.name || 'Collection') +
                ' (#' +
                (index + 1) +
                ')',
            },
          ]
        : [],
    ),
  );
  const sources =
    group('Categories · all pages', p.categories) +
    group('Collections · one slot', collections) +
    group(
      'Schemas · all pages',
      p.schemas.filter((s) => s.cells.some((c) => c.id)),
    );
  const toggle = (key: string, label: string, checked = true) =>
    `<label><input type="checkbox" name="${key}" ${checked ? 'checked' : ''}> ${label}</label>`;
  const colors = c?.colors || chartPalettes.Orchard;
  const palette =
    Object.entries(chartPalettes).find(([, list]) => list.join() === colors.join())?.[0] || 'Custom';
  root.innerHTML = `<div class="chart-editor">
  <div>
  ${box('Title', input('title', old?.title, 'placeholder="Breakdown"'))}
  <fieldset class="slot-alignment chart-picker"><legend>Chart type</legend>${Object.entries(chartTypes)
    .map(
      ([id, name]) =>
        `<label><input type="radio" name="chartType" value="${id}" ${(c?.type || 'horizontal') === id ? 'checked' : ''}><span>${icon(id, 22)}${name.replace(' bar', '')}</span></label>`,
    )
    .join('')}</fieldset>
  ${box('Data source', `<select name="target">${sources}</select>`)}
  <div class="chart-pair">${box('Group by', '<select name="by"></select>')}${box('Sort by', `<select name="order">${menu(chartOrders, c?.order)}</select>`)}
  ${box('Calculation', `<select name="aggregate">${menu(chartAggregates, c?.aggregate)}</select>`)}${box('Value', '<select name="metric"></select>')}</div>
  <div class="chart-toggles">${toggle('values', 'Values', c?.values)}${toggle('percentages', 'Percentages', c?.percentages)}${toggle('legend', 'Legend', c?.legend)}</div>
  <div class="chart-pair">${box('Palette', `<select name="palette">${choice([...Object.keys(chartPalettes), 'Custom'], palette)}</select>`)}
  <div class="field"><span>Colors</span><span class="chart-colors">${colors.map((v, i) => input('chartColor', v, `type="color" aria-label="Color ${i + 1}"`)).join('')}</span></div></div>
  <details class="chart-style"><summary>Titles, size and background</summary>
  <div class="chart-pair">
  ${box('Horizontal axis', input('xTitle', c?.xTitle, 'maxlength="100"'))}
  ${box('Vertical axis', input('yTitle', c?.yTitle, 'maxlength="100"'))}
  ${box('Max width (px)', input('chartWidth', c?.width, 'type="number" min="240" max="2400" placeholder="Auto"'))}
  ${box('Plot height (px)', input('chartHeight', c?.height, 'type="number" min="140" max="800" placeholder="240"'))}
  ${box('Background', input('background', color(c?.background, '#ffffff'), 'type="color"'))}
  ${toggle('transparent', 'Transparent', c?.background === 'transparent')}</div>
  </details>
  </div>
  <aside><header><b>Preview</b><small></small></header><div class="chart-sample"></div><p class="hint"></p></aside>
  </div>`;
  const field = (key: string) => $<HTMLSelectElement>(`[name="${key}"]`, root);
  const inputs = $$<HTMLInputElement>('[name=chartColor]', root);
  function fields() {
    const list = chartSource(p, field('target').value)?.fields || [];
    const metrics = list.filter(numericField);
    field('by').innerHTML = options(
      list,
      byId(list, old?.by)?.id || list.find((f) => !numericField(f))?.id,
    );
    field('metric').innerHTML = options(metrics, old?.metric);
    if (!metrics.length) field('aggregate').value = 'count';
    for (const option of Array.from(field('aggregate').options))
      option.disabled = !metrics.length && option.value !== 'count';
  }
  const doc = fresh(p);
  let results: Results | undefined;
  try {
    results = calculate(p, doc.instances);
  } catch {
    /* Invalid formulas can be repaired after editing the chart. */
  }
  function preview() {
    const f = new FormData(form);
    const slot: Slot = {
      id: 'preview',
      kind: 'Chart',
      target: field('target').value,
      title: field('title').value,
      ...readChart(f),
    };
    const c = slot.chart!,
      radial = c.type === 'pie' || c.type === 'donut';
    field('metric').closest('label')!.hidden = c.aggregate === 'count';
    field('legend').closest('label')!.hidden = !radial;
    for (const key of ['values', 'percentages'])
      field(key).closest('label')!.hidden = (key === 'percentages' && !radial) || (radial && !c.legend);
    for (const key of ['xTitle', 'yTitle']) field(key).closest('label')!.hidden = radial;
    field('chartHeight').disabled = c.type === 'horizontal';
    field('chartHeight').closest('label')!.hidden = c.type === 'horizontal';
    field('background').closest('label')!.hidden = f.has('transparent');
    const source = chartSource(p, slot.target);
    const sample = $('.chart-sample', root);
    const points =
      source && results && validChartSource(p, slot, source)
        ? chartPoints(p, doc, results, slot, source)
        : [];
    $('aside small', root).textContent = points.length ? 'Starting entries' : 'Sample data';
    const demo = ['A', 'B', 'C', 'D'].map((label, i) => ({ label, value: [18, 36, 24, 42][i] }));
    sample.style.maxWidth = c.width ? clamp(c.width, 240, 2400) + 'px' : '';
    c.height = clamp(c.height || 240, 140, 800);
    sample.innerHTML = renderChart(
      slot,
      points.length ? points : orderPoints(demo, c.order),
      source && byId(source.fields, slot.metric),
    );
    $('aside p', root).textContent = !source?.fields.length
      ? 'Add a schema with active cells or a category with fields first.'
      : !points.length
        ? 'Sample values only. The published chart uses entries from your form.'
        : radial
          ? 'Slices show each group’s share of the total.'
          : c.type === 'line'
            ? 'Points use equal spacing. Sort by label for dates.'
            : 'Each bar represents one group.';
  }
  $('.chart-editor', root).oninput = (e) => {
    const el = e.target as HTMLInputElement;
    if (el.name === 'target') fields();
    if (el.name === 'palette' && el.value !== 'Custom') {
      const colors = chartPalettes[el.value as keyof typeof chartPalettes];
      inputs.forEach((input, i) => (input.value = colors[i]));
    }
    if (el.name === 'chartColor') field('palette').value = 'Custom';
    preview();
  };
  fields();
  preview();
}
