import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SITE } from '../src/brand.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const pngSize = path => {
  const bytes = read(path);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
};

test('la app y las dos portadas tienen una tarjeta estática en su idioma, sin datos de sesión', () => {
  for (const folder of ['', 'es/', 'en/']) {
    const lang = folder === 'en/' ? 'en' : 'es';
    const page = read(folder+'index.html').toString();
    const url = 'https://'+SITE+'/'+folder;
    const image = 'https://'+SITE+'/brand/og-'+lang+'.png';
    assert.ok(page.includes('<html lang="'+lang+'">'));
    assert.ok(page.includes('<link rel="canonical" href="'+url+'">'));
    assert.ok(page.includes('property="og:url" content="'+url+'"'));
    assert.ok(page.includes('property="og:image" content="'+image+'"'));
    assert.ok(page.includes('name="twitter:image" content="'+image+'"'));
    assert.match(page, /<title>Live·Blocks: [^<]*Bitcoin[^<]*<\/title>/);
    const alt = page.match(/property="og:image:alt" content="([^"]+)"/)?.[1];
    assert.ok(alt?.startsWith('Live·Blocks.'));
    assert.ok(page.includes('name="twitter:image:alt" content="'+alt+'"'));
    assert.deepEqual(pngSize('brand/og-'+lang+'.png'),[1200,630]);
    assert.ok(page.includes('name="referrer" content="no-referrer"'));
    if (folder) {
      assert.doesNotMatch(page, /<script|<iframe|<form|src="https?:/);
      assert.ok(page.includes('href="../?lang='+lang+'"'));
      assert.ok(page.includes('href="../?demo=1&amp;learn=center&amp;lang='+lang+'"'));
    }
  }
});

test('iconos locales a tamaño real y símbolo de cuatro piezas sin recursos de terceros', () => {
  for (const [file,size] of [['favicon-16',16],['favicon-32',32],['apple-touch-icon',180],
    ['icon-192',192],['icon-512',512],['icon-maskable',512]]) {
    assert.deepEqual(pngSize(file+'.png'),[size,size]);
  }
  for (const file of ['brand/firma-oscuro','brand/firma-claro','brand/simbolo-color','favicon']) {
    const svg=read(file+'.svg').toString();
    assert.doesNotMatch(svg, /<script|<image|href=|<foreignObject/i);
    for (const color of ['#F7931A','#FFD27A','#A93FBD','#FFB347']) assert.ok(svg.includes(color));
  }
});
