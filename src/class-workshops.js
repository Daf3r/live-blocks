// Pizarras de los doce guiones. Las escenas del curso y las exclusivas de
// los talleres comparten lienzo, controles, escalas de lectura y tinta.
import {course,journeySteps,tasks} from './class-model.js';
import {storyView,storyWord} from './class-journey.js';
import {copy} from './class-text.js';
import {words} from './class-library.js';

// Orden original de los enlaces numéricos impresos. El guion decide el orden de presentación.
export const paths={
  bitcoin:['duplicate','denomination'],
  wallet:['funds','changeBack'],
  safety:['receive','backup'],
  payment:['send','verify','relay','mineP'],
  mempool:['pool','sizeMap'],
  relay:['threshold','clash'],
  fees:['feeRate','replacement','linked','packageFee'],
  traffic:['wave','evict'],
  mining:['proof','subsidy'],
  chain:['depth','branch','receipt'],
  privacy:['trail','reuse'],
  lightning:['channel','liquidity','settle']
};

// La práctica de estos ejemplos pide predecir el resultado antes de animarlo.
// Las descripciones del dibujo son equivalentes en texto para lectores de pantalla.
const cards={
  duplicate:{
    easy:['Ana envía a Leo 1.000 sats. Dos computadoras reciben una copia del mismo mensaje de pago. En las dos se llama P.','Ana sends Leo 1,000 sats. Two computers each get a copy of the same payment message. Both copies say P.'],
    title:['¿Un pago o dos?','One payment or two?'],
    lead:['P es el pago del libro. El nodo A envía una copia a B. Compara la letra y la cantidad en las dos pantallas.','P is the book payment. Node A sends a copy to B. Compare the letter and the amount on both screens.'],
    left:['Nodo A','Node A'],right:['Nodo B','Node B'],
    before:['Los nodos A y B muestran P por 1.000 sats.','Nodes A and B show P for 1,000 sats.'],
    after:['Ambas copias muestran el mismo pago de 1.000 sats.','Both copies show the same 1,000 sat payment.'],
    action:['Comparar las copias','Compare copies'],
    ask:['¿Cuánto le paga Ana a Leo?','How much does Ana pay Leo?'],
    options:[['1.000 sats','2.000 sats'],['1,000 sats','2,000 sats']],answer:0,
    hint:['Si le mandas la misma foto del recibo a dos personas, ¿cuántas compras hiciste?','If you send the same photo of a receipt to two people, how many purchases did you make?'],
    result:['Hay un solo pago de 1.000 sats. Las copias no prueban que esté confirmado. Si Ana intenta pagar otra compra con ese mismo dinero, intenta hacer un doble gasto.','There is one 1,000 sat payment. Copies do not prove confirmation. If Ana tries to buy something else using those same funds, she is attempting a double spend.'],
    deep:['Los nodos verifican los gastos por separado. De dos pagos que gastan los mismos fondos, como máximo uno puede quedar en el historial aceptado.','Nodes check spends independently. Of two payments spending the same funds, at most one can remain in the accepted history.']
  },
  denomination:{
    easy:['Un dólar son 100 centavos. Con bitcoin también hay dos formas de escribir un precio. El libro de 1.000 sats ahora lleva una etiqueta de 0,00001 BTC.','One dollar is 100 cents. You can also write a bitcoin price in two ways. The book priced at 1,000 sats now has a tag that says 0.00001 BTC.'],
    title:['El precio del libro en sats y en BTC','The price of the book in sats and BTC'],
    lead:['Leo cambia la etiqueta del libro. Antes decía 1.000 sats y ahora dice 0,00001 BTC. BTC es la abreviatura de bitcoin. Un bitcoin tiene 100 millones de sats.','Leo changes the price tag on the book from 1,000 sats to 0.00001 BTC. BTC is short for bitcoin. There are 100 million sats in a bitcoin.'],
    left:['Satoshis','Satoshis'],right:['Bitcoin','Bitcoin'],
    before:['1 BTC equivale a 100.000.000 de sats. Queremos convertir 1.000 sats.','1 BTC equals 100,000,000 sats. Convert 1,000 sats.'],
    after:['1.000 sats equivalen a 0,00001 BTC.','1,000 sats equal 0.00001 BTC.'],
    action:['Convertir a BTC','Convert to BTC'],
    ask:['¿Cuánto vale el libro con la nueva etiqueta?','How much is the book worth with the new tag?'],
    options:[['Vale menos','Vale lo mismo'],['It is worth less','Same value']],answer:1,
    hint:['Piensa en un metro y cien centímetros.','Think of a meter and a hundred centimeters.'],
    result:['Escribe 1000 en las ocho casillas decimales desde la derecha. Completa con ceros a la izquierda. 1.000 sats = 0,00001000 BTC = 0,00001 BTC. El precio es el mismo.','Write 1000 in eight decimal places from the right. Fill the left with zeros. 1,000 sats = 0.00001000 BTC = 0.00001 BTC. The price stays the same.'],
    deep:['Para pasar de sats a BTC divide entre 100.000.000. Prueba ahora con 100.000 sats.','Divide sats by 100,000,000 to get BTC. Now try 100,000 sats.']
  },
  receive:{
    easy:['Ana quiere recibir un pago. Tiene una dirección y una llave secreta. ¿Qué le mandaría a Leo?','Ana wants to get paid. She has an address and a secret key. What should she send Leo?'],
    title:['¿Qué compartes para recibir un pago?','What can you share to get paid?'],
    lead:['Leo quiere pagarle a Ana. La dirección de Ana indica adónde enviar el dinero. Su clave privada es el secreto que le permite gastar lo que recibe.','Leo wants to pay Ana. Her address tells him where to send the money. Her private key is the secret she uses to spend what she receives.'],
    left:['Dirección','Address'],right:['Clave privada','Private key'],
    before:['A es la dirección de cobro. B es una llave privada.','A is a receiving address. B is a private key.'],
    after:['A se puede entregar al pagador. B queda bajo llave.','A can be sent to the payer. B stays locked away.'],
    action:['Mostrar qué compartir','Show what to share'],
    ask:['¿Qué necesita Leo para pagar a Ana?','What does Leo need to pay Ana?'],
    options:[['A · Dirección','B · Clave privada'],['A · Address','B · Private key']],answer:0,
    hint:['Para dejar una carta en un buzón, ¿necesitas la llave?','Do you need a key to drop a letter into a mailbox?'],
    result:['Ana puede dar una dirección de cobro a Leo. Su clave privada debe permanecer en secreto.','Ana can give Leo a receiving address. Her private key must stay secret.'],
    deep:['Usa una dirección nueva para cada cobro para reducir vínculos públicos. En clase usa siempre ejemplos inventados.','Use a fresh address for each payment to reduce public links. Always use fictional examples in class.']
  },
  backup:{
    easy:['Un desconocido pide las palabras que recuperan tu cartera. Usa solo el dibujo. Nunca escribas palabras reales.','A stranger asks for the words that restore your wallet. Use only the drawing. Never type real words.'],
    title:['¿A quién darías tu copia de seguridad?','Who should get your backup?'],
    lead:['Alguien dice ser del equipo de ayuda de tu cartera. Te pide por chat las palabras que permiten recuperar el acceso a tu dinero. Usa solo el dibujo. Nunca escribas tus palabras aquí.','Someone claiming to work for your wallet provider asks for your recovery words. These words can restore access to your money. Only use the example tiles. Never enter your words here.'],
    left:['Copia de recuperación','Recovery backup'],right:['Mensaje de soporte','Support message'],
    before:['Una copia está protegida. Un mensaje la solicita.','A backup is protected. A message requests it.'],
    after:['La copia sigue protegida. Se interrumpió la conversación.','The backup remains protected. The conversation was stopped.'],
    action:['Proteger la copia','Protect the backup'],
    ask:['¿Qué haces si te piden tus palabras por mensaje?','What do you do if someone asks for your words in a message?'],
    options:[['Enviar las palabras','Cortar el contacto'],['Send the words','Stop contact']],answer:1,
    hint:['Si alguien usa esas palabras para abrir tu cartera, ¿qué podría hacer con tu dinero?','If someone uses those words to open your wallet, what could they do with your money?'],
    result:['Cierra el chat y guarda tus palabras en secreto. Si necesitas ayuda, busca el contacto oficial por tu cuenta.','Close the chat and keep your words private. If you need help, look up the official contact details yourself.'],
    deep:['En muchas carteras esas palabras permiten recuperar las claves. Guárdalas en privado y fuera del alcance de terceros.','In many wallets those words can restore your keys. Keep them private and out of reach of others.']
  },
  threshold:{
    easy:['El pago P ofrece 3 por cada espacio. A pide al menos 1 y B pide al menos 5.','Payment P offers 3 for each space. A asks for at least 1 and B asks for at least 5.'],
    title:['¿Por qué un nodo acepta P y otro no?','Why might only one node accept P?'],
    lead:['El pago P ofrece 3 sats por cada unidad de espacio que ocupa (3 sat/vB). El nodo A guarda pagos desde 1 sat/vB. El nodo B pide al menos 5 sat/vB.','Payment P offers 3 sats for each unit of space it uses (3 sat/vB). Node A keeps payments from 1 sat/vB up. Node B requires at least 5 sat/vB.'],
    left:['Nodo A · mínimo 1','Node A · minimum 1'],right:['Nodo B · mínimo 5','Node B · minimum 5'],
    before:['El pago P se ofrece a dos nodos con mínimos distintos.','P is offered to two nodes with different thresholds.'],
    after:['A guarda P en su mempool. B lo deja fuera.','A keeps P in its mempool. B leaves it out.'],
    action:['Aplicar los mínimos','Apply the thresholds'],
    ask:['¿Qué nodo guarda P en su lista de espera?','Which node keeps P on its waiting list?'],
    options:[['Ambos nodos','Solo A'],['Both nodes','Only A']],answer:1,
    hint:['3 supera a 1, pero queda por debajo de 5.','3 is above 1 and below 5.'],
    result:['Solo A guarda P. Cada nodo elige qué pagos pendientes conserva y retransmite.','Only A keeps P. Each node chooses which pending payments to keep and relay.'],
    deep:['B aún puede aceptar un bloque válido que incluya P. Su mínimo local no es una regla de consenso.','B can still accept a valid block containing P. Its local threshold is not a consensus rule.']
  },
  replacement:{
    easy:['P y R usan las mismas fichas. R ofrece más por el mismo espacio. ¿Qué pasa si R reemplaza a P?','P and R use the same tokens. R offers more for the same space. What happens if R replaces P?'],
    title:['¿Qué cambia al reemplazar un pago?','What changes when a payment is replaced?'],
    lead:['Ana quiere subir la comisión del pago P. Prepara otra versión, R, con el mismo dinero. Las dos ocupan 200 unidades de espacio (vB). P ofrece 200 sats de comisión y R ofrece 800.','Ana wants to raise the fee on payment P. She prepares another version, R, using the same money. Each takes 200 units of space (vB). P offers a fee of 200 sats and R offers 800.'],
    left:['Original · 1 sat/vB','Original · 1 sat/vB'],right:['Reemplazo · 4 sat/vB','Replacement · 4 sat/vB'],
    before:['P y R compiten por una entrada. P paga 200 sats y R paga 800.','P and R compete for an input. P pays 200 sats and R pays 800.'],
    after:['El nodo acepta R y retira P.','The node accepts R and removes P.'],
    action:['Simular un reemplazo','Simulate replacement'],
    ask:['Si el nodo reemplaza P por R, ¿qué guarda en su lista?','If the node replaces P with R, what stays on its list?'],
    options:[['Solo R','P y R'],['Only R','P and R']],answer:0,
    hint:['Piensa en lo que pasa con la versión anterior cuando la cambias por una nueva.','Think about what happens to the old version when you replace it with a new one.'],
    result:['R sustituye a P en este nodo. Los 800 sats son la nueva comisión total. El aumento es de 600 sats.','R replaces P at this node. The new total fee is 800 sats, an increase of 600 sats.'],
    deep:['La política de reemplazo (RBF) puede exigir más condiciones. Aumentar la tarifa no garantiza confirmación.','Replacement policy (RBF) can impose other conditions. Raising the rate does not guarantee confirmation.']
  },
  packageFee:{
    easy:['Juntos necesitan 1.200 sats de comisión. U ya pone 200. ¿Cuánto falta para que viajen juntos?','They need a total fee of 1,200 sats. U already pays 200. How much more do they need to travel together?'],
    title:['¿Puede un pago ayudar a otro?','Can one payment help another?'],
    lead:['Ejemplo. 200 vB × 4 sat/vB = 800 sats. Ahora U ocupa 200 vB y paga solo 200 sats. V gasta una salida de U y ocupa 100 vB. Busca un promedio de 4 sat/vB entre ambos.','Example. 200 vB × 4 sat/vB = 800 sats. Now U uses 200 vB and pays only 200 sats. V spends an output of U and uses 100 vB. Aim for an average of 4 sat/vB across both.'],
    left:['Pagos vinculados','Linked payments'],right:['Paquete · 300 vB','Package · 300 vB'],
    before:['U ya paga 200 sats. La comisión de V está por decidir.','U already pays 200 sats. The fee for V is undecided.'],
    after:['U aporta 200 y V aporta 1.000. El paquete paga 1.200 sats.','U pays 200 and V pays 1,000. The package pays 1,200 sats.'],
    action:['Calcular la comisión','Calculate the fee'],
    ask:['¿Cuántos sats debe aportar V para llegar a la meta?','How many sats must payment V add to the fee?'],
    options:[['1.200 sats','1.000 sats'],['1,200 sats','1,000 sats']],answer:1,
    hint:['Multiplica 300 por 4 y resta lo que U ya aporta.','Multiply 300 by 4 and subtract what U already contributes.'],
    result:['V aporta 1.000 sats. Los 1.200 sats de ambos divididos entre 300 vB dan 4 sat/vB.','V contributes 1,000 sats. Together 1,200 sats divided by 300 vB gives 4 sat/vB.'],
    deep:['V usa dinero de U. Por eso a U se le llama pago padre y a V, pago hijo. Ofrecer más comisión en V puede animar al minero a incluir los dos. Esta técnica se llama CPFP.','V spends money from U, so U is the parent payment and V is the child. A higher fee on V can encourage a miner to include both. This is called CPFP.']
  },
  subsidy:{
    easy:['Mira dos bloques seguidos. El minero recibe bitcoin nuevos y las comisiones de los pagos. ¿Qué parte se reduce?','Look at two blocks in a row. A miner receives new bitcoin and payment fees. Which part shrinks?'],
    title:['¿Qué se reduce a la mitad en el halving?','What gets cut in half?'],
    lead:['Cuando un minero encuentra un bloque válido puede cobrar las comisiones y recibir bitcoins nuevos. Esa cantidad de bitcoins nuevos se llama subsidio. Mira qué pasó en el bloque 840.000.','When miners find a valid block, they can collect fees and receive new bitcoin. The new bitcoin is called the subsidy. Look at what happened at block 840,000.'],
    left:['Bloque 839.999','Block 839,999'],right:['Bloque 840.000','Block 840,000'],
    before:['El subsidio anterior era de 6,25 BTC.','The previous subsidy was 6.25 BTC.'],
    after:['El subsidio del bloque 840.000 fue de 3,125 BTC.','The subsidy for block 840,000 was 3.125 BTC.'],
    action:['Cruzar el halving','Cross the halving'],
    ask:['¿Qué parte se redujo a la mitad en el bloque 840.000?','Which part was cut in half at block 840,000?'],
    options:[['El subsidio','Las comisiones'],['The subsidy','The fees']],answer:0,
    hint:['Las comisiones las eligen quienes envían pagos.','Fees are chosen by the people sending payments.'],
    result:['El subsidio pasó de 6,25 a 3,125 BTC. Las comisiones siguen dependiendo de los pagos de cada bloque.','The subsidy went from 6.25 to 3.125 BTC. Fees still depend on the payments in each block.'],
    deep:['La regla se aplica cada 210.000 bloques. Compara la recompensa total de ambos en Bloques históricos.','The rule applies every 210,000 blocks. Compare both total rewards in Historical blocks.']
  },
  reuse:{
    easy:['Cada letra es una dirección inventada para recibir pagos. Busca la pareja que repite la misma letra.','Each letter stands for a pretend payment address. Find the pair with the same letter twice.'],
    title:['¿Qué revela repetir una dirección?','What does address reuse reveal?'],
    lead:['Cada letra representa una dirección para recibir bitcoin. En un par de recibos ves X y X. En el otro ves X e Y.','Each letter stands for a bitcoin receiving address. Compare two receipts that both show X with two that show X and Y.'],
    left:['Una dirección','One address'],right:['Dos direcciones','Two addresses'],
    before:['A la izquierda aparecen X y X. A la derecha, X e Y.','X and X appear on the left. X and Y appear on the right.'],
    after:['Solo el primer par repite la dirección X.','Only the first pair repeats address X.'],
    action:['Buscar coincidencias','Find matches'],
    ask:['¿En qué pareja se usó dos veces la misma dirección?','Which pair uses the same address twice?'],
    options:[['X e Y','X y X'],['X and Y','X and X']],answer:1,
    hint:['Busca dos letras idénticas en un mismo ejemplo.','Look for two identical letters in the same example.'],
    result:['Los dos cobros a X quedan vinculados públicamente. Por sí solos no indican el nombre de la persona.','The two payments to X are publicly linked. By themselves they do not identify a person by name.'],
    deep:['Una dirección nueva reduce esa pista. Otros datos del pago o del comercio aún pueden relacionar movimientos.','A fresh address reduces this clue. Other payment or merchant data may still link transactions.']
  },
  channel:{
    easy:['Ana tiene ocho fichas y Leo dos. Si Ana le pasa dos a Leo, ¿cómo se reparten las diez fichas?','Ana has eight tokens and Leo has two. If Ana gives Leo two, how will the ten tokens be split?'],
    title:['¿Cómo se paga por Lightning?','How do Lightning payments work?'],
    lead:['Ana y Leo usan un canal de Lightning. Ahí llevan la cuenta de sus diez fichas. Ana tiene ocho y Leo tiene dos. Ahora Ana le paga dos fichas a Leo.','Ana and Leo use a Lightning channel to keep track of ten tokens. Ana has eight and Leo has two. Now Ana pays Leo two tokens.'],
    left:['Ana','Ana'],right:['Leo','Leo'],
    before:['Ana tiene ocho fichas y Leo dos.','Ana has eight tokens and Leo has two.'],
    after:['Ana tiene seis y Leo cuatro.','Ana has six and Leo has four.'],
    action:['Pagar 2 a Leo','Pay Leo 2'],
    ask:['¿Cuántas fichas tendrá Leo después del pago?','How many tokens will Leo have after the payment?'],
    options:[['4 fichas','6 fichas'],['4 tokens','6 tokens']],answer:0,
    hint:['Leo empieza con dos y recibe otras dos.','Leo starts with two and receives two more.'],
    result:['Ana queda con 6 y Leo con 4. Actualizan el reparto dentro del canal sin publicar ese pago en un bloque.','Ana has 6 and Leo has 4. They update the balance inside the channel without publishing this payment in a block.'],
    deep:['Es un canal directo de ejemplo. Omitimos las reservas, las esperas y las comisiones.','This is an example of a direct channel. We omit reserves, delays and fees.']
  },
  liquidity:{
    easy:['Hay diez fichas entre los dos. Ana quiere enviar siete a Leo. Cuenta las que tiene de su lado.','They have ten tokens together. Ana wants to send Leo seven. Count how many are on her side.'],
    title:['¿Por qué puede fallar el siguiente pago?','Why might the next payment fail?'],
    lead:['Después de pagar, Ana tiene seis fichas y Leo tiene cuatro. Ana quiere enviarle siete más a Leo por el mismo canal.','After the payment, Ana has six tokens and Leo has four. Ana wants to send Leo seven more through the same channel.'],
    left:['Ana','Ana'],right:['Leo','Leo'],
    before:['Ana intenta pagar siete con un saldo de seis.','Ana tries to pay seven with a balance of six.'],
    after:['El pago no se hizo. Los saldos siguen en seis y cuatro.','The payment failed. The balances remain six and four.'],
    action:['Intentar pagar 7','Try to pay 7'],
    ask:['¿Puede Ana enviar siete por este canal ahora?','Can Ana send seven through this channel now?'],
    options:[['Sí, hay diez','No, tiene seis'],['Yes, ten total','No, she has six']],answer:1,
    hint:['Cuenta solo las fichas que Ana puede mover hacia Leo.','Count only the tokens Ana can move toward Leo.'],
    result:['El canal conserva diez fichas, pero Ana solo tiene seis de su lado. El reparto no cambia.','There are ten tokens in the channel, but Ana has only six on her side. The split stays the same.'],
    deep:['La liquidez depende de la dirección del pago. En una ruta de varios canales cada salto debe tener capacidad disponible.','Liquidity depends on payment direction. On a multi-channel route every hop needs available capacity.']
  },
  settle:{
    easy:['Ana y Leo cierran su canal. Cuenta las fichas de cada uno para ver cuánto recibe cada persona.','Ana and Leo close their channel. Count the tokens on each side to see how much each person gets.'],
    title:['¿Qué queda registrado al cerrar?','What gets recorded at closing?'],
    lead:['Al abrir el canal, Ana tenía 8 fichas y Leo tenía 2. Ana pagó 2 a Leo. El intento de pagar otras 7 falló. Ahora cierran el canal. En este ejemplo no hay comisiones.','When the channel opened, Ana had 8 tokens and Leo had 2. Ana paid Leo 2. Her next payment of 7 failed. They now close the channel. We leave fees out of this example.'],
    left:['Último reparto','Final split'],right:['Cadena de Bitcoin','Bitcoin blockchain'],
    before:['El reparto es de seis fichas para Ana y cuatro para Leo.','The split is six for Ana and four for Leo.'],
    after:['Un bloque incluye el cierre con dos salidas, seis y cuatro.','A block includes the closing transaction with two outputs, six and four.'],
    action:['Confirmar el cierre','Confirm the close'],
    ask:['Al cerrar, ¿cuántas fichas recibe Ana y cuántas Leo?','When they close, how many tokens do Ana and Leo each get?'],
    options:[['6 y 4','8 y 2'],['6 and 4','8 and 2']],answer:0,
    hint:['El intento de enviar siete falló. Recuerda el último pago que sí funcionó.','The attempt to send seven failed. Recall the last payment that worked.'],
    result:['El cierre confirmado reparte seis a Ana y cuatro a Leo. Los pagos intermedios no se publican uno por uno.','The confirmed close pays six to Ana and four to Leo. The intermediate payments are not published one by one.'],
    deep:['La apertura y el cierre usan la cadena de Bitcoin. Un cierre unilateral puede incluir plazos de espera.','Opening and closing use the Bitcoin blockchain. A unilateral close can involve waiting periods.']
  }
};

export function workshopHeader({lesson,lang}){
  const word=k=>copy[k][lang];
  const title=lesson.id==='mempool'?word('poolUnit'):lesson.title[lang];
  return {word,title,lang,example:word('exampleLabel')};
}

export function workshopPage(work,s,depth){
  const {lesson,lang}=work,steps=paths[lesson.id],key=steps[s.i],card=cards[key];
  const page={...workshopHeader(work),key,count:steps.length};
  const {word}=page;
  if(card){
    const value=k=>card[k][lang];
    return {...page,custom:true,question:value('title'),lead:value(depth===0?'easy':'lead'),
      captions:[value('left'),value('right'),value(s.trial?'after':'before')],
      action:value('action'),options:value('options'),correct:card.answer,ask:value('ask'),
      hint:value('hint'),result:value('result'),deep:value('deep'),attempts:1};
  }
  const i=course.findIndex(step=>step.key===key), story={...s,i};
  const phrase=k=>storyWord(story,k,word);
  return {...page,question:word(key+'Title'),lead:depth===0&&!s.numbers?words['tiny'+i][lang]:phrase('Lead'),
    captions:storyView(story,word),action:phrase(s.trial&&s.trial<journeySteps(i)?'More':'Do'),
    options:tasks.intro[i][1].map(word),correct:tasks.intro[i][2],ask:phrase('Ask'),hint:phrase('Hint'),
    result:phrase('Result'),deep:word(key+'Deep'),attempts:journeySteps(i),
    middle:s.trial&&s.trial<journeySteps(i)?phrase('Middle'):''};
}

export function practiceLink(origin,pathname,{lesson,lang},index){
  if(!Number.isInteger(index)||!paths[lesson.id]?.[index])return null;
  const url=new URL(pathname,origin);
  if(url.origin!==origin||!['http:','https:'].includes(url.protocol))return null;
  url.search=new URLSearchParams({demo:'1',learn:'work-'+lesson.id,lang:lang?'en':'es'});
  url.hash='practice-'+(index+1);
  return url.href;
}
