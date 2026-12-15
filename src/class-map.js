// Un ejemplo y un caso distinto para razonar antes de descubrir la solución.
// Cada fila contiene la etapa del mapa y la misma actividad en dos idiomas.
export const examples={
 bitcoin:[0,
 ['1 BTC son 100 millones de sats. Para convertir 50.000 sats, escribe 50000 desde la derecha en ocho casillas. Queda 0,00050000 BTC, es decir, 0,0005 BTC.','Si cambia el precio en dólares, ¿qué pasa con tus 50.000 sats?','Sigues teniendo 50.000 sats. Lo que puedes comprar con ellos puede variar.'],
 ['1 BTC is 100 million sats. Write 50000 from the right in eight decimal places. That gives 0.00050000 BTC, or 0.0005 BTC.','If the dollar price changes, what happens to your 50,000 sats?','You still have 50,000 sats. What they can buy may change.']],
 wallet:[1,
 ['La cartera usa claves para autorizar gastos. El teléfono muestra datos de la red. De 12 fichas, 8 van a la tienda y 1 paga la comisión. Las otras 3 vuelven a ti como cambio.','Si usas 17 y envías 12 con comisión de 2, ¿qué debe volver a tu cartera?','17 − 12 − 2 = 3. Sin una salida para ti, las 5 sobrantes serían comisión.'],
 ['A wallet uses keys to authorize spending. The phone displays network data. Of 12 tokens, 8 go to the shop and 1 pays the fee. You get 3 back as change.','Spend 17 to send 12 with a fee of 2. What should return to you?','17 − 12 − 2 = 3. Without a change output the entire remaining 5 would be the fee.']],
 safety:[1,
 ['En custodia propia tú controlas las claves. Si pierdes el teléfono, una copia completa y privada puede recuperar el acceso. Con custodia delegada dependes del proveedor.','¿Qué cambia si otra persona vio la copia completa? Usa solo ejemplos inventados.','Podría gastar los fondos. Recuperar el teléfono no invalida esa copia. Nunca compartas palabras reales en clase.'],
 ['In self-custody you control the keys. A complete private backup can restore access after losing a phone. With a custodian you depend on the provider.','What changes if someone saw the entire backup? Use fictional examples only.','They might spend the funds. Getting the phone back does not invalidate their copy. Never share real recovery words in class.']],
 payment:[2,
 ['Llamamos P al pago del libro. Ana firma P y lo envía. Dos computadoras reciben copias del mismo mensaje. Leo sigue esperando un solo pago.','Si una tercera computadora recibe P, ¿cuántas confirmaciones añade?','Ninguna. Recibir el mensaje no añade un bloque.'],
 ['P means the book payment. Ana signs and sends P. Two computers receive copies of the same message. Leo still expects one payment.','A third computer receives P. How many confirmations does that add?','Zero. Receiving a message adds no block.']],
 mempool:[3,
 ['Cada nodo mantiene su propia lista de espera o mempool. Si P aparece en una propuesta de bloque, aún tiene cero confirmaciones.','P desaparece de una lista. ¿Qué comprobarías antes de entregar el libro?','Busca P en un bloque de la cadena activa. Puede haber salido de la lista por otros motivos.'],
 ['Each node keeps its own waiting list or mempool. P in a candidate block still has zero confirmations.','P disappears from one list. What would you check before handing over the book?','Look for P in a block on the active chain. It can leave a list for other reasons.']],
 relay:[2,
 ['En esta red de ejemplo P ofrece 3 sats por unidad de espacio. A pide 2 y B pide 5. A puede difundir P y B puede rechazarlo de su lista.','Si un bloque válido incluye P, ¿puede B rechazarlo solo por ese mínimo?','No. Las políticas locales, incluidas las de reemplazo, no son reglas de validez de bloques.'],
 ['In this example P offers 3 sats per unit of space. A requires 2 and B requires 5. A may relay P while B keeps it off its list.','Can B reject a valid block containing P just because of its minimum?','No. Local policies, including replacement policies, are not block validity rules.']],
 fees:[3,
 ['El vB mide espacio virtual. 200 vB × 4 sat/vB = 800 sats. En otro caso, un pago de 200 vB ofrece 200 sats. Un segundo pago gasta su salida y añade 100 vB. Para promediar 4 juntos hacen falta 1.200 sats. Al segundo le tocan 1.000.','¿Cuánto debe aportar el segundo para promediar 3?','300 × 3 − 200 = 700 sats. Eso es CPFP. RBF intenta sustituir el primer pago. Para CPFP se necesita poder gastar una salida pendiente, incluido el cambio. Cada nodo aplica su política.'],
 ['A vB measures virtual space. 200 vB × 4 sat/vB = 800 sats. In another case a 200 vB payment offers 200 sats. Spending its output adds 100 vB. Averaging 4 requires 1,200 sats together, so the second payment pays 1,000.','What must the second contribute to average 3?','300 × 3 − 200 = 700 sats. This is CPFP. RBF tries to replace the original instead. CPFP requires control of an unconfirmed output, which can be change. Each node applies its policy.']],
 traffic:[3,
 ['Dos pagos de 200 vB ocupan tanto como uno de 400 vB. El espacio es limitado y cada minero puede elegir entre pagos válidos.','Si empatan las tarifas, ¿el primero tiene plaza garantizada?','No. Dar prioridad al primero es una decisión de nuestro juego.'],
 ['Two 200 vB payments take as much space as one 400 vB payment. Space is limited and miners can choose between valid payments.','Does the earliest payment have a guaranteed place in a tie?','No. Prioritizing the earliest arrival is a choice in our game.']],
 mining:[4,
 ['Si la red hace más intentos por segundo, los bloques pueden llegar más rápido. Cada 2.016 bloques se ajusta la dificultad buscando unos diez minutos por bloque en promedio.','¿Más máquinas pueden aumentar el límite de emisión?','No. El subsidio se reduce a la mitad cada 210.000 bloques. Con las reglas actuales la emisión se acerca a 21 millones de BTC. Las comisiones ya existían.'],
 ['More attempts per second can speed up blocks. Every 2,016 blocks difficulty adjusts toward a ten-minute average.','Can more machines raise the issuance limit?','No. The subsidy halves every 210,000 blocks. Under current rules issuance approaches 21 million BTC. Fees come from existing funds.']],
 chain:[5,
 ['P entra en el bloque 100. Cuando el último es el 102 contamos 100, 101 y 102. Son tres confirmaciones.','El nodo pasa a una rama válida con más trabajo. Allí P entra en 102 y la punta es 103. ¿Cuántas tiene ahora?','Dos. Solo cuentan 102 y 103 de la cadena activa. Si P falta en esa rama, tiene cero.'],
 ['P enters block 100. At tip 102 we count 100, 101 and 102. That is three confirmations.','The node switches to a valid branch with more work. P enters at 102 and the tip is 103. How many now?','Two. Only 102 and 103 on the active chain count. If P is missing on that branch it has zero.']],
 privacy:[5,
 ['El TXID identifica una transacción. Puede haber varias salidas, por ejemplo una para la tienda y otra de cambio.','¿Dos salidas prueban que cobraron dos personas distintas?','No. Podrían ser dos cobros o un cobro y cambio. Usar direcciones nuevas reduce vínculos evidentes sin garantizar anonimato.'],
 ['A TXID identifies a transaction. It can have multiple outputs, such as one for the shop and one for change.','Do two outputs prove two different people got paid?','No. They could be two payments or a payment and change. Fresh addresses reduce visible links without guaranteeing anonymity.']],
 lightning:[6,
 ['Caso nuevo sin comisiones. Ana quiere enviar 3. El primer tramo permite 8 y el segundo 2. Mientras está pendiente, el resultado aún no se conoce. Al resolverse como fallido, los saldos quedan igual.','¿Serviría una ruta con capacidad de 4 y 5 en la dirección del pago?','Sí, en esta simulación. Ambos tramos admiten 3. En la práctica influyen también las comisiones y la disponibilidad.'],
 ['New case without fees. Ana wants to send 3. The first leg allows 8 and the second 2. While pending, the outcome is unknown. Once it fails, final balances are unchanged.','Would a route allowing 4 and 5 in the payment direction work?','Yes in this simulation. Both legs allow 3. Real routes also depend on fees and availability.']]
};

const route=[
 ['Cartera','Elige dinero que puedes gastar.','Wallet','Choose available funds.'],
 ['Firma','Tu clave autoriza el gasto.','Signature','Your key authorizes the spend.'],
 ['Nodo','Verifica la firma y que las entradas sigan disponibles.','Node','Checks the signature and unspent inputs.'],
 ['Mempool','Cada nodo decide qué pagos pendientes guarda.','Mempool','Each node decides which pending payments to keep.'],
 ['Minero','Arma un candidato e intenta encontrar una prueba válida.','Miner','Builds a candidate and tries to find valid proof of work.'],
 ['Cadena','Los nodos verifican el bloque. Si entra en la cadena activa, sus pagos reciben su primera confirmación.','Chain','Nodes check the block. Once on the active chain its payments get their first confirmation.']
];
const alternative=['Lightning','Otra vía. Con un canal abierto actualizamos saldos sin publicar cada compra en la cadena.','Lightning','Another path. With an open channel we update balances without publishing every purchase on-chain.'];

const assessment=[
 ['Tienes dos cantidades disponibles de 7 y 9 fichas. La mochila cuesta 12 y la comisión es 1. Dibuja o explica qué usas y qué vuelve a ti.','Necesitas ambas. De 16 salen 12 para la tienda, 1 de comisión y 3 de cambio para ti.',
 'You have two available amounts of 7 and 9 tokens. The bag costs 12 and the fee is 1. Sketch or explain what you spend and what comes back.','You need both. Of 16, the shop gets 12, the fee is 1 and your change is 3.'],
 ['La tienda recibe el mensaje. ¿Quién autorizó el gasto, quién lo revisa y quién puede proponer un bloque?','La cartera firma con tu clave. Los nodos validan. Un minero puede incluir el pago al preparar su bloque.',
 'The shop gets the message. Who authorized the spend, who checks it and who can propose a block?','Your wallet signs with your key. Nodes validate. A miner can include the payment in a candidate block.'],
 ['El nodo A guarda el pago y B no lo ve. Un minero lo muestra en su candidato. ¿Entregarías la mochila como pago confirmado? ¿Qué prueba falta?','Aún tiene cero confirmaciones. Busca el pago en un bloque aceptado de la cadena activa. Las listas de espera pueden diferir.',
 'Node A keeps the payment and B has not seen it. A miner shows it in a candidate. Would you call it confirmed? What evidence is missing?','It has zero confirmations. Find the payment in an accepted block on the active chain. Waiting lists can differ.'],
 ['La tienda acepta Lightning. Si pagas por un canal ya abierto, ¿qué vería alguien que solo consulta la cadena?','La compra actualiza saldos del canal. En la cadena puede verse la apertura o el cierre, sin una transacción por cada compra.',
 'The store accepts Lightning. If you pay using an open channel, what would someone watching only the chain see?','The purchase updates channel balances. The chain can show opening or closing without a transaction for each purchase.']
];

export function openMap(dialog,id,lang){
  const t=(es,en)=>lang?en:es,offset=lang?2:0;
  function node(tag,text){
    const item=document.createElement(tag);
    if(text!=null)item.textContent=text;
    return item;
  }
  function action(label,fn){
    const b=node('button',label);
    b.type='button';b.onclick=fn;
    return b;
  }
  const pop=node('dialog'),body=node('section'),title=node('h2',t('Mapa de Bitcoin','Bitcoin map'));
  pop.className='cl-pop cl-payment-map';pop.lang=t('es','en');
  pop.setAttribute('aria-labelledby','cl-payment-map-title');title.id='cl-payment-map-title';
  const close=action(t('Volver a clase','Back to class'),()=>pop.close());
  pop.append(close,title,body);
  const [stage,es,en]=examples[id];
  const [example,question,reason]=lang?en:es;
  function display(...items){
    body.replaceChildren(...items);
    pop.scrollTop=0;
    body.tabIndex=-1;body.focus({preventScroll:true});
  }
  function map(){
    const detail=node('p'),buttons=node('div');
    function choose(i){
      const step=i===6?alternative:route[i];
      detail.textContent=step[offset+1];
      Array.from(buttons.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    }
    for(const [i,row] of [...route,alternative].entries()){
      buttons.append(action((i===6?t('Otra vía · ','Alternative · '):(i+1)+' · ')+row[offset],()=>choose(i)));
    }
    detail.setAttribute('role','status');
    buttons.className='cl-payment-map-path';
    const explanation=node('details');
    explanation.append(node('summary',t('Comparar mi explicación','Compare my explanation')),node('p',reason));
    choose(stage);
    display(buttons,detail,node('h3',t('Ejemplo resuelto','Worked example')),node('p',example),
      node('h3',t('Ahora tú · explica por qué','Your turn · explain why')),node('p',question),explanation,
      action(t('Reto final · 5 min','Final challenge · 5 min'),()=>challenge(0,0)));
  }
  function challenge(i,score){
    if(i===assessment.length){
      display(node('h3',t('Ideas que pudiste justificar','Ideas you could justify')+' · '+score+' / '+i),
        node('p',t('Autoevaluación. Explica a otra persona qué cambiaría si la comisión subiera a 2.','Self-assessment. Tell someone what would change if the fee rose to 2.')),
        action(t('Repasar el mapa','Review the map'),map));
      return;
    }
    const step=assessment[i],result=node('div');
    const reveal=action(t('Ya lo expliqué · comparar','I explained it · compare'),()=>{
      reveal.hidden=true;
      const model=node('p',step[offset+1]);
      model.tabIndex=-1;
      result.append(model,node('p',t('¿Justificaste tu respuesta con esos datos? Si faltó algo, vuelve a explicarlo.','Did you use this evidence? If you missed something, explain it again.')),
        action(t('Sí, lo justifiqué','I justified it'),()=>challenge(i+1,score+1)),
        action(t('Necesito repasarlo','I need more practice'),()=>challenge(i+1,score)));
      model.focus();
    });
    display(node('h3',t('La mochila','The schoolbag')+' · '+(i+1)+' / '+assessment.length),
      node('p',t('Simulación. Responde en voz alta o en papel.','Simulation. Answer aloud or on paper.')),
      node('p',step[offset]),reveal,result,action(t('Volver al mapa','Back to map'),map));
  }
  pop.addEventListener('close',()=>pop.remove(),{once:true});
  dialog.append(pop);pop.showModal();map();
}