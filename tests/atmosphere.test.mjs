// El tema se decide antes de pintar, incluso en TV y sin almacenamiento.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = file => readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8');
function theme(search, saved = {}) {
  const classes = [];
  const localStorage = {getItem:k => saved[k]};
  const document = {documentElement:{classList:{add:name=>classes.push(name)}}};
  vm.runInNewContext(source('theme'),{document,localStorage,URLSearchParams,location:{search},navigator:{language:'es'}});
  return classes;
}
test('el enlace ambiental tiene prioridad sobre el tema y el ajuste guardado desde el primer pintado', () => {
  const light = {'lb.theme':'light'}, night = {...light,'lb.ambient':'1'};
  assert.deepEqual(theme(''),[]);
  assert.deepEqual(theme('?ambient=1&tv=1',light),['ambient']);
  assert.deepEqual(theme('?ambient=1&screen=1',null),['ambient']);
  assert.deepEqual(theme('?ambient=0',night),['light']);
  assert.deepEqual(theme('?ambient=true',light),['light']);
  assert.deepEqual(theme('?ambient=true',night),['ambient']);
  assert.deepEqual(theme('',night),['ambient']);
  assert.deepEqual(theme('',{'lb.night':'1','lb.ambience':'1'}),[]);
  assert.match(source('main').match(/const BACKUP_KEYS = \[.*\]/)[0],/'lb\.ambient'/);
});
