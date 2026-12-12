// Capturas de la app a seis tamaños, para mirarlas antes de subir un cambio visual.
//   node tests/visual/capturas.mjs [carpeta de salida] [ruta, por defecto /?demo=1]
// Sirve esta copia del repo en localhost con la CSP de _headers, la abre en modo demo (sin red) y
// guarda un PNG por tamaño. Sale con error si la página lanza alguno o pide algo fuera de localhost.
// Necesita Playwright, que NO es dependencia del proyecto: `npm i -g playwright && npx playwright
// install chromium`, y lanzarlo con NODE_PATH=$(npm root -g).
// No es un test de `node --test` (por eso vive en su carpeta) ni se despliega (.assetsignore).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2] || 'capturas'), PAGE = process.argv[3] || '/?demo=1';
const SIZES = [[1920, 1080], [1440, 900], [1024, 768], [820, 1180], [390, 844], [320, 568]];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.error('Falta Playwright: npm i -g playwright && npx playwright install chromium, y NODE_PATH=$(npm root -g)'); process.exit(2); }

const csp = (await readFile(path.join(ROOT, '_headers'), 'utf8')).match(/^\s+Content-Security-Policy:\s*(.+)$/m)?.[1];
const server = createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, name === '/' ? 'index.html' : name);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', ...(csp ? { 'content-security-policy': csp } : {}) }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let bad = 0;
for (const [width, height] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 500, isMobile: width < 500 });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob):/.test(u)) errs.push('petición fuera de localhost: ' + u); });
  await page.addInitScript(() => { try { localStorage.setItem('lb.guide', '1'); } catch { /* sin almacenamiento */ } });   // sin el aviso de bienvenida
  await page.goto(base + PAGE);
  await page.waitForTimeout(6000);                    // que la escena se llene
  const file = path.join(OUT, `${width}x${height}.png`);
  await page.screenshot({ path: file });
  console.log(`${width}×${height} → ${file}${errs.length ? '  ✗ ' + errs.slice(0, 3).join(' | ') : ''}`);
  bad += errs.length;
  await ctx.close();
}
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
