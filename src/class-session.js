// Canal exclusivo de las salas que se abren expresamente. Sin almacenamiento local,
// sin sondeos al arrancar la página ni reconexión automática tras cerrar la clase.
import {joinCode,validActivity} from './class-protocol.js';

export function invitation(code,lang){
  if(!joinCode.test(code))return null;
  const u=new URL(location.pathname,location.origin);
  u.search=new URLSearchParams({demo:'1',learn:'join',lang});
  u.hash='class-'+code;
  return u.href;
}

export function session(code,change){
  const guest=code!=null;
  const state={guest,connected:false,seq:0,n:0,atClose:null,totals:[],vote:null,a:null,end:null};
  const url=new URL('/aula/v1/'+(guest?'join':'create'),location.origin);
  url.protocol=location.protocol==='https:'?'wss:':'ws:';
  let socket,closed=false;
  function close(){
    if(closed)return;
    closed=true;clearTimeout(timeout);
    if(socket)socket.close();
    state.connected=false;
  }
  function failed(event){
    if(closed)return;
    const was=state.connected;
    close();
    change(was?'ended':event?.code===4001?'roomFull':event?.code===4002?'roomGone':'failure');
  }
  const timeout=setTimeout(failed,10000);
  function send(v){
    if(!closed&&socket?.readyState===1)socket.send(JSON.stringify(v));
  }
  Object.assign(state,{close,post:a=>send(a),finish:i=>send([9,i]),cast:i=>send([state.seq,i])});
  if(guest&&!joinCode.test(code)){queueMicrotask(failed);return state;}
  try{
    socket=guest?new WebSocket(url,'lb15-'+code):new WebSocket(url);
    socket.onerror=socket.onclose=failed;
    socket.onmessage=e=>{
      if(closed)return;
      let data;
      try{data=JSON.parse(e.data);}catch{return failed();}
      if(!data||typeof data!=='object')return failed();
      if(!state.connected){
        if(!guest&&!joinCode.test(data.code))return failed();
        clearTimeout(timeout);state.connected=true;state.code=code||data.code;
        if(!guest){change('start');return;}
      }
      if(!Number.isInteger(data.seq)||data.seq<state.seq)return;
      if('a' in data){
        if(data.a!==null&&!validActivity(data.a))return failed();
        if(state.seq!==data.seq){state.vote=null;state.totals=[];state.atClose=null;}
        state.a=data.a;state.seq=data.seq;state.end=data.end;
        change('activity');
      }else if(data.seq===state.seq&&Array.isArray(data.totals)){
        state.totals=data.totals;state.n=data.n;state.atClose=data.atClose??null;
        change('totals');
      }else if(data.seq===state.seq&&Number.isInteger(data.vote)){
        state.vote=data.vote;change('vote');
      }
    };
  }catch{queueMicrotask(failed);}
  return state;
}
