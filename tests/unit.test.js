// Pruebas unitarias y de configuración (Node.js, sin navegador).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUBLIC = path.join(__dirname, '..', 'public');
const read = (p) => fs.readFileSync(path.join(PUBLIC, p), 'utf8');

// Carga un script del navegador en un contexto aislado con dependencias simuladas.
function load(file, extra) {
  const ctx = Object.assign({ module: { exports: {} }, console }, extra);
  vm.createContext(ctx);
  vm.runInContext(read(file), ctx, { filename: file });
  return ctx.module.exports;
}

const utility = load('src/js/utility.js', { idb: { open: () => Promise.resolve() } });
const sw = load('sw.js', { importScripts() {}, self: { addEventListener() {}, origin: 'http://localhost' } });

test('U1 toFirebaseKey reemplaza caracteres prohibidos por Firebase', () => {
  assert.equal(utility.toFirebaseKey('2026-11-27T10:00:00.123Z'), '2026-11-27T10:00:00-123Z');
  assert.equal(utility.toFirebaseKey('a.b#c$d[e]f/g'), 'a-b-c-d-e-f-g');
});

test('U2 postsToArray convierte el objeto de Firebase y ordena del más reciente al más antiguo', () => {
  const list = utility.postsToArray({
    k1: { id: '2026-01-01', title: 'viejo' },
    k2: { id: '2026-03-01', title: 'nuevo' },
    basura: null
  });
  assert.deepEqual(Array.from(list, (p) => p.title), ['nuevo', 'viejo']);
});

test('U3 postsToArray tolera respuesta vacía (null) de Firebase', () => {
  assert.equal(utility.postsToArray(null).length, 0);
});

test('C1 manifest.json tiene los campos necesarios para instalar la PWA', () => {
  const m = JSON.parse(read('manifest.json'));
  for (const key of ['name', 'short_name', 'start_url', 'display', 'icons', 'theme_color', 'background_color']) {
    assert.ok(m[key], 'falta ' + key);
  }
  assert.equal(m.display, 'standalone');
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  m.icons.forEach((i) => assert.ok(fs.existsSync(path.join(PUBLIC, i.src)), i.src));
});

test('C2 cada archivo del App Shell (precache) existe en public/', () => {
  assert.ok(sw.STATIC_FILES.length >= 20);
  sw.STATIC_FILES.forEach((f) => {
    const file = f.endsWith('/') ? f + 'index.html' : f;
    assert.ok(fs.existsSync(path.join(PUBLIC, file)), 'no existe ' + f);
  });
});

test('C3 las páginas no dependen de CDNs (funcionan sin internet)', () => {
  ['index.html', 'help/index.html', 'offline.html'].forEach((p) => {
    assert.doesNotMatch(read(p), /(href|src)="https?:\/\//, p);
  });
});

test('C4 firebase.json publica public/ y sirve sw.js sin caché HTTP', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'firebase.json'), 'utf8'));
  assert.equal(cfg.hosting.public, 'public');
  const h = cfg.hosting.headers.find((x) => x.source === '/sw.js');
  assert.equal(h.headers[0].value, 'no-cache');
});
