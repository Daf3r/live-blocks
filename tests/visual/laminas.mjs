// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/laminas.mjs [directorio]
// Impresión sin servidor. Los dos PDF usan el mismo dibujo y el mismo texto que el guion.
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {terms} from '../../src/class-legend.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const assets=['src/class-objects.js','src/class-exercise-art.js','brand/firma-claro.svg'];
const layout=`<!doctype html><meta charset="utf-8">
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;padding:40px 44px 0;width:210mm;font:14px/1.23 "Liberation Sans",sans-serif;color:#252231}
header,footer{display:flex;align-items:center;justify-content:space-between;padding-bottom:15px;border-bottom:1px solid #bcb5b0}
header img{width:173px} header b,footer b{font-size:13px;color:#784700}
h1{font-size:34px;letter-spacing:-1px;color:#171313;margin:20px 0 2px}
p{margin:0;text-wrap:pretty}
h2{font-size:21px;letter-spacing:-.4px;margin:10px 0 3px}
section{display:grid;grid-template-columns:1fr 1fr;gap:0 26px;margin-top:10px}
article{display:grid;grid-template-columns:68px 1fr;gap:11px;align-items:center;min-height:101px;border-top:1px solid #ded9d5;padding:7px 0}
canvas{width:68px}
b{font-size:16.5px;color:#15131a}
em{font-size:14px;font-weight:700;color:#a64600;font-style:normal;margin-right:6px}
footer{border-bottom:0;border-top:1px solid #bcb5b0;margin-top:7px;padding:13px 0 0;color:#625655;font-size:12.5px}
a{color:#6d3591;font-weight:bold;text-decoration:none}
</style>
<header><img src="brand/firma-claro.svg" alt="Live·Blocks"><b></b></header>
<h1></h1><p></p><section></section><h2></h2><section></section>
<footer><span></span><a href="https://live-blocks.polarzero.dev/?demo=1&learn=work-bitcoin">live-blocks.polarzero.dev</a></footer>`;

try{
  const page=await browser.newPage();
  await page.route('**/*',async route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(!file)return route.fulfill({contentType:'text/html',body:layout});
    if(!assets.includes(file))return route.abort();
    const body=await readFile(new URL('../../'+file,import.meta.url));
    return route.fulfill({contentType:file.endsWith('.svg')?'image/svg+xml':'text/javascript',body});
  });
  for(const [en,lang] of ['es','en'].entries()){
    await page.goto('http://localhost/');
    const height=await page.evaluate(async({en,lang,terms})=>{
      const {objectCanvas}=await import('/src/class-objects.js');
      const set=(sel,text)=>{document.querySelector(sel).textContent=text;};
      document.documentElement.lang=lang;
      document.title=en?'Live·Blocks · Bitcoin in pictures':'Live·Blocks · Bitcoin en dibujos';
      set('header b',en?'BITCOIN IN PICTURES   /   EN':'BITCOIN EN DIBUJOS   /   ES');
      set('h1',en?'Follow Ana’s payment':'Sigue el pago de Ana');
      set('body>p',en?'Ana buys a book from Leo. Point to each drawing. When does the payment get its first confirmation?':
        'Ana le compra un libro a Leo. Señala cada dibujo. ¿Cuándo recibe el pago su primera confirmación?');
      set('h2',en?'More drawings from the workshops':'Otros dibujos de los talleres');
      set('footer span',en?'Use made-up examples. Never share private keys or recovery words.':
        'Usa ejemplos inventados. Nunca compartas claves ni palabras de recuperación.');
      document.querySelector('a').href+='&lang='+lang;
      const groups=document.querySelectorAll('section');
      for(const [i,[kind,labels]] of Object.entries(terms).entries()){
        const [term,definition]=labels[en];
        const card=document.createElement('article'),copy=document.createElement('div');
        const title=document.createElement('b'),body=document.createElement('p');
        if(i<6){
          const n=document.createElement('em');n.textContent=String(i+1);
          title.append(n);
        }
        title.append(term);body.textContent=definition;
        copy.append(title,body);card.append(objectCanvas(kind),copy);
        groups[i<6?0:1].append(card);
      }
      await document.fonts.ready;
      await document.images[0].decode();
      return document.body.offsetHeight;
    },{en,lang,terms});
    assert.ok(height<1121,'La lámina excede una página A4 ('+height+'px)');
    const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true,tagged:true});
    await writeFile(join(process.argv[2]||'.','dibujos-'+lang+'.pdf'),pdf);
    console.log(lang,height,'px',pdf.length,'bytes');
  }
}finally{await browser.close();}
