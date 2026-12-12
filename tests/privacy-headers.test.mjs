import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('La página prohíbe la inserción de analítica y sigue revalidando al abrir',()=>{
  const headers=readFileSync(new URL('../_headers',import.meta.url),'utf8');
  for (const path of ['/','/index.html']) {
    const lines=headers.split('\n'), i=lines.indexOf(path);
    assert.ok(i>=0,path);
    assert.match(lines[i+1],/^  Cache-Control: public, max-age=0, must-revalidate, no-transform$/);
  }
  assert.match(headers,/script-src 'self';/);
  assert.doesNotMatch(readFileSync(new URL('../index.html',import.meta.url),'utf8'),/cloudflareinsights/);
});
