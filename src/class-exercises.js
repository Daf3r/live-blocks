import {label as l} from './class-library.js';
import {word as t} from './class-text.js';
import {chapters,schedule} from './class-model.js';

export const seed=()=>Math.floor(Math.random()*65536);
export function shuffle(values){
  const a=values.slice();
  for(let i=a.length-1;i>0;--i){
    const j=Math.floor(Math.random()*(i+1));
    [a[j],a[i]]=[a[i],a[j]];
  }
  return a;
}
// Dos equipos con idiomas distintos reciben la misma variante y la misma posición
// de cada respuesta. Los datos y la permutación usan bits distintos de la semilla.
export function exercise(n,s){
  const k=s%3, a=2+s%6,b=1+Math.floor(s/8)%4;
  let context,options,right,why,hints;
  switch(n){
    case 0:
      context=l(['seen','proposal','accepted'][k]);
      options=[t('pendingP'),t('oneConf'),l('every')];right=k===2?1:0;
      why=k===2?t('minePResult'):l(k?'proposedWhy':'waitingWhy');
      hints=[t('minePDeep'),t('receiptDeep'),t('relayDeep')];break;
    case 1:{
      const amount=a+4, total=amount+5+b+Math.floor(s/64)%7;
      context=t('spending')+' '+total+' · Leo '+amount+' · '+t('paidFee')+' '+b;
      right=0;options=[total-amount-b,total-amount,total-amount+b];
      why=total+' − '+amount+' − '+b+' = '+options[0]+' '+t('tokens')+'.';
      hints=['',l('minus'),l('plus')];break;
    }
    case 2:{
      const rate=a+k;
      context=l('min')+' (sat/vB) · A '+a+' · B '+(a+1)+' · C '+(a+2)+'\nP · '+rate+' sat/vB';
      right=k;options=[1,2,3];why=['A','A + B','A + B + C'][k]+' · '+t('verifyDeep');
      hints=options.map(v=>l(v<=k?'threshold':'tooMany'));break;
    }
    case 3:{
      const q=a+k-1;
      context='P · '+a*200+' sats / 200 vB\nQ · '+q*100+' sats / 100 vB';
      right=[0,2,1][k];options=['P','Q',l('tie')];
      why='P · '+a+' sat/vB   Q · '+q+' sat/vB';
      hints=[l('divide'),l('divide'),l('diff')];break;
    }
    case 4:{
      const start=6+a, out=2+(s%4);
      context=t('waiting')+' '+start+' · '+l('arrive')+' '+b+' · '+l('exit')+' '+out;
      right=0;options=[start+b-out,start-out,start+b];
      why=start+' + '+b+' − '+out+' = '+options[0];hints=['',l('forgetIn'),l('forgetOut')];break;
    }
    case 5:
      context=k===2?l('badProof'):l('okProof')+' '+t('miningCase'+k);
      options=[l('allBlock'),l('lastOnly'),l('none')];right=k===1?2:0;
      why=k===2?l('proofWhy'):t('miningReason'+k);
      hints=[l('checkBoth'),l('cannotEdit'),l('checkBoth')];break;
    case 6:{
      const at=100+s%500, tip=at+b-1;
      context='P · #'+at+' · '+l('tip')+' #'+tip;
      options=[b,b-1,b+1];right=0;why=tip+' − '+at+' + 1 = '+b;
      hints=['',l('includeFirst'),l('onlyMined')];break;
    }
    case 7:{
      const x='ABCDEFGH'[s%8], y=k===1?x:'XYZ'[s%3];
      context='P → '+x+'     Q → '+y;
      options=[l('reuse'),l('fresh'),l('two')];right=Number(x!==y);
      why=options[right]+'. '+t('privacyTerms');hints=[l('watch'),l('watch'),t('privacyTerms')];break;
    }
  }
  const order=[[0,1,2],[2,0,1],[1,2,0],[2,1,0],[1,0,2],[0,2,1]][(s>>8)%6];
  return {context,prompt:l('q'+n),options:order.map(i=>String(options[i])),right:order.indexOf(right),why,hints:order.map(i=>hints[i])};
}

export function variant(n,last){
  let s=seed();
  if(last!=null){
    const before=exercise(n,last).context;
    while(exercise(n,s).context===before)s=(s+1)%65536;
  }
  return s;
}
export function bump(target){
  return {rate:target,replacement:200*target,child:300*target-200};
}
export const extensions=['live','classify','network','fees','traffic','timeline','network','privacy'];
export const lengths=[15,30,60,90,120,240,300,360];
// El plan corto selecciona temas completos. Las sesiones largas añaden trabajo
// individual, contraste por parejas y una actividad distinta en cada módulo.
export function itinerary(minutes){
  if(minutes===60||minutes===90)return schedule(minutes);
  const times=minutes===15?[5,0,0,0,0,6,4,0]:minutes===30?[5,4,5,5,0,6,5,0]:
    minutes===120?[12,12,15,18,13,20,12,18]:Array.from({length:8},(_,i)=>Math.floor(minutes/8)+(i%2?minutes%8/4:0));
  let at=0;
  return chapters.flatMap(({id:name,title},i)=>{
    const total=times[i];if(!total)return [];
    const from=at;at+=total;
    const lab=minutes>=120?extensions[i]:null;
    const phases=[];
    if(lab){
      const extra=minutes>=240?total-30:0, deep=minutes>=240?6:2;
      const workshop=minutes>=240?10:Math.floor(total*.35);
      phases.push(['walk',total-2-extra-deep-workshop],['explore',deep],[lab,workshop]);
      if(extra)phases.push(['experiment',extra]);
    }else phases.push(['walk',total-2]);
    phases.push(['caseLink',2]);
    return [{name,title,from,to:at,lab,phases}];
  });
}
