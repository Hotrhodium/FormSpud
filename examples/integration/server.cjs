// Local teaching example for BookROI.formspud.json. Loopback only. No production accounts.
const http = require('node:http');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const project = require('./BookROI.formspud.json');
const [summary, books] = project.pages[0].slots;
const uuid = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const valid = (doc) => {
  if (
    doc?.format !== 1 ||
    doc.projectId !== project.id ||
    doc.version !== project.version ||
    doc.pageId !== project.pages[0].id ||
    !uuid(doc.id) ||
    !/^1\.[01234]\.\d+$/.test(doc.formspudVersion) ||
    !Array.isArray(doc.instances) ||
    doc.instances.length > 500 ||
    doc.instances.filter((i) => i.slotId === summary.id).length !== 1
  )
    return false;
  const seen = new Set([project.global.id]);
  for (const i of doc.instances) {
    if (
      !uuid(i.id) ||
      seen.has(i.id) ||
      !i.values ||
      typeof i.values !== 'object' ||
      Array.isArray(i.values)
    )
      return false;
    seen.add(i.id);
    const schema = project.schemas.find((s) => s.id === i.schemaId);
    if (
      !schema ||
      !(
        (i.slotId === summary.id && schema.id === summary.target) ||
        (i.slotId === books.id && schema.categoryId === books.target)
      )
    )
      return false;
    for (const [key, value] of Object.entries(i.values)) {
      const cell = schema.cells.find((c) => c.id === key);
      if (
        !cell ||
        cell.rules?.value ||
        cell.editable === false ||
        (value !== '' &&
          (cell.type === 'Text' ? typeof value !== 'string' : !Number.isFinite(value)))
      )
        return false;
    }
  }
  return true;
};
async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Error('Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
function start(file, port = 8788) {
  const app = fs.readFileSync(file);
  const passwords = { Alex: randomUUID(), Sam: randomUUID() };
  const sessions = new Map();
  const records = new Map();
  const scopes = new Map(Object.keys(passwords).map((name) => [name, randomUUID()]));
  const server = http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const send = (status, data = '', headers = {}) => {
      res.writeHead(status, {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "frame-ancestors 'self'",
        ...headers,
      });
      res.end(data);
    };
    const html = (text) => send(200, text, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.headers.host !== host) return send(403);
    const token = req.headers.cookie?.match(/(?:^|;\s*)bookSession=([^;]+)/)?.[1];
    const user = sessions.get(token);
    try {
      if (req.method === 'GET') {
        if (req.url === '/app.html') return html(app);
        if (req.url === '/')
          return html(`<!doctype html><title>Publisher dashboard</title>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            *{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#152646;font:15px system-ui}
            header{background:#101d38;color:white;padding:0 5%;height:68px;display:flex;align-items:center;justify-content:space-between}
            h1{font-size:20px;letter-spacing:-.5px}button,input,select{font:inherit;padding:9px 12px;border:1px solid #c5cee0;border-radius:7px}
            button{border-color:transparent;background:#ffc34c;color:#101d38;cursor:pointer;font-weight:600}
            header button{background:#233861;color:white;margin-left:12px;padding:6px 10px}
            main{width:min(90%,400px);margin:8vh auto;padding:24px;background:white;border:1px solid #dae1ed;border-radius:12px}
            h2{margin:0}main form,label{display:grid;gap:8px}main form{gap:18px}p{color:#566681;line-height:1.5}
            iframe{display:block;margin:auto;width:min(100%,920px);border:0;height:calc(100dvh - 68px)}
          </style>
          <header><h1>Publisher dashboard</h1>${
            user
              ? `<form action="/logout" method="post">${user} <button>Sign out</button></form></header>
          <iframe src="/app.html" title="Book ROI"></iframe>`
              : `</header><main><h2>Compare print runs</h2>
          <p>Use the temporary password printed in your terminal for each demo account.</p>
          <form method="post" action="/login">
          <label>Demo account<select name="account"><option>Alex</option><option>Sam</option></select></label>
          <label>Password<input name="password" type="password" required></label>
          <button>Sign in</button></form></main>`
          }`);
        if (req.url !== '/api/books') return send(404);
        if (!user) return send(401);
        const row = records.get(user);
        const headers = { 'FormSpud-Scope': scopes.get(user) };
        return row
          ? send(200, row.data, { ...headers, ETag: row.tag, 'Content-Type': 'application/json' })
          : send(204, '', headers);
      }
      if (req.headers.origin !== 'http://' + host) return send(403);
      if (req.method === 'POST' && req.url === '/login') {
        const form = new URLSearchParams(await body(req, 4096));
        const name = form.get('account');
        if (!Object.hasOwn(passwords, name) || passwords[name] !== form.get('password'))
          return send(403);
        sessions.delete(token);
        const session = randomUUID();
        sessions.set(session, name);
        return send(303, '', {
          Location: '/',
          'Set-Cookie': 'bookSession=' + session + '; HttpOnly; SameSite=Strict; Path=/',
        });
      }
      if (req.method === 'POST' && req.url === '/logout') {
        sessions.delete(token);
        return send(303, '', { Location: '/', 'Set-Cookie': 'bookSession=; Max-Age=0; Path=/' });
      }
      if (req.method !== 'PUT' || req.url !== '/api/books') return send(404);
      if (!user) return send(401);
      if (req.headers['formspud-scope'] !== scopes.get(user)) return send(403);
      if (req.headers['content-type'] !== 'application/json') return send(415);
      const data = await body(req, 4 * 1024 * 1024);
      if (!valid(JSON.parse(data))) return send(422);
      // Compare and write without yielding. Use a transaction in a database.
      if (sessions.get(token) !== user) return send(401);
      const old = records.get(user);
      if (old ? req.headers['if-match'] !== old.tag : req.headers['if-none-match'] !== '*')
        return send(412);
      const tag = '"' + randomUUID() + '"';
      records.set(user, { tag, data });
      return send(204, '', { ETag: tag });
    } catch {
      if (!res.headersSent) send(400);
    }
  });
  server.listen(port, '127.0.0.1');
  return { server, passwords };
}
module.exports = { start };
if (require.main === module) {
  const { server, passwords } = start(process.argv[2] || path.resolve('build/demo/BookROI.html'));
  server.on('listening', () => {
    console.log('Open http://127.0.0.1:8788/ · Local demo only. Records disappear on restart.');
    console.table(passwords);
  });
}
