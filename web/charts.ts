// Chart slots without options are the original category-wide horizontal sums.
const chartTypes = {
  horizontal: 'Horizontal bar',
  vertical: 'Vertical bar',
  line: 'Line',
  pie: 'Pie',
  donut: 'Donut',
};
const chartAggregates = {
  sum: 'Sum',
  count: 'Count entries',
  average: 'Average',
  min: 'Minimum',
  max: 'Maximum',
};
const chartOrders = {
  original: 'Entry order',
  label: 'Label ↑ / oldest first',
  ascending: 'Value · low to high',
  descending: 'Value · high to low',
};
const chartPalettes = {
  Orchard: ['#26825f', '#ecac36', '#4379bd', '#d56c58', '#8864ae', '#49aaaa'],
  Ocean: ['#165b82', '#30a6b0', '#76caaa', '#526cc1', '#77b8dc', '#294663'],
  Sunset: ['#b44251', '#f68a54', '#ecbe4b', '#7c468c', '#d4658e', '#88374b'],
  Ink: ['#304354', '#607587', '#8eacbd', '#47576c', '#6f8ea4', '#bed0d9'],
};
type ChartOptions = {
  type: keyof typeof chartTypes;
  aggregate: keyof typeof chartAggregates;
  order: keyof typeof chartOrders;
  colors?: string[];
  values?: boolean;
  percentages?: boolean;
  legend?: boolean;
  xTitle?: string;
  yTitle?: string;
  width?: number;
  height?: number;
  background?: string;
};
type ChartPoint = { label: string; value: number };
type ChartSource = Item & { fields: Field[]; categoryId?: string; collectionId?: string };
function validChartOptions(c: ChartOptions) {
  const size = (n: number | undefined, min: number, max: number) =>
    n === undefined || (Number.isInteger(n) && n >= min && n <= max);
  return (
    c &&
    typeof c === 'object' &&
    typeof c.type === 'string' &&
    Object.hasOwn(chartTypes, c.type) &&
    typeof c.aggregate === 'string' &&
    Object.hasOwn(chartAggregates, c.aggregate) &&
    typeof c.order === 'string' &&
    Object.hasOwn(chartOrders, c.order) &&
    (c.colors === undefined ||
      (Array.isArray(c.colors) &&
        c.colors.length === 6 &&
        c.colors.every((v) => typeof v === 'string' && color(v)))) &&
    [c.values, c.percentages, c.legend].every((v) => v === undefined || typeof v === 'boolean') &&
    [c.xTitle, c.yTitle].every((v) => v === undefined || (typeof v === 'string' && v.length <= 100)) &&
    size(c.width, 240, 2400) &&
    size(c.height, 140, 800) &&
    (c.background === undefined ||
      c.background === 'transparent' ||
      (typeof c.background === 'string' && !!color(c.background)))
  );
}
function schemaFields(schema: Schema): Field[] {
  return schema.cells.flatMap((c) =>
    c.id ? [{ id: c.id, name: c.name || addr(c), type: c.type || 'Text' }] : [],
  );
}
// IDs are globally unique. A collection narrows its category to one placement,
// while a schema exposes all its active cells, including calculated cells.
function chartSource(p: Project, target?: string): ChartSource | undefined {
  const schema = byId(p.schemas, target);
  if (schema) return { id: schema.id, name: schema.name, fields: schemaFields(schema) };
  const category = byId(p.categories, target);
  if (category) return { ...category, categoryId: category.id };
  for (const page of p.pages) {
    const collection = byId(page.slots, target);
    if (collection?.kind !== 'Collection') continue;
    const group = byId(p.categories, collection.target);
    if (group)
      return {
        id: collection.id,
        name: collection.title || group.name,
        fields: group.fields,
        categoryId: group.id,
        collectionId: collection.id,
      };
  }
}
function numericField(f: Field) {
  return f.type === 'Number' || f.type === 'Currency';
}
function validChartSource(p: Project, slot: Slot, source = chartSource(p, slot.target)) {
  return (
    !!source &&
    !!byId(source.fields, slot.by) &&
    (slot.chart?.aggregate === 'count' ||
      source.fields.some((f) => f.id === slot.metric && numericField(f)))
  );
}
function chartPoints(p: Project, d: Doc, r: Results, slot: Slot, source: ChartSource) {
  const aggregate = slot.chart?.aggregate || 'sum';
  const groups = new Map<string, { n: number; total: number; min: number; max: number }>();
  for (const i of d.instances) {
    if (source.collectionId && source.collectionId !== i.slotId) continue;
    const s = byId(p.schemas, i.schemaId);
    if (!s || (source.categoryId ? s.categoryId !== source.categoryId : s.id !== source.id)) continue;
    const cell = (field?: string) => {
      const id = source.categoryId ? s.cells.find((c) => c.fieldId === field)?.id : field;
      return id ? r.cells[i.id]?.[id] : undefined;
    };
    const key = cell(slot.by),
      metric = cell(slot.metric);
    if (key?.error) continue;
    const label = String(key?.value ?? '') || 'Other';
    const v = aggregate === 'count' ? 1 : metric?.value;
    if (aggregate !== 'count' && (metric?.error || v === '' || v == null || !Number.isFinite(Number(v))))
      continue;
    const value = Number(v);
    const g = groups.get(label) || { n: 0, total: 0, min: value, max: value };
    g.n++;
    g.total += value;
    g.min = Math.min(g.min, value);
    g.max = Math.max(g.max, value);
    groups.set(label, g);
  }
  const points = Array.from(groups, ([label, g]) => ({
    label,
    value:
      aggregate === 'average'
        ? g.total / g.n
        : aggregate === 'min'
          ? g.min
          : aggregate === 'max'
            ? g.max
            : g.total,
  }));
  return orderPoints(points, slot.chart?.order);
}
function orderPoints(points: ChartPoint[], order?: ChartOptions['order']) {
  switch (order) {
    case 'label': {
      const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
      points.sort((a, b) => collator.compare(a.label, b.label));
      break;
    }
    case 'ascending':
      points.sort((a, b) => a.value - b.value);
      break;
    case 'descending':
      points.sort((a, b) => b.value - a.value);
      break;
  }
  return points;
}
function chart(p: Project, d: Doc, r: Results, slot: Slot) {
  const source = chartSource(p, slot.target);
  if (!source || !validChartSource(p, slot, source)) return '<p>Choose a chart source and fields.</p>';
  return renderChart(
    slot,
    chartPoints(p, d, r, slot, source),
    slot.chart?.aggregate === 'count' ? undefined : byId(source.fields, slot.metric),
  );
}
function renderChart(slot: Slot, points: ChartPoint[], metric?: Field) {
  const c = slot.chart || { type: 'horizontal', aggregate: 'sum', order: 'original' };
  const radial = c.type === 'pie' || c.type === 'donut';
  const title = slot.title || 'Breakdown';
  const colors = c.colors || (slot.chart ? chartPalettes.Orchard : ['#32966c', '#efbb47']);
  const fill = (i: number) => color(colors[i % colors.length], '#26825f');
  const format = (v: number) => display({ type: metric?.type }, v);
  const total = points.reduce((s, p) => s + p.value, 0);
  const percent = (v: number) =>
    (v / total).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 1 });
  const height = c.height || 240;
  const bg = c.background === 'transparent' ? 'transparent' : color(c.background, '#ffffff');
  const style = `background:${bg};color:${bg === 'transparent' ? 'var(--on-background, #14231c)' : foreground(bg)}`;
  const wrap = (content: string) =>
    `<section class="card chart" data-chart="${esc(slot.id)}" data-chart-type="${c.type}" style="${style}"><h3>${esc(title)}</h3>${content}</section>`;
  const values = points.map((p) => p.value);
  const lo = Math.min(0, ...values),
    hi = Math.max(0, ...values);
  if (!points.length) return wrap('<p>No records yet.</p>');
  if (!Number.isFinite(hi - lo) || (radial && !Number.isFinite(total)))
    return wrap('<p>Values are too large to plot.</p>');
  const span = hi - lo || 1;
  const pos = (v: number) => 100 * ((v - lo) / span);
  const zero = pos(0);
  const data = `<details class="chart-data"><summary>View data</summary><table><caption>${esc(title)}</caption><thead><tr><th>Group</th><th>${chartAggregates[c.aggregate]}${metric ? ' · ' + esc(metric.name) : ''}</th></tr></thead><tbody>${points.map(({ label, value }) => `<tr><th scope="row">${esc(label)}</th><td>${format(value)}</td></tr>`).join('')}</tbody></table></details>`;
  const caption = ({ label, value }: ChartPoint) =>
    esc(label + ' · ' + format(value) + (radial ? ' · ' + percent(value) : ''));
  const role = `role="img" aria-label="${esc(title)} · ${chartTypes[c.type]}"`;
  if (radial) {
    if (lo < 0)
      return wrap(
        '<p>Pie and donut charts need nonnegative values. Use a bar or line chart to show negative values.</p>' +
          data,
      );
    if (!total) return wrap('<p>Add a positive value to show proportions.</p>' + data);
    let sum = 0;
    const xy = (fraction: number, radius = 49) =>
      `${50 + radius * Math.sin(fraction * 2 * Math.PI)} ${50 - radius * Math.cos(fraction * 2 * Math.PI)}`;
    const sectors = points
      .map((point, i) => {
        if (!point.value) return '';
        const start = sum / total;
        sum += point.value;
        const end = sum / total,
          large = point.value > total / 2 ? 1 : 0,
          donut = c.type === 'donut';
        const shape =
          point.value === total
            ? 'M50 1A49 49 0 1 1 50 99A49 49 0 1 1 50 1Z' +
              (donut ? 'M50 19A31 31 0 1 0 50 81A31 31 0 1 0 50 19Z' : '')
            : `M${xy(start)}A49 49 0 ${large} 1 ${xy(end)}` +
              (donut ? `L${xy(end, 31)}A31 31 0 ${large} 0 ${xy(start, 31)}Z` : 'L50 50Z');
        return `<path fill="${fill(i)}" fill-rule="evenodd" d="${shape}"><title>${caption(point)}</title></path>`;
      })
      .join('');
    const centerLabel = ['sum', 'count'].includes(c.aggregate) ? 'Total' : 'Sum of groups';
    const center =
      c.type === 'donut'
        ? `<div class="chart-center"><span>${centerLabel}</span><b>${format(total)}</b></div>`
        : '';
    const legend =
      c.legend === false
        ? ''
        : `<ul>${points.map(({ label, value }, i) => `<li><i style="background:${fill(i)}"></i><span>${esc(label)}</span>${c.values === false ? '' : `<b>${format(value)}</b>`}${c.percentages === false ? '' : `<small>${percent(value)}</small>`}</li>`).join('')}</ul>`;
    return wrap(
      `<div class="chart-radial"><div style="width:${height}px"><svg ${role} viewBox="0 0 100 100">${sectors}</svg>${center}</div>${legend}</div>` +
        data,
    );
  }
  const axes = (body: string) =>
    `<div class="chart-axes">${c.yTitle ? `<b>${esc(c.yTitle)}</b>` : ''}<div>${body}${c.xTitle ? `<strong>${esc(c.xTitle)}</strong>` : ''}</div></div>`;
  if (c.type === 'horizontal') {
    const bars = points
      .map((point, i) => {
        const x = pos(point.value);
        return `<div class="barrow"><span>${esc(point.label)}</span><svg height="20" width="100%"><title>${caption(point)}</title><rect x="${Math.min(x, zero)}%" width="${Math.abs(x - zero)}%" height="100%" rx="3" fill="${fill(i)}"/>${lo < 0 ? `<line x1="${zero}%" x2="${zero}%" y2="100%" stroke="currentColor"/>` : ''}</svg>${c.values === false ? '' : `<b>${format(point.value)}</b>`}</div>`;
      })
      .join('');
    return wrap(axes(`<div class="chart-bars" ${role}>${bars}</div>`) + data);
  }
  const line = c.type === 'line';
  const x = (i: number) => (100 * (i + 0.5)) / points.length;
  const y = (v: number) => 100 - pos(v);
  const ticks = Array.from(
    { length: 5 },
    (_, i) =>
      `<span style="top:${i * 25}%">${(lo + span * ((4 - i) / 4)).toLocaleString('en-US', { maximumSignificantDigits: 5, notation: 'compact' })}</span>`,
  ).join('');
  const trace = line
    ? `<svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline fill="none" stroke="${fill(0)}" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" points="${points.map((p, i) => x(i) + ',' + y(p.value)).join(' ')}"/></svg>`
    : '';
  const marks = points
    .map((point, i) => {
      const top = y(point.value);
      const mark = line
        ? `<circle cx="50%" cy="${top}%" r="5" stroke="white" stroke-width="2" fill="${fill(0)}"/>`
        : `<rect x="21%" y="${Math.min(top, y(0))}%" width="58%" height="${Math.abs(top - y(0))}%" rx="3" fill="${fill(i)}"/>`;
      return `<div class="chart-mark" title="${caption(point)}"><svg width="100%" height="100%">${mark}</svg>${c.values === false ? '' : `<b class="${point.value < 0 ? 'negative' : ''}" style="top:${top}%">${format(point.value)}</b>`}<span>${esc(point.label)}</span></div>`;
    })
    .join('');
  return wrap(
    axes(
      `<div class="chart-scroll"><div ${role} style="min-width:${points.length * 90 + 65}px"><div class="chart-plot" style="height:${height}px">${ticks}<i style="top:${y(0)}%"></i>${trace}${marks}</div></div></div>`,
    ) + data,
  );
}
