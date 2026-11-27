// Pruebas de extremo a extremo con Chrome real (puppeteer-core).
// Las escrituras (PUT) a Firebase se interceptan y responden 200 para no ensuciar la base real;
// las lecturas (GET) sí van a Firebase.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');

const PORT = 8090;
const BASE = 'http://localhost:' + PORT;
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome'
].find((p) => fs.existsSync(p));

let server, browser, page;
const sessions = [];
const puts = [];

async function interceptPuts(session) {
  await session.send('Fetch.enable', { patterns: [{ urlPattern: '*firebaseio.com/post/*' }] });
  session.on('Fetch.requestPaused', async (e) => {
    try {
      if (e.request.method === 'PUT') {
        puts.push(e.request.url);
        await session.send('Fetch.fulfillRequest', {
          requestId: e.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' }
          ],
          body: Buffer.from('{}').toString('base64')
        });
      } else {
        await session.send('Fetch.continueRequest', { requestId: e.requestId });
      }
    } catch (err) { /* petición cancelada */ }
  });
}

async function setOffline(offline) {
  for (const s of sessions) {
    await s.send('Network.enable');
    await s.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }
}

const idbCount = (store) => page.evaluate((s) => readAllData(s).then((d) => d.length), store);
const cards = () => page.$$eval('.shared-moment-card', (els) => els.length);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  server = spawn(process.execPath,
    [require.resolve('http-server/bin/http-server'), 'public', '-a', 'localhost', '-p', String(PORT), '-c-1', '-s'],
    { cwd: path.join(__dirname, '..') });
  await sleep(1500);
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'uteqgram-'))
  });
  page = await browser.newPage();
  const pageSession = await page.target().createCDPSession();
  sessions.push(pageSession);
  await interceptPuts(pageSession);
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});

test('E1 Home carga y registra el Service Worker', async () => {
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const swTarget = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const swSession = await swTarget.createCDPSession();
  sessions.push(swSession);
  await interceptPuts(swSession);
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true);
  assert.equal(await page.title(), 'UTEQGram');
});

test('E2 Datos remotos: el feed se pinta desde Firebase', async () => {
  await page.waitForFunction(() => document.querySelector('#feed-status').textContent.includes('Firebase'), { timeout: 15000 });
  assert.ok(await cards() > 0);
});

test('E3 Datos locales: el feed quedó copiado en IndexedDB', async () => {
  await sleep(800);
  const n = await idbCount('posts');
  assert.ok(n > 0);
  assert.equal(n, await cards());
});

test('E4 App Shell guardado en Cache Storage', async () => {
  const keys = await page.evaluate(async () => {
    const c = await caches.open('static-v17');
    return (await c.keys()).length;
  });
  assert.ok(keys >= 20, 'archivos en caché: ' + keys);
});

test('E5 Offline: Home abre sin red y muestra la copia local', async () => {
  const online = await cards();
  await setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#feed-status').textContent.includes('copia local'), { timeout: 10000 });
  assert.equal(await cards(), online);
  assert.equal(await page.$eval('#connection-banner', (el) => el.hidden), false);
});

test('E6 Offline: la pantalla Ayuda abre desde la caché', async () => {
  await page.goto(BASE + '/help/', { waitUntil: 'domcontentloaded' });
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'Ayuda');
});

test('E7 Offline: una página no guardada muestra offline.html', async () => {
  await page.goto(BASE + '/no-existe', { waitUntil: 'domcontentloaded' });
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'Estás sin conexión');
});

test('E8 Offline: publicar guarda en IndexedDB y muestra la tarjeta pendiente', async () => {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.componentHandler && document.querySelector('#feed-status').textContent.includes('copia local'));
  // El diálogo de instalación (beforeinstallprompt) que se ofrece al abrir el formulario
  // roba el foco del teclado en Chrome automatizado; se descarta para la prueba.
  await page.evaluate(() => { deferredPrompt = null; });
  await page.click('#share-image-button');
  await page.waitForSelector('#title', { visible: true });
  await sleep(400);
  await page.type('#title', 'Prueba E2E');
  await page.type('#location', 'Laboratorio');
  await page.click('#post-btn');
  await page.waitForSelector('.shared-moment-card.is-pending');
  assert.equal(await idbCount('sync-posts'), 1);
  assert.equal(puts.length, 0);
});

test('E9 Validación: no publica con campos vacíos', async () => {
  await sleep(400);
  await page.click('#share-image-button');
  await page.waitForSelector('#post-btn', { visible: true });
  await sleep(400);
  await page.click('#post-btn');
  await sleep(400);
  assert.equal(await idbCount('sync-posts'), 1);
  await page.click('#close-create-post-modal-btn');
});

test('E10 Reconexión: la publicación pendiente se envía y sale de la cola', async () => {
  await setOffline(false);
  await page.waitForFunction(() => readAllData('sync-posts').then((d) => d.length === 0), { timeout: 20000, polling: 500 });
  assert.ok(puts.length >= 1);
  assert.match(puts[0], /\/post\/.+\.json$/);
});
