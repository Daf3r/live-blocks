import test from 'node:test';
import assert from 'node:assert/strict';
import { normProjected } from '../src/api.js';

const range = feeRange => normProjected([{blockVSize:900000,feeRange}])[0].feeRange;

test('La proyección descarta el rango si falta el mínimo, sin inventar un corte', () => {
  for(const bad of [null,undefined,' ',false,-1,NaN,[],{},'x']) {
    assert.deepEqual(range([bad,4,15]),[]);
  }
  assert.deepEqual(range([0,'0.14',5]),[0,.14,5]);
  assert.deepEqual(range(['0.14',null,5]),[.14,5]);
});
