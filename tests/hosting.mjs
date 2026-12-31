import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import redirect from '../scripts/https-redirect.mjs';

const read = (name) => readFileSync(name, 'utf8');
const hosts = ['formspud.com', 'www.formspud.com'];
for (const [config, protocol] of [['wrangler.jsonc', 'https'], ['wrangler.redirect.jsonc', 'http']]) {
  const { routes } = JSON.parse(read(config));
  assert.deepEqual(routes.map((route) => route.pattern), hosts.map((host) => `${protocol}://${host}/*`));
}
for (const host of hosts) {
  for (const path of ['/', '/robots.txt', '/examples/catalog.json?test=a%20b', '//other.example/path']) {
    const response = redirect.fetch(new Request(`http://${host}${path}`));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('Location'), `https://${host}${path}`);
  }
}
for (const url of ['http://other.example/', 'https://formspud.com/']) {
  assert.equal(redirect.fetch(new Request(url)).status, 404);
}

const robots = read('build/site/robots.txt');
assert.equal(robots, read('web/robots.txt'));
assert.deepEqual(robots.split('\n').filter((s) => s && !s.startsWith('#')), ['User-agent: *', 'Allow: /']);
const headers = read('build/site/_headers');
assert.match(headers, /Strict-Transport-Security: max-age=\d+/i);
assert.doesNotMatch(headers, /X-Frame-Options|frame-ancestors/i);
const moduleBytes = readFileSync('target/wasm32-unknown-unknown/release/formspud_wasm.wasm');
for (const location of [homedir(), process.cwd()]) {
  assert.ok(!moduleBytes.includes(location));
}
for (const path of [
  'dist/index.html',
  'build/site/downloads/FormSpud-Studio.html',
  'build/site/index.html',
  'examples/HouseEstimator.html',
  'examples/Survey.html',
]) {
  const html = read(path);
  const encoded = html.match(/id="wasm">([^<]+)<\/script>/)[1];
  assert.ok(moduleBytes.equals(Buffer.from(encoded, 'base64')), path);
  assert.doesNotMatch(html, /frame-ancestors|X-Frame-Options/i);
}
console.log('HTTP redirects, embedding headers, crawler policy and WebAssembly distribution checks passed');
