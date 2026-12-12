import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { feeFocus, feePos, feePosAbs, feeCss, legendRate, legendTicks, posFee, setPalette, setScale } from '../src/color.js';

afterEach(() => { setScale(); setPalette('std'); });
const cluster = values => Array.from({ length: 500 }, (_,i) => values[i % values.length]);

test('el detalle distingue tarifas cercanas sin usar el orden, la posición ni el tamaño', () => {
  const rates = cluster([.1488,.144,.1444,.1451,.146]);
  const before = rates.slice(), focus = feeFocus(rates,.1,1);
  assert.deepEqual(rates,before);
  assert.ok(focus);
  for (const palette of ['std','cb']) {
    setPalette(palette);
    setScale(.1,1);
    const plain = new Set(rates.map(feeCss));
    setScale(.1,1,focus);
    assert.ok(new Set(rates.map(feeCss)).size > plain.size);
    assert.equal(new Set(rates.map(feeCss)).size,5);
    assert.notEqual(legendRate(.144),legendRate(.1444));
    setScale();
    assert.equal(feePos(.144),feePosAbs(.144));
  }
});

test('sin concentración o sin diferencias reales se conserva la escala logarítmica', () => {
  for (const rates of [[],[.1,.11],cluster([.144]),cluster([.144,.14401]),cluster([.2,.5,2,7])]) {
    assert.equal(feeFocus(rates,.1,10),null);
  }
});

test('la leyenda, el filtro y la tarifa bajo el cursor coinciden incluso en ambos extremos', () => {
  for (const values of [[.1,.101],[.144,.149],[.94,1]]) {
    const focus = feeFocus(cluster(values),.1,1);
    assert.ok(focus);
    setScale(.1,1,focus);
    assert.equal(feePos(.01),0);
    assert.equal(feePos(10),1);
    let prev = -1;
    for (let i=0; i<=1000; i++) {
      const t = i/1000, rate = posFee(t);
      assert.ok(rate > prev && Math.abs(feePos(rate)-t) < 1e-10);
      prev = rate;
    }
    const labels = legendTicks().filter(([,label])=>label).map(([rate])=>feePos(rate));
    assert.ok(labels.length >= 3);
    for (let i=1; i<labels.length; i++) assert.ok(labels[i]-labels[i-1] >= .2);
  }
});
