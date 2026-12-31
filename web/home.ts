type Template = Item & {
  file: string;
  version: number;
  description: string;
  category: string;
  level: string;
  tags: string[];
  rows: string[][];
};
const bundled: { hosted: boolean; catalog: Template[]; projects: Record<string, Project> } = JSON.parse(
  utf.decode(decode(encoded('library'))),
);
let catalog = bundled.catalog,
  remote = false,
  offlineWarning = false,
  hasProject = false;
const launch = document.createElement('div');
launch.id = 'home';
root.before(launch);
let filter = '',
  query = '',
  level = '',
  openTask = 0;
Object.assign(paths, {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  play: 'M7 4l12 8-12 8Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  link: 'M9 15l6-6M8 9l-3 3a5 5 0 0 0 7 7l3-3M16 15l3-3a5 5 0 0 0-7-7L9 8',
});
async function asset(path: string, limit: number) {
  const result = await fetch('./examples/' + path, {
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-cache',
    signal: AbortSignal.timeout(9000),
  });
  if (!result.ok || !result.headers.get('content-type')?.includes('application/json'))
    throw Error('Unable to open template file.');
  const data = await result.blob();
  if (data.size > limit) throw Error('Template file too large.');
  return JSON.parse(await data.text());
}
function validCatalog(data: Template[]) {
  const ids = new Set<string>();
  if (!Array.isArray(data) || !data.length || data.length > 2000)
    throw Error('Invalid template catalog.');
  for (const t of data) {
    if (
      !t ||
      typeof t.id !== 'string' ||
      !/^[a-z0-9-]+$/.test(t.id) ||
      ids.has(t.id) ||
      typeof t.file !== 'string' ||
      !/^[a-z0-9-]+$/i.test(t.file) ||
      !Number.isInteger(t.version) ||
      ![t.name, t.category, t.level, t.description].every((v) => typeof v === 'string') ||
      !Array.isArray(t.tags) ||
      !t.tags.every((v) => typeof v === 'string') ||
      !Array.isArray(t.rows) ||
      !t.rows.every(
        (row) => Array.isArray(row) && row.length === 2 && row.every((v) => typeof v === 'string'),
      )
    )
      throw Error('Invalid template metadata.');
    ids.add(t.id);
  }
  return data;
}
async function loadTemplate(t: Template) {
  let data;
  try {
    if (remote) data = await asset(t.file + '.formspud.json', 16777216);
  } catch {
    if (!Object.hasOwn(bundled.projects, t.id) || byId(bundled.catalog, t.id)?.version !== t.version)
      throw Error('Could not load this template. Check your connection and try again.');
  }
  const next: Project = data === undefined ? structuredClone(bundled.projects[t.id]) : data;
  checkStructure(next);
  if (next.workflows?.some((w) => w.delivery.kind !== 'Download'))
    throw Error('Library templates must have local destinations.');
  const issue = inspect(next).errors[0];
  if (issue) throw Error(issue);
  return next;
}
function adopt(project: Project, t: Template) {
  const next = structuredClone(project);
  next.id = uid();
  next.version = 1;
  next.sourceTemplate = { id: t.id, version: t.version };
  replaceProject(next, 'template');
}
function enterEditor(recover: boolean) {
  openTask++;
  launch.hidden = true;
  launch.replaceChildren();
  root.hidden = false;
  hasProject = true;
  recoveryEnabled = recover;
  lastDraft = '';
  window.scrollTo(0, 0);
}
const repoLink = 'https://github.com/Hotrhodium/FormSpud';
function showHome() {
  root.hidden = true;
  launch.hidden = false;
  document.title = 'FormSpud · Build apps with spreadsheet skills';
  launch.innerHTML = `<header class="home-top"><div class="wrap"><div class="wordmark">${logo}FormSpud</div>
 <nav>${btn('templates', 'Templates')}${btn('learn', 'How it works')}<a class="repo" target="_blank" rel="noopener" href="${repoLink}">GitHub ↗</a></nav><div class="grow"></div>
 ${bundled.hosted ? `<a class="outline studio-download" download="FormSpud-Studio.html" href="./downloads/FormSpud-Studio.html">${icon('save')} Download Studio</a>` : btn('about', 'About FormSpud', 'info', 'quiet')}</div></header>
 <main>
 <section class="intro"><div class="wrap"><div class="pitch"><h1>Build apps with<br><em>spreadsheet skills.</em></h1>
 <p>Create forms and calculators, then share them as a single HTML file. No account or coding required.</p>
 <div class="start">${btn('new', 'New project', 'plus', 'primary')}${btn('open', 'Open project', 'open', 'outline')}</div>
 </div>${heroArt()}</div></section>
 <section id="library" class="wrap"><div id="resume"></div><header><h2>Template library</h2>
 <div class="search">${icon('search', 19)}<input type="search" aria-label="Search templates" placeholder="Search templates…" value="${esc(query)}"></div></header>
 <div class="filters"><div class="chips"></div><div class="grow"></div><select aria-label="Difficulty"><option value="">All levels</option>${choice(['Beginner', 'Intermediate', 'Advanced'], level)}</select></div>
 <div id="notice" role="status"></div><div class="cards"></div></section></main>
 <footer class="wrap"><span><a class="repo" href="${repoLink}" target="_blank" rel="noopener">FormSpud ${release} · GitHub ↗</a> · Apache 2.0</span>${btn('learn', 'How it works')}${btn('privacy', 'Privacy & local files')}${btn('about', 'Licenses')}</footer>`;
  $('.search input', launch).oninput = (e) => {
    query = (e.target as HTMLInputElement).value;
    showCards();
  };
  $('select', launch).onchange = (e) => {
    level = (e.target as HTMLSelectElement).value;
    showCards();
  };
  showFilters();
  showResume();
  window.scrollTo(0, 0);
}
function showFilters() {
  if (launch.hidden) return;
  $('.chips', launch).innerHTML = ['', ...new Set(catalog.map((t) => t.category))]
    .map(
      (c) =>
        `<button data-category="${esc(c)}" aria-pressed="${filter === c}">${esc(c || 'All templates')}</button>`,
    )
    .join('');
  $('#notice', launch).innerHTML = offlineWarning
    ? 'Showing built-in templates. The online catalog is unavailable. ' +
      btn('reload', 'Retry', '', 'add-link')
    : '';
  showCards();
}
function showCards() {
  const list = catalog.filter(
    (t) =>
      (!filter || t.category === filter) &&
      (!level || t.level === level) &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((q) =>
          [t.name, t.description, t.category, t.level, ...t.tags].join(' ').toLowerCase().includes(q),
        ),
  );
  $('.cards', launch).innerHTML =
    list
      .map(
        (
          t,
        ) => `<article class="template" data-template="${t.id}"><button class="cover" data-act="try:${t.id}" aria-label="Preview ${esc(t.name)}">${templateArt(t)}</button>
 <div class="summary"><header><h3>${esc(t.name)}</h3><small>${esc(t.level)}</small></header><p>${esc(t.description)}</p>
 <footer>${btn('try:' + t.id, 'Try it', 'play', 'outline')}<button data-act="use:${t.id}" class="use">Use template ${icon('arrow')}</button></footer></div></article>`,
      )
      .join('') ||
    `<div class="empty">No templates match these filters. ${btn('reset', 'Clear filters', '', 'add-link')}</div>`;
}
function tryTemplate(next: Project, t: Template) {
  const scroll = window.scrollY;
  const holder = $('#preview');
  const initial = fresh(next);
  validateDoc(next, initial);
  calculate(next, initial.instances);
  holder.innerHTML = `<div class="trial"><b>${esc(t.name)}</b>${btn('trialClose', 'Back to library', '', 'outline')}<div class="grow"></div>${bundled.hosted ? btn('templateLink', 'Copy link', 'link') : ''}${btn('templateJson', 'Project JSON', 'save')}${btn('templateApp', 'Download HTML', 'save')}${btn('templateUse', 'Use template', 'plus', 'primary')}</div><div id="trialPlayer"></div>`;
  const inner = $('#trialPlayer', holder);
  const close = () => {
    if (bundled.hosted && location.hash.startsWith('#try/'))
      history.replaceState(null, '', location.pathname + location.search);
    holder.hidden = true;
    holder.replaceChildren();
    launch.hidden = false;
    viewing = false;
    window.scrollTo(0, scroll);
  };
  player(inner, next, initial, close);
  viewing = true;
  launch.hidden = true;
  holder.hidden = false;
  window.scrollTo(0, 0);
  $('[data-act=trialClose]', holder).onclick = () => $('[data-act=back]', inner).click();
  $('[data-act=templateUse]', holder).onclick = () => {
    $('[data-act=back]', inner).click();
    adopt(next, t);
  };
  if (bundled.hosted)
    $('[data-act=templateLink]', holder).onclick = async () => {
      const link = location.href.split('#')[0] + '#try/' + t.id;
      try {
        await navigator.clipboard.writeText(link);
        notify('Template link copied');
      } catch {
        dialog('Template link', box('Copy this address', input('link', link, 'readonly')));
        $<HTMLInputElement>('dialog [name=link]').select();
      }
    };
  $('[data-act=templateJson]', holder).onclick = () =>
    download(t.name + '.formspud.json', JSON.stringify(next, null, 2));
  $('[data-act=templateApp]', holder).onclick = () => publish(next);
}
async function homeAction(action: string) {
  const token = ++openTask;
  const [a, id] = action.split(':');
  if (a === 'new' || a === 'open' || a === 'about') {
    await execute(action);
    return;
  }
  if (a === 'reload') return fetchCatalog();
  if (a === 'resume') {
    launch.hidden = true;
    launch.replaceChildren();
    root.hidden = false;
    render();
    return;
  }
  if (a === 'recover' && draft) replaceProject(draft, 'resume');
  if (a === 'discard' && confirm('Delete this device’s recovery draft?')) await storeDraft();
  if (a === 'reset') {
    query = filter = level = '';
    $<HTMLInputElement>('.search input', launch).value = '';
    $<HTMLSelectElement>('select', launch).value = '';
    showFilters();
  }
  if (a === 'templates') $('#library').scrollIntoView();
  if (a === 'learn')
    dialog(
      'How FormSpud works',
      `<p><b>1. Start from a template</b><br>Try a finished app, then choose Use template to get your own editable copy. Edits in the trial are temporary.</p>
 <p><b>2. Design your app</b><br>Pages organize forms. Each form is a schema. Type text for labels, numbers for inputs or = for a formula. Use Branding for colors and background pictures.</p>
 <p><b>3. Save and share</b><br>Save JSON downloads the editable project. Open it here to keep working. Publish creates an HTML file you can send to customers or host yourself.</p>${btn('close', 'Got it', 'check', 'primary')}`,
    );
  if (a === 'privacy')
    dialog(
      'Privacy & local files',
      '<p>Studio edits projects in your browser. Open reads a local project file and Save JSON downloads one. The hosted edition requests the catalog and selected templates from this site.</p><p>Optional recovery stores one draft in this browser. Shared computers may expose local data. Save your project before clearing browser storage.</p><p>Published apps can share selected answers through destinations configured by the author. Review the address and data before sending. Filled HTML includes the complete document.</p>',
    );
  if (a === 'try' || a === 'use') {
    const t = byId(catalog, id);
    if (!t) throw Error('Template unavailable.');
    const card = $('[data-template="' + t.id + '"]', launch);
    card?.setAttribute('aria-busy', 'true');
    try {
      const next = await loadTemplate(t);
      if (token !== openTask || launch.hidden) return;
      if (a === 'try') tryTemplate(next, t);
      else adopt(next, t);
    } finally {
      card?.removeAttribute('aria-busy');
    }
  }
}
launch.onclick = (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-category]');
  if (!b) return;
  if (b.dataset.category !== undefined) {
    filter = b.dataset.category;
    showFilters();
    return;
  }
  homeAction(b.dataset.act!).catch(fail);
};
async function fetchCatalog() {
  try {
    catalog = validCatalog(await asset('catalog.json', 2 * 1024 * 1024));
    remote = true;
    offlineWarning = false;
  } catch {
    offlineWarning = true;
  }
  showFilters();
}
async function startHome() {
  // Studio requires a secure context for project IDs. Preserve template links.
  if (bundled.hosted && location.protocol === 'http:' && !window.isSecureContext) {
    const secure = new URL(location.href);
    secure.protocol = 'https:';
    location.replace(secure.href);
    return;
  }
  p = blank('Untitled');
  diag = inspect(p);
  saved = JSON.stringify(p);
  showHome();
  readDraft();
  if (bundled.hosted) await fetchCatalog();
  const match = /^#try\/([a-z0-9-]+)$/.exec(location.hash);
  if (match && !launch.hidden && !openTask) homeAction('try:' + match[1]).catch(fail);
}

// Recovery is explicitly enabled per project. Never put customer documents
// or the contents of trial sessions in the draft database.
let draft: Project | undefined,
  recoveryEnabled = false,
  lastDraft = '';
let db: Promise<IDBDatabase> | undefined;
function draftDB() {
  return (db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('formspud-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recovery');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error('Browser storage unavailable.'));
  }));
}
async function readDraft() {
  try {
    const database = await draftDB();
    const req = database.transaction('recovery').objectStore('recovery').get('draft');
    req.onsuccess = () => {
      draft = req.result;
      showResume();
    };
  } catch {
    /* Storage can be disabled, including when opening local files. */
  }
}
function showResume() {
  if (launch.hidden || !$('#resume', launch)) return;
  const row = (title: string, action: string, more = '') =>
    `<div class="resume"><b>${esc(title)}</b><div class="grow"></div>${more}${btn(action, 'Resume', 'arrow', 'outline')}</div>`;
  $('#resume', launch).innerHTML =
    (hasProject ? row('Continue editing · ' + p.name, 'resume') : '') +
    (draft && (!hasProject || !recoveryEnabled)
      ? row(
          'Recovery draft on this device · ' + draft.name,
          'recover',
          btn('discard', 'Discard', '', 'quiet'),
        )
      : '');
}
async function storeDraft(next?: Project) {
  try {
    const database = await draftDB();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('recovery', 'readwrite'),
        store = tx.objectStore('recovery');
      if (next) store.put(next, 'draft');
      else store.delete('draft');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(Error('Draft unavailable.'));
    });
    draft = next;
    showResume();
  } catch {
    recoveryEnabled = false;
    notify('Could not update the local draft. Save JSON to keep your work.');
  }
}
function updateRecovery() {
  if (!recoveryEnabled) return;
  const data = JSON.stringify(p);
  if (data === lastDraft) return;
  lastDraft = data;
  storeDraft(JSON.parse(data));
}
function manageRecovery() {
  dialog(
    'Local recovery',
    `<p>Keep one recovery draft in this browser. Anyone using this browser profile may see your data. Download your project regularly with Save JSON.</p>
 <p>${recoveryEnabled ? 'Turning off recovery also removes this draft.' : draft ? 'This will replace the draft for ' + esc(draft.name) + '.' : 'Recovery is off. Turn it on for this project only.'}</p>`,
    recoveryEnabled ? 'Turn off & delete' : 'Enable recovery',
    () => {
      recoveryEnabled = !recoveryEnabled;
      lastDraft = '';
      if (recoveryEnabled) updateRecovery();
      else storeDraft();
    },
  );
}

// Original vector artwork. Keep the home page usable in a single offline file.
function heroArt() {
  return `<svg class="hero-art" viewBox="0 0 510 295" aria-hidden="true" fill="none">
 <defs><pattern id="checks" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" stroke="#bed6c9" stroke-width="1.2"/></pattern>
 <radialGradient id="fade"><stop offset=".45" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
 <mask id="gridFade"><ellipse cx="254" cy="148" rx="258" ry="150" fill="url(#fade)"/></mask></defs>
 <path d="M0 0H510V295H0Z" mask="url(#gridFade)" fill="url(#checks)"/>
 <g stroke="#214938" stroke-linejoin="round" stroke-linecap="round">
 <g transform="rotate(-9 188 125)" stroke-width="2.6">
 <rect x="84" y="40" width="215" height="161" rx="12" fill="#bcd7b0"/>
 <rect x="78" y="33" width="215" height="161" rx="12" fill="#fffef9"/>
 <path d="M78 66V45q0-12 12-12h191q12 0 12 12v21z" fill="#247152"/>
 <path d="M79 67h213v25H79zM79 92h30v101H90q-11 0-11-11z" stroke="none" fill="#e3f1df"/>
 <path d="M110 66v127m61-127v127m61-127v127M79 92h213M79 117h213M79 142h213M79 167h213" stroke="#9dbbad" stroke-width="1.3"/>
 <path d="M110 92h61v25h-61Z" fill="#b7e4bf" stroke="#22734c" stroke-width="2"/>
 <path d="M168 114h6v6h-6Z" fill="#22734c" stroke="none"/>
 <g stroke="none" fill="#fff7df"><circle cx="96" cy="49" r="3.5"/><circle cx="108" cy="49" r="3.5"/><circle cx="120" cy="49" r="3.5"/></g>
 <path d="M121 131h32m-32 24h21m43-50h31" stroke="#92b0a1" stroke-width="4"/>
 </g>
 <g transform="rotate(6 319 170)" stroke-width="2.7">
 <rect x="223" y="108" width="207" height="148" rx="13" fill="#bedbb8"/>
 <rect x="218" y="101" width="207" height="148" rx="13" fill="white"/>
 <path d="M218 132v-18q0-13 13-13h181q13 0 13 13v18z" fill="#ffda89"/>
 <path d="M238 117h48" stroke-width="5"/><path d="M392 117h14" stroke-width="3"/>
 <path d="M242 151h38m-38 12h57" stroke="#a7c2b4" stroke-width="5"/>
 <path d="M241 185h57v17h-57z" fill="#dceee2" stroke="#abc6b5" stroke-width="1.3"/>
 <path d="M241 218h56" stroke="#287356" stroke-width="10"/>
 <path d="M320 222v-32h17v32z" fill="#ffcb61"/><path d="M346 222v-52h17v52z" fill="#85bc72"/><path d="M372 222v-72h17v72z" fill="#39916b"/>
 </g>
 <path d="M324 43c50-17 76 0 74 37m-14-13 14 15 11-18" stroke-width="3"/>
 <path d="M46 98v15m-7-8h14M455 179v16m-8-8h16M312 265v14m-7-7h14" stroke-width="3"/>
 <path d="M435 46q1 16 15 17-14 2-15 17-2-15-15-17 13-1 15-17zM62 195q1 11 11 12-10 1-11 12-1-11-11-12 10-1 11-12Z" stroke-width="2" fill="#ffd076"/>
 <ellipse cx="165" cy="257" rx="75" ry="9" stroke="none" fill="#d3e7d4"/>
 <g transform="translate(99 130) rotate(-5 60 65) scale(2.85)">${logo.slice(logo.indexOf('<g'), logo.lastIndexOf('</svg>')).replace('2.15', '1.3')}</g>
 <path d="M190 214q14 4 29-12" stroke-width="3.4"/><path d="M112 211q-14 6-21-5" stroke-width="3.4"/>
 <g transform="rotate(26 223 191)" stroke-width="2.4"><path d="M216 146h14v72l-7 17-7-17z" fill="#ffcb5d"/><path d="M216 153v-8q7-7 14 0v8Z" fill="#f99068"/><path d="M216 218h14l-7 17z" fill="#ffefce"/><path d="M221 230h4" stroke-width="4"/></g>
 </g></svg>`;
}
const drawings: Record<string, string> = {
  'house-estimator':
    'M10 39L49 8l39 31-5 6-34-26-34 26z M21 41v40h56V41L49 19z M31 81V53h15v28 M56 49h12v13H56z M65 19V9h10v18',
  'visitor-survey':
    'M18 14h60v72H18z M35 9h25v12H35z M28 36l4 4 9-11M49 35h18M28 55l4 4 9-11M49 54h18M28 73h10M49 73h18',
  invoice: 'M19 9h58v77l-10-7-10 7-10-7-10 7-10-7-8 7Z M29 24h17 M29 38h38M29 50h38M48 66h19',
  paint: 'M15 12h62v24H15zM77 22h11v22L46 52v9M40 61h12v25H40zM24 36v17q5 8 10 0V36',
  budget: 'M44 9a38 38 0 1 0 38 42H44z M52 6v37h37Q85 10 52 6zM44 51L20 76',
  inspection: 'M15 9h61v78H15zM27 25h33m-33 14h23m-23 14h16M43 70l10 10 31-35-7-7-24 27-5-4z',
  quote:
    'M13 36l24-24 14 14-24 24zM33 43l42 42 9-9-42-42zM59 33l18-18 8 8-18 18M47 60L23 84l-10-10 24-24',
  tip: 'M10 39h58v15q0 27-29 27T10 54zM69 44q30-10 13 14l-16 6M28 30q10-5 0-13M46 30q10-5 0-13M9 82h73',
  event: 'M11 18h74v64H11zM11 34h74M28 10v16M67 10v16M32 55l10 10 21-22',
  inventory: 'M10 26l37-17 38 17v45L48 87 10 71ZM10 26l38 17 37-17M48 43v44M29 17l37 17v17',
  'road-trip': 'M9 51l12-26h54l12 26v21H9zM9 50h78M21 72v10h9V72M66 72v10h9V72M19 61h11M66 61h11',
  converter: 'M10 64L65 9l22 22-55 55zM21 53l9 9M32 42l6 6M43 31l9 9M54 20l6 6',
};
function templateArt(t: Template) {
  const palette = ['mint', 'peach', 'sky', 'butter', 'sky', 'rose'][catalog.indexOf(t) % 6];
  return `<div aria-hidden="true" class="sample-art ${palette}"><svg viewBox="0 0 96 96" width="90" height="90" fill="var(--art)" stroke="#233f37" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="${Object.hasOwn(drawings, t.id) ? drawings[t.id] : drawings.invoice}"/></svg><div class="mini-sheet">${t.rows
    .slice(0, 3)
    .map(([name, value]) => `<div><span>${esc(name)}</span><b>${esc(value)}</b></div>`)
    .join('')}</div></div>`;
}
