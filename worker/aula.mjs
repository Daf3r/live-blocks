// Una sala por invitación, sin tablas ni registro de identidad. El docente es el socket que
// creó la sala. Su capacidad de control nunca se comparte por URL. Los adjuntos de hibernación
// viven solo mientras dure su conexión. El único dato de storage es la alarma de cierre.
import {joinCode,validActivity,optionCount} from '../src/class-protocol.js';
const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
export default {
  async fetch(request,env){
    const url=new URL(request.url), h=request.headers;
    if(request.method!=='GET'||url.search||!['/aula/v1/create','/aula/v1/join'].includes(url.pathname))return reject(404);
    if(h.get('Origin')!==url.origin)return reject(403);
    if(h.get('Upgrade')?.toLowerCase()!=='websocket')return reject(426);
    const host=url.pathname.endsWith('/create');
    const protocol=h.get('Sec-WebSocket-Protocol')||'';
    if(host?!!protocol:!/^lb15-[0-9a-f]{32}$/.test(protocol))return reject(400);
    const code=host?crypto.randomUUID().replaceAll('-',''):protocol.slice(5);
    const room=env.AULA.get(env.AULA.idFromName(code));
    const response=await room.fetch('https://aula/'+(host?'create':'join'),{headers:{Upgrade:'websocket',Code:code}});
    // El navegador oculta el estado HTTP de un WebSocket rechazado. Si no hay plaza,
    // avisa y cierra en el Worker sin registrar otra conexión en el aula.
    if(!host&&(response.status===429||response.status===410)){
      const [client,server]=Object.values(new WebSocketPair());
      server.accept();
      server.close(response.status===429?4001:4002);
      return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':protocol}});
    }
    return response;
  }
};
const send=(ws,data)=>{try{ws.send(JSON.stringify(data));}catch{/* se retira al cerrar */}};
const shut=ws=>{try{ws.close(1000,'end');}catch{/* ya cerrado */}};
const life=2*60*60*1000;
export class Aula {
  constructor(ctx){this.ctx=ctx;}
  teacher(){return this.ctx.getWebSockets('teacher').find(w=>w.readyState===1);}
  students(){return this.ctx.getWebSockets('group').filter(w=>w.readyState===1);}
  async fetch(request){
    const host=new URL(request.url).pathname==='/create', code=request.headers.get('Code');
    if(!joinCode.test(code))return reject(400);
    if(host?this.teacher():!this.teacher())return reject(410);
    if(this.students().length>=60)return reject(429);
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server,[host?'teacher':'group']);
    if(host){
      const expires=Date.now()+life;
      server.serializeAttachment({host:true,seq:0,a:null,end:null,expires});
      await this.ctx.storage.setAlarm(expires);
      send(server,{code});
    }else{
      server.serializeAttachment({host:false});
      this.sync(server);
    }
    this.tally({joined:server});
    return new Response(null,{status:101,webSocket:client,headers:host?{}:{'Sec-WebSocket-Protocol':'lb15-'+code}});
  }
  sync(ws){
    const state=this.teacher()?.deserializeAttachment();
    if(!state)return shut(ws);
    const {seq,a,end}=state;
    send(ws,{seq,a,end});
  }
  votes(seq,a,group){
    const totals=Array(optionCount(a)).fill(0);
    for(const ws of group){
      const v=ws.deserializeAttachment();
      if(v.seq===seq&&v.vote<totals.length)totals[v.vote]++;
    }
    return totals;
  }
  tally({joined,reveal}={}){
    const t=this.teacher();
    if(!t)return;
    const {seq,a,end,result}=t.deserializeAttachment();
    const group=this.students();
    const data={seq,n:group.length,totals:result?.totals??this.votes(seq,a,group)};
    if(result)data.atClose=result.n;
    send(t,data);
    // Las predicciones del grupo quedan ocultas en los móviles hasta cerrar la ronda.
    if(end!==null){
      if(reveal)for(const w of group)send(w,data);
      else if(joined)send(joined,data);
    }
  }
  webSocketMessage(ws,msg){
    const t=this.teacher();
    if(!t||typeof msg!=='string'||msg.length>128)return shut(ws);
    const state=t.deserializeAttachment(), now=Date.now();
    if(now>=state.expires)return this.finish();
    let value;
    try{value=JSON.parse(msg);}catch{return shut(ws);}
    const who=ws.deserializeAttachment();
    if(who.host){
      if(ws!==t||state.seq>=500)return this.finish();
      if(Array.isArray(value)&&value.length===2&&value[0]===9){
        if(state.end!==null||!Number.isInteger(value[1])||value[1]<0||value[1]>=optionCount(state.a))return;
        state.end=value[1];
        // El resultado de la ronda ya no depende de quién siga conectado.
        const group=this.students();
        state.result={n:group.length,totals:this.votes(state.seq,state.a,group)};
      }else{
        if(!validActivity(value))return;
        state.a=value;state.seq++;state.end=null;delete state.result;
      }
      ws.serializeAttachment(state);
      this.sync(ws);
      for(const w of this.students())this.sync(w);
    }else{
      if(!Array.isArray(value)||value.length!==2||state.end!==null)return;
      const [seq,vote]=value;
      if(seq!==state.seq||!Number.isInteger(vote)||vote<0||vote>=optionCount(state.a)||who.seq===seq)return;
      ws.serializeAttachment({host:false,seq,vote});
      send(ws,{seq,vote});
    }
    this.tally({reveal:state.end!==null});
  }
  webSocketClose(ws){
    if(ws.deserializeAttachment()?.host)return this.finish();
    shut(ws);
    this.tally();
  }
  webSocketError(ws){return this.webSocketClose(ws);}
  alarm(){return this.finish();}
  async finish(){
    for(const ws of this.ctx.getWebSockets())shut(ws);
    await this.ctx.storage.deleteAlarm();
  }
}
