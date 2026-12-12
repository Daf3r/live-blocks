import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptiveDetail } from '../src/tiles.js';
import { createMixer, schedule } from '../src/sound.js';
import { RATE, fakeCtx, Node, pull, peak } from './helpers/audio-render.mjs';

test('calidad automática con histéresis, sin castigar una ventana suspendida', () => {
  const frame = adaptiveDetail();
  const run = (n,ms) => { while (--n) frame(ms); return frame(ms); };
  assert.equal(run(25,32),2);
  assert.equal(run(10,2500),2);
  assert.equal(run(5,32),1);
  assert.equal(run(30,34),0);
  assert.equal(run(200,16),0);
  assert.equal(run(65,16),1);
  assert.equal(run(500,16),2);
  for (let i=0;i<100;i++) { frame(33); frame(16); frame(16); frame(16); }
  assert.equal(frame(16),2);
});

test('Ambient sitúa el encaje, ajusta la altura al tamaño y el nivel al flujo', () => {
  function sample(vsize,position,count) {
    const ctx = fakeCtx(), dest = new Node(ctx);
    const h = schedule(ctx,dest,'landing',0,{style:'ambient',tile:{vsize,position,count}});
    const {L,R} = pull(dest,Math.ceil(h.dur*RATE));
    const zeroes = L.filter((x,i) => i && x > 0 && L[i-1] <= 0).length;
    return {left:peak(L,L),right:peak(R,R),zeroes};
  }
  const a = sample(110,0,1), b = sample(2000,1,1);
  assert.ok(a.left > a.right && b.left < b.right);
  assert.ok(a.zeroes > b.zeroes*1.6);
  assert.ok(sample(110,0,22).left > a.left);
  assert.equal(sample(110,0,22).left,sample(110,-10,9999).left);
});

test('los encajes se espacian con los minutos y recuperan el ritmo tras un descanso', () => {
  const mixer = createMixer();
  for (let i=0; i<=600; i+=60) {
    assert.ok(mixer.admit('landing',i));
    assert.equal(!!mixer.admit('landing',i+3),i<180);
    if (i>=180) assert.equal(!!mixer.admit('landing',i+5),i<600);
  }
  assert.ok(mixer.admit('landing',608));
  assert.ok(mixer.admit('block',608));
  assert.ok(mixer.admit('landing',700));
  assert.ok(mixer.admit('landing',703));
});
