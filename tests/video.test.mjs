import test from 'node:test';
import assert from 'node:assert/strict';
import { createVideo } from '../src/video.js';

function setup(t, support) {
  const labels = [], downloads = [], frames = [], inputs = [], pending = [];
  const ctx = { fillRect() {}, strokeRect() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, measureText: () => ({ width: 40 }),
    fillText(text) { labels.push(text); }, drawImage(src) { inputs.push(src); } };
  const node = () => ({ append() {}, setAttribute() {}, replaceChildren(...kids) { this.children = kids; },
    classList: { toggle() {} }, focus() { document.activeElement = this; }, contains(n) { return this.children?.includes(n); },
    click() { downloads.push(this.download); }, remove() {} });
  class Canvas {
    getContext() { return ctx; }
    captureStream() { return { getTracks: () => [] }; }
    toBlob(fn) {
      const deliver = () => fn(new Blob(['png'], { type: 'image/png' }));
      if (support === 'deferred') pending.push(deliver); else deliver();
    }
  }
  class Recorder {
    static isTypeSupported(mime) { return mime === 'video/webm'; }
    start() { if (support === 'broken') throw Error(); this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['video']) }); this.onstop(); }
  }
  const box = node(), src = new Canvas();
  const globals = {
    document: { body: node(), addEventListener() {}, createElement(tag) {
      if (tag !== 'canvas') return node();
      const c = new Canvas(); frames.push(c); return c;
    } },
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {}, matchMedia: () => ({ matches: false }),
    HTMLCanvasElement: Canvas, MediaRecorder: support && support !== 'deferred' ? Recorder : undefined,
  };
  Object.assign(globalThis, globals);
  t.after(() => { video.stop(); for (const name of Object.keys(globals)) delete globalThis[name]; });
  const scene = { cv: { width: 640, height: 480 }, replay: {}, labelsOn: new Map([['id', 'private']]),
    draw() { this.publicFrame(src); },
    block: { meta: { height: 123, name: 'private' }, rows: 200, ents: [{ gx: 0, gy: 0, col: '#fff', cells: 4, label: 'private' }] } };
  let lock = false;
  const video = createVideo({ scene, box, info: () => ({ height: 120, demo: true, server: 'private' }), locked: () => lock });
  return { video, box, labels, downloads, frames, pending, inputs, scene, src, lock: () => { lock = true; } };
}

for (const [format, w, h] of [['portrait', 720, 1280], ['landscape', 1280, 720]]) {
  test('espera, graba una sola llegada y conserva su altura y modo · ' + format, t => {
    const { video, frames, labels, inputs, scene } = setup(t, true);
    assert.equal(video.nextBlock(), false);
    assert.equal(video.arm(format), true);
    assert.equal(video.armed, format);
    assert.equal(frames.length, 0);
    assert.equal(video.nextBlock(), true);
    assert.equal(video.armed, null);
    assert.equal(video.isOn, true);
    assert.equal(video.nextBlock(), false);
    assert.equal(frames[0].width, w);
    assert.equal(frames[0].height, h);
    assert.match(labels.join(' '), /#123/);
    assert.match(labels.join(' '), /Demo.*Repetición/i);
    assert.doesNotMatch(labels.join(' '), /private/);
    assert.ok(!inputs.includes(scene.cv));
    video.stop();
    assert.equal(video.blob.type, 'video/webm');
  });
}

for (const support of [false, 'broken']) {
  test('si el navegador no graba, la misma tarjeta queda para descargar en PNG · ' + support, t => {
    const { video, box, frames, labels } = setup(t, support);
    video.arm('portrait');
    video.nextBlock();
    assert.equal(video.isOn, false);
    assert.equal(video.blob.type, 'image/png');
    assert.equal(frames[0].width, 720);
    assert.match(labels.join(' '), /#123/);
    assert.equal(box.children[3].hidden, false);
  });
}

test('cancelar o bloquear impide grabar la llegada', t => {
  const { video, frames, lock } = setup(t, true);
  video.arm('landscape'); video.stop();
  assert.equal(video.nextBlock(), false);
  video.arm('portrait'); lock();
  assert.equal(video.nextBlock(), false);
  assert.equal(video.arm('portrait'), false);
  assert.equal(frames.length, 0);
});

test('los 10 segundos normales usan el fotograma público antes de dibujar las notas', t => {
  const { video, inputs, labels, src, scene } = setup(t, true);
  assert.equal(video.start(), true);
  assert.ok(inputs.includes(src));
  assert.ok(!inputs.includes(scene.cv));
  assert.match(labels.join(' '), /Demo.*Repetición/i);
  video.stop();
  assert.ok(!scene.publicFrame);
});

test('una tarjeta descartada que llega tarde no sustituye a la siguiente', t => {
  const { video, pending } = setup(t, 'deferred');
  video.arm('portrait'); video.nextBlock();
  video.arm('landscape'); video.nextBlock();
  pending.shift()();
  assert.equal(video.blob, null);
  pending.shift()();
  assert.equal(video.blob.type, 'image/png');
});

test('la pestaña oculta no deja un capturador activo y ofrece la tarjeta al llegar el bloque', t => {
  const { video, scene } = setup(t, true);
  document.hidden = true;
  assert.equal(video.start(), false);
  assert.ok(!scene.publicFrame);
  video.arm('portrait');
  video.nextBlock();
  assert.equal(video.isOn, false);
  assert.equal(video.blob.type, 'image/png');
});

test('solo el botón de descarga crea el archivo local de la llegada', t => {
  const { video, downloads, box } = setup(t, false);
  t.mock.method(globalThis, 'setTimeout', fn => fn());
  video.arm('portrait'); video.nextBlock();
  assert.equal(downloads.length, 0);
  box.children[3].onclick();
  assert.match(downloads[0], /^live-blocks-123-\d{8}-\d{4}\.png$/);
  box.children[4].onclick();
  assert.equal(video.blob, null);
});

test('una captura PNG utiliza el fotograma público y suelta el lienzo al terminar', t => {
  const { video, downloads, inputs, scene, src } = setup(t, true);
  t.mock.method(globalThis, 'setTimeout', fn => fn());
  assert.equal(video.photo(), true);
  assert.ok(inputs.includes(src));
  assert.ok(!inputs.includes(scene.cv));
  assert.ok(!scene.publicFrame);
  assert.equal(downloads[0], 'live-blocks-escena-120.png');
});
