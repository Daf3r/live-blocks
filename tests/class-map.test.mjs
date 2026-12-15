import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examples,openMap} from '../src/class-map.js';

// Simula únicamente las operaciones DOM del mapa. El diseño se revisa en navegador.
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(type,fn){this[type+'Listener']=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;this.closeListener();}
  remove(){this.removed=true;}
  focus(){}
}
test('el mapa ofrece doce ejemplos y un reto sin respuestas anticipadas en ES y EN',()=>{
  const original=globalThis.document;
  globalThis.document={createElement:tag=>new Element(tag)};
  try{
    assert.equal(Object.keys(examples).length,12);
    for(const [id,row] of Object.entries(examples))for(const lang of [0,1]){
      const host=new Element('dialog');
      openMap(host,id,lang);
      const pop=host.children[0],body=pop.children[2],path=body.children[0];
      assert.equal(path.children.length,7);
      assert.equal(path.children[row[0]].attributes['aria-pressed'],'true');
      const stages=new Set();
      for(const button of path.children){
        button.onclick();
        stages.add(body.children[1].textContent);
      }
      assert.equal(stages.size,7);
      assert.equal(body.children[3].textContent,row[lang+1][0]);
      body.children.at(-1).onclick();
      for(let i=0;i<4;i++){
        const [title,,question,reveal,result]=body.children;
        assert.ok(title.textContent.includes((i+1)+' / 4'));
        assert.ok(question.textContent.length>30);
        assert.equal(result.children.length,0);
        reveal.onclick();
        assert.ok(result.children[0].textContent.length>30);
        result.children[i===0?3:2].onclick();
      }
      assert.ok(body.children[0].textContent.includes('3 / 4'));
      body.children.at(-1).onclick();
      assert.equal(body.children[3].textContent,row[lang+1][0]);
      pop.children[0].onclick();
      assert.ok(pop.removed);
    }
  }finally{
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  }
});