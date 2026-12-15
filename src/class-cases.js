// Cada caso se resuelve también sin laboratorio ni conexión. La guía incluye
// las instrucciones para repetirlo en equipo. El cierre usa la pregunta y la
// explicación del guion para que coincida con el material impreso.
import {figures,series} from './class-figures.js';
import {series as history} from './class-history.js';

// Comparar las marcas de los encabezados en UTC, incluso si el dispositivo usa otra zona.
const clocks=history[0].slice(0,2).map(({height,timestamp})=>({
  height,time:new Date(timestamp*1000).toISOString().slice(11,19)
}));

function challenge(correct,es,en){
  return [es,en].map(([question,lead,a,b,hint,result])=>({question,lead,options:[a,b],correct,hint,result}));
}
function exit(correct,es,en){
  return [es,en].map(([a,b,hint])=>({options:[a,b],correct,hint}));
}

function pictured(objects,make,...args){
  const pictures=figures(objects);
  return make(...args).map(task=>({...task,pictures}));
}

// Ambas carteras muestran el mismo saldo en dos unidades al comprobar.
function balances(sats,correct,es,en,subtract){
  const pictures=series('balance',...sats.map(n=>n===Math.max(...sats)?'stacks':'stack'));
  return challenge(correct,es,en).map(task=>({...task,pictures,sats,subtract}));
}

export const cases={
  bitcoin:{
    demonstrate:balances([1000000,100000],1,
      ['¿Cómo paso de sats a BTC?','Ana tiene 100.000 sats. Para ver su saldo en BTC, divide entre 100 millones. ¿Cuál de las dos carteras muestra su saldo?','0,01 BTC','0,001 BTC','Escribe los sats desde la derecha en ocho casillas. Completa las casillas vacías con ceros a la izquierda.','100.000 sats son 0,00100000 BTC. Si quitas los cinco ceros del final, el saldo sigue siendo el mismo. Queda 0,001 BTC.'],
      ['How do I convert sats to BTC?','Ana has 100,000 sats. Divide by 100 million to see her balance in BTC. Which wallet shows her balance?','0.01 BTC','0.001 BTC','Fill eight decimal places from the right with the sats. Put zeros in the empty places on the left.','100,000 sats is 0.00100000 BTC. Drop the five zeros at the end. The balance is still the same, 0.001 BTC.']),
    pair:pictured('spent copy',challenge,0,
      ['¿Aceptas el segundo pago?','Ana pagó el libro con la moneda número 7. Ahora quiere comprar un lápiz con esa misma moneda. ¿Qué haces con el segundo pago?','Rechazar el segundo','Anotarlo otra vez','La moneda 7 ya aparece como gastada en la lista.','La moneda 7 ya se gastó. Intentar usar el mismo dinero en dos compras se llama intento de doble gasto.'],
      ['Do you accept the second payment?','Ana paid for the book with coin 7. Now she wants a pencil using that same coin. What do you do with the second payment?','Reject the second one','Record it again','Coin 7 is already marked as spent.','Coin 7 has already been spent. Trying to spend the same money twice is a double-spend attempt.']),
    extend:pictured('network wallet',challenge,1,
      ['¿Dónde está el pago de Ana?','Ana aprueba el pago en su teléfono. Eso se llama firmar. Todavía no tiene internet y no lo ha enviado. ¿Quién tiene el mensaje?','Toda la red','Solo el teléfono','Piensa en un mensaje escrito con el teléfono en modo avión.','Por ahora el pago solo está en el teléfono de Ana. Las demás computadoras lo podrán revisar cuando lo reciban.'],
      ['Where is Ana’s payment?','Ana approves the payment on her phone. That’s called signing. She’s offline and hasn’t sent it. Where is the message?','The whole network','Only the phone','Think of typing a message in airplane mode.','Only Ana’s phone has it. Other computers can check it once they receive it.']),
    discuss:pictured('receipt fee',challenge,0,
      ['¿Son dos compras o dos copias?','Ves dos recibos por el mismo precio. ¿Qué dato te ayuda a comprobar si corresponden al mismo pago?','El código del pago','Solo el precio','Dos personas pueden pagar el mismo precio. Busca un dato único de cada pago.','Cada pago tiene un código llamado identificador. Dos compras distintas pueden costar lo mismo.'],
      ['Two purchases or two copies?','You see two receipts for the same amount. What helps you check whether they show the same payment?','Payment ID','Price alone','Two people can pay the same price. Look for a code that’s unique to the payment.','Each payment has a code called its transaction ID. Different purchases can cost the same.']),
    exit:pictured('copy stack',exit,1,['Sí, son dos pagos','No, son 1.000 sats','Cuenta los gastos distintos, no las hojas.'],['Yes, two payments','No, just 1,000 sats','Count distinct spends instead of sheets.'])
  },
  wallet:{
    demonstrate:pictured('message block',challenge,0,
      ['¿Qué falta para que otros vean el pago?','Ana ya firmó el pago en su cartera. ¿Qué tiene que hacer para que las computadoras de la red puedan revisarlo?','Enviar el pago','Esperar un bloque','Los demás necesitan recibir el mensaje para poder leerlo.','Al firmar, Ana da permiso. Al enviar el mensaje, permite que los nodos lo revisen.'],
      ['How can others see the payment?','Ana signed the payment in her wallet. What must she do so computers on the network can check it?','Send the payment','Wait for a block','Others need to receive the message to read it.','Signing gives permission. Sending the message lets nodes check it.']),
    pair:pictured(series('tokens',3,2),challenge,1,
      ['¿Cuánto le devuelven a Ana?','Ana usa 20 fichas. Leo recibe 15 y la comisión cuesta 3. ¿Cuánto le queda a Ana de cambio?','3 fichas','2 fichas','Resta primero 15 de 20 y luego las 3 de comisión.','20 − 15 − 3 = 2. Ana recupera 2 fichas. Las otras 18 se reparten entre Leo y la comisión.'],
      ['How much change does Ana get?','Ana uses 20 tokens. Leo gets 15 and the fee is 3. What is Ana’s change?','3 tokens','2 tokens','Take 15 away from 20, then subtract the fee of 3.','20 − 15 − 3 = 2. Ana gets 2 tokens back. The other 18 cover Leo’s payment and the fee.']),
    extend:balances([5000,2000],0,
      ['¿Cuánto pagó de comisión?','Ana usa 20.000 sats y Leo recibe 15.000. Ana olvidó indicar el cambio. Si 100 millones de sats son 1 BTC, ¿cuánto se pagó de comisión en BTC?','0,00005 BTC','0,00002 BTC','Resta 15.000 de 20.000 y divide la diferencia entre 100 millones.','La diferencia completa se paga como comisión. Son 5.000 sats, es decir, 0,00005 BTC.'],
      ['How much was the fee?','Ana uses 20,000 sats. Leo gets 15,000 and Ana forgets her change. With 100 million sats in 1 BTC, what is the fee in BTC?','0.00005 BTC','0.00002 BTC','Subtract 15,000 from 20,000 and divide the difference by 100 million.','The whole difference becomes the fee. That’s 5,000 sats, or 0.00005 BTC.'],[20000,15000]),
    discuss:pictured(series('inputs',[5,7],[12]),challenge,1,
      ['¿Qué pago ocupa menos espacio?','Tienes que reunir 12 fichas. Puedes usar un pago anterior de 12 o juntar dos de 5 y 7. Si todos son del mismo tipo, ¿qué opción suele ocupar menos?','Gastar 5 y 7','Gastar solo 12','Cada entrada añade datos que hay que verificar.','Usar solo el de 12 suele ocupar menos. Cada pago anterior que usas añade datos al mensaje. A cada uno se le llama entrada.'],
      ['Which payment takes less space?','You need 12 tokens. You can use one earlier payment of 12 or two of 5 and 7. For the same type of payment, which usually takes less space?','Spend 5 and 7','Spend only 12','Each input adds data to check.','Using just 12 usually saves space. Each earlier payment you use adds data to the message. Each is called an input.']),
    exit:pictured(series('tokens',5,2),exit,0,['5 fichas','2 fichas','Resta lo que recibe Leo del total que usa Ana.'],['5 tokens','2 tokens','Subtract what Leo receives from the total Ana spends.'])
  },
  safety:{
    demonstrate:pictured('address backup',challenge,1,
      ['¿Qué recupera tu cartera?','Pierdes el teléfono. Tu cartera se puede recuperar con sus palabras de recuperación. ¿Qué debes tener guardado en privado?','Una dirección','Las palabras secretas','Una dirección te permite recibir dinero. Piensa qué dato permite recuperar la cartera entera.','El PIN protege el teléfono. En este ejemplo, el respaldo con las palabras recupera las claves de la cartera. Nunca compartas palabras reales.'],
      ['What restores your wallet?','You lose your phone. This wallet can be restored with its recovery words. What should you keep private and safe?','An address','Recovery words','An address lets you receive money. Which detail restores the whole wallet?','The PIN protects the phone. Here the backup with the recovery words restores the wallet keys. Never share real words.']),
    pair:pictured('search chat',challenge,0,
      ['¿Es de verdad el equipo de ayuda?','Alguien dice que trabaja para tu cartera y te manda un enlace. ¿Cómo puedes comprobar quién es sin confiar en ese mensaje?','Buscar la web oficial','Usar su enlace','Quien manda el mensaje también eligió el enlace.','Cierra el chat. Busca por tu cuenta el sitio oficial que ya conoces. Mantén en secreto tus palabras de recuperación.'],
      ['Is it really support?','Someone claims to work for your wallet provider and sends a link. How can you check without relying on the message?','Find the official site','Use the link','The sender chose the link too.','Close the chat. Use the official site you already know. Keep your recovery words private.']),
    extend:pictured('block wallet',challenge,1,
      ['¿Cuándo hace falta la clave privada?','Ana va a enviar un pago. Después, otras computadoras revisarán el bloque. ¿En cuál de esos momentos hace falta la clave privada de Ana?','Al verificar un bloque','Al firmar en la cartera','La firma se comprueba con información pública.','La clave se usa dentro de la cartera para firmar. Las otras computadoras pueden comprobar la firma sin conocer la clave privada.'],
      ['When is the private key needed?','Ana sends a payment. Other computers will check the block later. Which step needs Ana’s private key?','Verifying a block','Signing in the wallet','A signature is verified with public information.','The wallet uses the key to sign. Other computers can check the signature without knowing the private key.']),
    discuss:pictured('backup receipt',challenge,0,
      ['¿Qué podría dejar tu dinero en manos de otra persona?','Una foto muestra un recibo. Otra muestra todas las palabras que recuperan la cartera. ¿Cuál podría permitir a otra persona gastar el dinero?','Foto de las palabras','Foto del recibo','¿Cuál de las dos fotos permitiría abrir la cartera en otro teléfono?','Quien tenga esas palabras podría recuperar la cartera. El recibo revela datos del pago, pero por sí solo no permite gastar.'],
      ['Which photo could give someone access?','One photo shows a receipt. The other shows all the words needed to restore a wallet. Which could let someone spend the money?','Photo of the words','Photo of the receipt','Which photo would let someone restore the wallet on another phone?','Someone with those words could restore the wallet. A receipt reveals payment details but cannot authorize spending on its own.']),
    exit:pictured('person lock',exit,1,['Quien envía','Nadie','Para enviarte dinero, basta con saber adónde mandarlo.'],['The sender','Nobody','To pay you, someone only needs to know where to send the money.'])
  },
  payment:{
    demonstrate:pictured('pool block',challenge,0,
      ['¿Ya se confirmó el pago?','Un minero quiere incluir P en el próximo bloque. Todavía está preparando ese bloque. ¿Qué estado debe ver Leo?','Pendiente','Confirmado','Una propuesta todavía puede cambiar.','P sigue pendiente. Su primera confirmación llega cuando entra en un bloque que la red acepta.'],
      ['Is the payment confirmed yet?','A miner plans to include P in the next block. The block is still being built. What should Leo see?','Pending','Confirmed','A candidate can still change.','P is pending. Its first confirmation comes when it appears in an accepted block.']),
    pair:pictured('block pool',challenge,1,
      ['¿Qué puede decir la tienda?','La computadora de la tienda ya vio el pago de Ana. No aparece todavía en ningún bloque. ¿Qué aviso corresponde?','Compra confirmada','Pago detectado','¿La computadora solo vio el mensaje o ya lo encontró en un bloque?','La tienda detectó el pago. Para anunciar que está confirmado, debe encontrarlo en un bloque aceptado.'],
      ['What can the shop say?','The shop’s computer has seen Ana’s payment. It hasn’t appeared in any block yet. Which message fits?','Purchase confirmed','Payment detected','Did the computer just see a message or find it in a block?','The shop detected the payment. To call it confirmed, it needs to find it in an accepted block.']),
    extend:pictured('clock offline',challenge,0,
      ['¿Pueden tener razón los dos?','El nodo A dice «ya vi el pago». B dice «aún no lo veo». ¿Es posible que ambos digan la verdad al mismo tiempo?','Sí, tarda en llegar','No, es un fallo','Imagina que el mensaje sigue viajando hacia B.','El mensaje tarda en viajar. A puede tenerlo unos segundos antes que B.'],
      ['Can both be right?','Node A says “I’ve seen the payment”. Node B says “I haven’t seen it yet”. Can both be right at the same time?','Yes, messages take time','No, it’s a fault','Imagine the message is still on its way to B.','Messages take time to travel. A may see the payment a few seconds before B.']),
    discuss:pictured('twoNodes block',challenge,1,
      ['¿Qué prueba una confirmación?','Quieres comprobar que el pago P tiene su primera confirmación. ¿Qué prueba te sirve?','Dos nodos vieron P','P en bloque aceptado','Ver un mensaje y verlo dentro de un bloque son cosas distintas.','Ver un pago en dos computadoras solo indica que el mensaje llegó a las dos. Lo que cuenta es encontrarlo en un bloque aceptado.'],
      ['What proves a confirmation?','You want to check that payment P has its first confirmation. What evidence counts?','Two nodes saw P','P in an accepted block','Seeing a message and seeing it in a block are different things.','Seeing the payment on two computers only shows it reached both. A confirmation needs P in an accepted block.']),
    exit:pictured('message twoBlocks',exit,0,['Un pago conocido','Dos confirmaciones','Cuenta bloques, no copias del mensaje.'],['One known payment','Two confirmations','Count blocks, not copies of the message.'])
  },
  mempool:{
    demonstrate:pictured('colors coin',challenge,0,
      ['¿Por qué cambió el color?','El mapa usaba colores para mostrar las tarifas. Ahora los usa para mostrar el tiempo de espera. El pago sigue igual. ¿Qué cambió?','Qué indica el color','La cantidad pagada','Al cambiar la vista, el pago sigue teniendo el mismo precio.','Cambió lo que significa el color. El mismo cuadro ahora indica cuánto tiempo lleva esperando el pago.'],
      ['Why did the color change?','Colors used to show fee rates. Now they show waiting time. The payment stayed the same. What changed?','What the color means','The payment amount','Switching views leaves the amount paid unchanged.','The meaning of the color changed. The same square now shows how long the payment has waited.']),
    pair:pictured(series('queue',6,10),challenge,1,
      ['¿Cuántos pagos quedan en la fila?','Esperaban 9 pagos. Llegaron 4 más. Después, un bloque confirmó 3. ¿Cuántos siguen esperando?','6 pagos','10 pagos','Primero suma los 4 que llegaron a los 9 que ya estaban. Luego quita 3.','Primero había 9 + 4 = 13. Al salir 3 quedan 10. La fila creció porque llegaron más pagos de los que salieron.'],
      ['How many payments are still waiting?','There were 9 waiting. Another 4 arrived. Then a block confirmed 3. How many are still waiting?','6 payments','10 payments','Add the 4 arrivals to the 9 already waiting. Then remove 3.','First there were 9 + 4 = 13. Removing 3 leaves 10. More payments arrived than left.']),
    extend:pictured('pool block',challenge,0,
      ['¿Qué cambia si ofreces más?','En este ejemplo caben 9 pagos. Se eligen primero los que ofrecen más por espacio. Si A sube su oferta, ¿qué puede cambiar?','La posición de A','El espacio del bloque','Hay nueve plazas durante todo el experimento.','A puede adelantarse a otro pago. En el bloque siguen cabiendo los mismos 9 pagos del ejemplo.'],
      ['What if you offer more?','There is room for 9 payments here. Higher offers per space go first. If A raises its offer, what can change?','The rank of A','Block capacity','There are nine slots throughout the experiment.','A can move ahead of another payment. The block in this example still holds 9 payments.']),
    discuss:pictured('receipt compare',challenge,1,
      ['¿Son los mismos seis pagos?','Dos nodos tienen seis pagos en espera cada uno. ¿Cómo compruebas si son exactamente los mismos pagos?','Contar de nuevo','Comparar sus listas','Dos grupos pueden tener igual tamaño y miembros diferentes.','Compara los pagos uno por uno. Dos listas pueden tener el mismo tamaño y contener pagos diferentes.'],
      ['Are they the same six payments?','Two nodes have six payments waiting each. How can you tell whether they have the exact same payments?','Count again','Compare the lists','Two groups can be equally large with different members.','Compare them one at a time. Lists can be the same size and still contain different payments.']),
    exit:pictured('block pool',exit,0,['Ver P en un bloque activo','Ya no ver P en la fila','Un nodo puede dejar de guardar un pago por varios motivos.'],['P in an active block','P gone from the queue','A node can drop a payment for several reasons.'])
  },
  relay:{
    demonstrate:pictured(series('nodeSet','A','AB'),challenge,1,
      ['¿Quién comparte el pago P?','P ofrece 3 sat/vB. Los nodos A, B y C piden como mínimo 1, 3 y 5 respectivamente. ¿Cuáles lo pasan a otros nodos?','Solo A','A y B','Una tarifa igual al mínimo sí lo alcanza.','A pide 1 y B pide 3. Los dos aceptan la oferta de 3. C pide 5 y no la acepta.'],
      ['Which nodes share payment P?','P offers 3 sat/vB. A asks for at least 1, B for 3 and C for 5. Which nodes pass P on?','Only A','A and B','A rate equal to the minimum meets it.','Both A and B accept an offer of 3. C needs 5 and does not pass P on.']),
    pair:pictured(series('nodeSet','B','A'),challenge,0,
      ['¿Puede llegar por otro camino?','A perdió la conexión. B sí está conectado al minero. B acepta pagos desde 3 sat/vB y recibe P con esa tarifa. ¿Puede pasarle P al minero?','Sí, por B','No, necesita A','¿Sigue conectado B con el minero? ¿Es suficiente una oferta de 3?','B sigue conectado y P alcanza el mínimo de B. Que A se desconecte no corta ese camino.'],
      ['Is there another path?','A went offline. B is still connected to the miner. B accepts 3 sat/vB or more and P offers exactly 3. Can B pass P to the miner?','Yes, through B','No, it needs A','Is B connected to the miner? Does an offer of 3 meet B’s minimum?','B is connected and P meets its minimum. Losing A doesn’t break that path.']),
    extend:pictured('conflict twoPayments',challenge,0,
      ['¿Se pueden aceptar los dos pagos?','Ana intenta usar la misma moneda para comprar un libro y unos zapatos en dos pagos distintos. ¿Qué ocurre con esos pagos?','Compiten entre sí','Pueden pasar los dos','Cada moneda se puede gastar una sola vez.','La misma moneda solo se puede gastar una vez. Los dos pagos compiten por usarla.'],
      ['Can both payments go through?','Ana tries to spend one coin on a book and again on shoes. What does that mean for the two payments?','They compete','Both can go through','A coin can only be spent once.','A coin can only be spent once. The two payments compete for it.']),
    discuss:pictured('fee coin',challenge,1,
      ['¿Qué bloque debe rechazar el nodo?','Un bloque tiene un pago con tarifa baja. En otro se usa dos veces la misma moneda. Todo lo demás está bien. ¿Cuál rompe las reglas de Bitcoin?','El de tarifa baja','El de doble gasto','Cada nodo puede pedir una tarifa distinta. Todos comprueban que el dinero no se gaste dos veces.','Gastar la misma moneda dos veces rompe las reglas. Un pago válido puede entrar en un bloque aunque el nodo pida más tarifa para su lista de espera.'],
      ['Which block must a node reject?','One block has a low-fee payment. Another spends the same coin twice. Everything else checks out. Which breaks Bitcoin’s rules?','Low-fee block','Double-spend block','Nodes can ask for different fee rates. They all check for double spending.','Spending a coin twice breaks the rules. A valid low-fee payment can be in a block even if a node would leave it off its waiting list.']),
    exit:pictured('fee block',exit,1,['Sí, por su mínimo','No, el bloque es válido','Un nodo puede pedir una tarifa para su lista de espera. Las reglas de los bloques son las mismas para todos.'],['Yes, below minimum','No, the block is valid','Nodes may set their own fee rates for their waiting lists. The rules for valid blocks apply to everyone.'])
  },
  fees:{
    demonstrate:pictured(series('tokens',6,8),challenge,1,
      ['¿Cuánto debe ofrecer en total?','El pago ocupa 200 vB. Ana quiere pagar 4 sats por cada vB. ¿Cuánto debe ofrecer de comisión por el pago completo?','600 sats','800 sats','Multiplica lo que ocupa el pago por lo que cuesta cada vB.','200 × 4 = 800 sats. Esa es la comisión completa, aunque antes ofreciera menos.'],
      ['What is the total fee?','The payment takes up 200 vB. Ana wants to offer 4 sats per vB. How many sats should she offer for the whole payment?','600 sats','800 sats','Multiply the payment size by the price per vB.','200 × 4 = 800 sats. This is the whole fee, even if the earlier offer was lower.']),
    pair:pictured('message sign',challenge,0,
      ['¿Qué puede hacer Leo si el pago tarda?','Leo puede usar el dinero que está por recibir de Ana. ¿Qué puede intentar para animar a un minero a incluir el pago de Ana?','Hacer otro pago','Firmar por Ana','Solo Ana puede dar permiso para gastar su dinero. Leo puede usar el pago que va a recibir.','Leo puede crear un segundo pago que depende del primero. Se llama pago hijo. Una comisión alta en el segundo puede hacer más atractivos los dos juntos.'],
      ['What can Leo do if a payment is slow?','Leo can spend the money he is about to receive from Ana. How could he encourage a miner to include her payment?','Make a new payment','Sign for Ana','Only Ana can spend her money. Leo can use what he is about to receive.','Leo can make a second payment that needs the first one. This is a child payment. A high fee on the child can make both more attractive together.']),
    extend:pictured(series('area',[1,4],[2,2]),challenge,1,
      ['¿Qué opción paga más comisión?','Caben 400 vB. A ocupa 400 y ofrece 1 sat por vB. B y C ocupan 200 cada uno y ofrecen 2 y 3 sats por vB. ¿Qué opción da más sats?','Solo A','B y C','Multiplica el tamaño de cada pago por su tarifa. Después compara A con la suma de B y C.','A ofrece 400 sats. B ofrece 400 y C ofrece 600. B y C juntos pagan 1.000 sats por el mismo espacio.'],
      ['Which choice pays more?','There is room for 400 vB. A uses 400 at 1 sat/vB. B and C each use 200 at 2 and 3 sat/vB. Which choice pays more sats?','A alone','B and C','Multiply each payment’s size by its rate. Compare A with B and C together.','A pays 400 sats. B pays 400 and C pays 600. Together B and C pay 1,000 sats for the same space.']),
    discuss:pictured(series('tokens',6,7),challenge,0,
      ['¿Cuánto falta para llegar a 4 sat/vB?','El primer pago ocupa 200 vB y ofrece 200 sats. El segundo ocupa 150 vB. ¿Qué comisión debe pagar el segundo para alcanzar entre los dos 4 sat/vB?','1.200 sats','1.400 sats','Calcula primero la meta de 350 vB y descuenta lo ya pagado.','Juntos ocupan 350 vB. Se necesitan 350 × 4 = 1.400 sats. Como el primero ya ofrece 200, al segundo le tocan 1.200.'],
      ['How much more do they need?','The first payment takes 200 vB and offers 200 sats. The second uses 150 vB. What fee must the second pay for the pair to reach 4 sat/vB?','1,200 sats','1,400 sats','Find the target for 350 vB and subtract the existing fee.','Together they use 350 vB. They need 350 × 4 = 1,400 sats. The first offers 200, leaving 1,200 for the second.']),
    exit:pictured('block chart',exit,1,['Sí, reserva espacio','No, es una estimación','Pueden llegar nuevas transacciones antes del bloque.'],['Yes, reserves space','No, an estimate','New transactions can arrive before the block.'])
  },
  traffic:{
    demonstrate:pictured(series('rate',5,4),challenge,0,
      ['¿Qué oferta gana el último lugar?','El último pago que cabe ofrece 4 sat/vB. Solo en este juego gana el primero en llegar si empatan. ¿Qué oferta supera la suya?','5 sat/vB','4 sat/vB','Si A ofrece 4 hay empate. Para pasar delante tiene que ofrecer más.','Con 4 hay empate y A sigue esperando. Con 5 supera la oferta anterior y entra en este ejemplo.'],
      ['Which offer wins the last spot?','The last payment that fits offers 4 sat/vB. In this game only, the first arrival wins ties. Which offer beats it?','5 sat/vB','4 sat/vB','At 4 there is a tie. A must offer more to move ahead.','At 4, A ties and still waits. At 5 it beats the earlier offer in this example.']),
    pair:pictured(series('queue',1,3),challenge,1,
      ['¿Qué queda después de tres rondas?','La fila está vacía. En cada ronda llegan 10 pagos y se confirman 9. ¿Cuántos siguen esperando al terminar la tercera ronda?','1 pago','3 pagos','Lo que sobra de una ronda pasa a la siguiente.','Después de la primera queda 1. Después de la segunda quedan 2. Al acabar la tercera quedan 3.'],
      ['What’s left after three rounds?','The line starts empty. Each round 10 payments arrive and 9 are confirmed. How many are waiting after round three?','1 payment','3 payments','Leftovers carry forward to the next round.','One is left after round one. Two are left after round two and three after round three.']),
    extend:pictured(series('area',[2,2],[1,4]),challenge,1,
      ['¿Qué bloque ocupa más espacio?','En un bloque hay un pago de 400 vB. En otro hay dos de 200 vB cada uno. Compara el espacio que usan los pagos.','El de dos pagos','Ocupan lo mismo','Suma el tamaño de las piezas en cada caso.','Los dos usan 400 vB. En el segundo, 200 + 200 también suman 400.'],
      ['Which block uses more space?','One block has a single 400 vB payment. Another has two 200 vB payments. Compare the space the payments use.','Two payments','Same space','Add up the sizes in each case.','Both use 400 vB. In the second block, 200 + 200 also gives 400.']),
    discuss:pictured(series('area',[2,4],[6,1]),challenge,0,
      ['¿Qué fila necesita más espacio?','Una fila tiene 6 pagos de 100 vB cada uno. Otra tiene 2 pagos de 400 vB cada uno. ¿Cuál ocupa más en total?','Dos de 400 vB','Seis de 100 vB','Compara los totales antes de contar bloques.','La primera ocupa 600 vB y la segunda 800 vB. Una fila con menos pagos puede ocupar más espacio.'],
      ['Which line needs more room?','One line has six payments of 100 vB each. Another has two of 400 vB each. Which uses more space overall?','Two at 400 vB','Six at 100 vB','Compare totals before counting blocks.','The first uses 600 vB and the second uses 800 vB. A shorter line can take more space.']),
    exit:pictured('pool block',exit,0,['No, cambia el orden','Sí, cabe uno más','Cuenta las plazas antes y después.'],['No, order changes','Yes, one more fits','Count slots before and after.'])
  },
  mining:{
    demonstrate:pictured('block block',challenge,1,
      ['¿En qué bloque ganó más el minero?','En el bloque 839.999 recibió 6,25 BTC nuevos y cerca de 1,04 en comisiones. En el 840.000 recibió 3,125 nuevos y cerca de 37,63 en comisiones. Compara los totales.','Bloque 839.999','Bloque 840.000','Suma el subsidio y las comisiones de cada bloque.','En el primero ganó cerca de 7,29 BTC. En el segundo superó los 40 BTC gracias a las comisiones.'],
      ['Which block paid the miner more?','Block 839,999 paid 6.25 new BTC plus about 1.04 in fees. Block 840,000 paid 3.125 new BTC plus about 37.63 in fees. Compare the totals.','Block 839,999','Block 840,000','Add the subsidy and fees for each block.','The first paid about 7.29 BTC. The second paid over 40 BTC because of the fees.']),
    pair:pictured(series('dice',2,1),challenge,0,
      ['¿Qué es más difícil con dados?','Una persona intenta sacar un 1 con un dado. Otra quiere sacar dos unos a la vez con dos dados. ¿Qué suele requerir más intentos?','Dos unos a la vez','Un solo uno','Con dos dados, los dos tienen que mostrar un 1 en el mismo turno.','Con un dado hay una posibilidad entre 6. Con dos dados, sacar dos unos a la vez es una entre 36.'],
      ['Which dice roll is harder?','One person tries to roll a one with one die. Another wants two ones at once using two dice. Which usually takes more tries?','Two ones together','One single one','Both dice must show a one on the same roll.','One die gives a 1 in 6 chance. Two ones together have a 1 in 36 chance.']),
    extend:pictured('block block',challenge,1,
      ['¿Puede pasar un bloque con un pago inválido?','El minero encontró una prueba de trabajo válida, pero su bloque gasta la misma moneda dos veces. ¿Qué debe hacer el nodo?','Aceptar el bloque','Rechazar el bloque','La prueba de trabajo es una de varias comprobaciones.','Debe rechazar el bloque. También tiene que comprobar que todos sus pagos respetan las reglas.'],
      ['Can a block with an invalid payment pass?','A miner found valid proof of work, but the block spends one coin twice. What should the node do?','Accept the block','Reject the block','Proof of work is one of several checks.','Reject the block. Its payments must also follow the rules.']),
    discuss:pictured('coin wallet',challenge,0,
      ['¿Qué parte se podía predecir?','Al llegar el halving en 2020 el total que ganó el minero bajó. En 2024 subió. ¿Qué parte sabíamos que iba a bajar en ambos años?','La caída del subsidio','La caída del total','Comparen por separado las dos fuentes de ingresos.','El subsidio, la cantidad de bitcoin nuevo, se redujo a la mitad. Las comisiones dependen de los pagos de cada bloque.'],
      ['What was predictable?','The miner’s total reward fell at the 2020 halving but rose at the 2024 halving. What did we know would fall both times?','The subsidy cut','A lower total','Compare the two income sources separately.','The subsidy, the amount of new bitcoin, halved. Fees depend on the payments in each block.']),
    exit:pictured('fee bitcoin',exit,1,['Bajaron las comisiones','Bajó el subsidio','El halving cambia la cantidad de bitcoin nuevo que recibe el minero.'],['Fees were halved','The subsidy halved','The halving changes the amount of new bitcoin a miner gets.'])
  },
  chain:{
    demonstrate:pictured('pool block',challenge,0,
      ['¿El pago P ya tiene una confirmación?','Dos mineros preparan bloques distintos. Solo uno incluye P. Se acepta el bloque que no tiene P. ¿Cuántas confirmaciones recibe P?','Cero','Una','Revisa el contenido del bloque aceptado.','P sigue sin confirmaciones. Que alguien quiera incluirlo no basta. Tiene que estar en el bloque que se acepta.'],
      ['Does P have a confirmation yet?','Two miners prepare different blocks. Only one includes P. The block without P is accepted. How many confirmations does P get?','Zero','One','Check what the accepted block contains.','P still has zero confirmations. The accepted block must actually include P.']),
    pair:pictured(series('linked',3,4),challenge,1,
      ['¿Qué camino sigue el nodo?','Después del bloque 99 hay dos caminos. A llega al 102 y B al 103. Cada bloque es válido y aporta el mismo trabajo. ¿Qué camino suma más trabajo?','La rama A','La rama B','Aquí cada bloque añade el mismo trabajo. Cuenta los bloques después del 99.','Desde el 99, A añade 3 bloques y B añade 4. Como cada uno aporta el mismo trabajo, el nodo sigue B.'],
      ['Which path does the node follow?','Two paths start after block 99. A reaches 102 and B reaches 103. Each block is valid and adds equal work. Which path has more work?','Branch A','Branch B','Each block adds the same work here. Count the blocks after 99.','A adds three blocks after 99 and B adds four. Since each adds equal work, the node follows B.']),
    extend:pictured(series('timer',20,600),challenge,0,
      ['¿Cuánto se llevan estos dos relojes?','Dos bloques seguidos del mismo día. ¿Cuántos segundos separan las horas que anotaron los mineros?','20 segundos','10 minutos','La hora y los minutos coinciden. Compara los segundos a la derecha.','43 − 23 = 20 segundos. La diferencia entre las marcas no mide cuánto tardó la minería ni cuánto tiempo pasó entre las llegadas al nodo.'],
      ['How far apart are the two clocks?','Two consecutive blocks on the same day. How many seconds separate the times recorded by the miners?','20 seconds','10 minutes','The hours and minutes match. Compare the seconds on the right.','43 − 23 = 20 seconds. The gap between timestamps measures neither mining duration nor the time between arrivals at a node.'])
      .map(task=>({...task,clocks})),
    discuss:pictured('clock chain',challenge,1,
      ['¿Cuándo entregarías la compra?','Vendes un lápiz y también una computadora cara. ¿Qué te ayuda a decidir cuánto esperar antes de entregar cada pedido?','Esperar diez minutos','Valorar riesgo y bloques','El tiempo transcurrido no indica cuántos bloques llegaron.','Piensa en lo que arriesgas y mira las confirmaciones reales. En diez minutos pueden llegar varios bloques o ninguno.'],
      ['When would you hand over the order?','You sell a pencil and an expensive computer. What helps you decide how long to wait before handing each one over?','Wait ten minutes','Weigh risk and blocks','Elapsed time cannot tell you how many blocks arrived.','Consider what you risk and check actual confirmations. Ten minutes might bring several blocks or none.']),
    exit:pictured('search chain',exit,0,['No, revisa la rama activa','Sí, conserva las tres','Busca si P también se incluyó en la nueva rama.'],['No, check active chain','Yes, it keeps all three','Check if P also appears on the new branch.'])
  },
  privacy:{
    demonstrate:pictured('address person',challenge,0,
      ['¿Qué te dicen estos dos pagos?','En el registro público ves dos pagos que llegan a la dirección X. ¿Qué puedes decir con seguridad?','Se repite el destino','Conoces su nombre','Distingue la dirección del nombre de una persona.','La dirección X aparece dos veces. El registro por sí solo no te dice el nombre de quien la usa.'],
      ['What do two payments tell you?','The public record shows two payments to address X. What do you know for sure?','Repeated destination','You know their name','Separate an address from a person’s name.','X appears twice. The record alone doesn’t name the person using it.']),
    pair:pictured('clock receipt',challenge,1,
      ['¿Qué dato permite encontrar la transacción?','Borraste el nombre de un recibo. Quedaron la hora y el código de la transacción. ¿Qué dato identifica esa transacción?','La hora','El TXID','Muchos pagos pueden ocurrir a la misma hora. Busca el código de esa transacción.','El TXID identifica la transacción. Puede tener varias salidas, incluso para distintas personas. La hora por sí sola no basta.'],
      ['What lets you find the transaction?','You hid the name on a receipt. The time and the transaction code remain. Which identifies that transaction?','The time','The TXID','Many payments can happen at the same time. Look for a unique code.','The TXID identifies the transaction. It may have several outputs, even for different people. Time alone is not enough.']),
    extend:pictured('address address',challenge,0,
      ['¿Cómo evitas repetir una dirección?','Una tienda va a cobrar dos pedidos. Su cartera puede crear una dirección nueva cuando la necesita. ¿Cómo evita que los dos cobros lleguen al mismo destino?','Una dirección por cobro','Una dirección fija','Compara X e Y con X y X.','Usar una dirección nueva en cada cobro evita esa coincidencia. Otras pistas aún podrían relacionar los pagos.'],
      ['How can you avoid repeating an address?','A shop is about to receive two payments. Its wallet can create new addresses. How can the shop avoid using the same destination twice?','Fresh address each time','One fixed address','Compare X and Y with X and X.','A new address for each payment avoids that match. Other clues could still connect the payments.']),
    discuss:pictured('person search',challenge,1,
      ['¿Ya sabes quién pagó?','En un recibo ves una hora y una cantidad parecidas a las de un pago público. ¿Qué te dice esa coincidencia?','Se prueba la identidad','Hay una pista adicional','Otra operación puede coincidir en hora e importe.','Es una pista. Otro pago podría tener una cantidad y una hora parecidas. Aún no sabes quién pagó.'],
      ['Do you know who paid?','A receipt shows a similar time and amount to a public payment. What does that match tell you?','Identity is proven','One more clue','Another payment might share that time and amount.','It’s a clue. Another payment could have a similar time and amount. You still don’t know who paid.']),
    exit:pictured('person search',exit,1,['Sí, una por persona','No, faltan pruebas','Una cartera puede crear muchas direcciones.'],['Yes, one per person','No, evidence is missing','One wallet can generate many addresses.'])
  },
  lightning:{
    demonstrate:pictured(series('sum',[4,6],[2,8]),challenge,1,
      ['¿Cuánto queda después de tres cafés?','Nueva ronda. Ana tiene 8 fichas y Leo tiene 2. Ana compra tres cafés a Leo por 2 fichas cada uno. ¿Cuánto tiene cada persona al final?','Ana 4 · Leo 6','Ana 2 · Leo 8','Ana envía seis fichas en total.','Ana paga 6 fichas en total. Le quedan 2. Leo suma esas 6 a las 2 que tenía y termina con 8.'],
      ['What’s left after three coffees?','New round. Ana has 8 tokens and Leo has 2. Ana pays Leo 2 tokens for each of three coffees. How much does each person have now?','Ana 4 · Leo 6','Ana 2 · Leo 8','Ana sends six tokens in total.','Ana pays 6 and keeps 2. Leo adds 6 to the 2 he had and ends up with 8.']),
    retry:pictured('wallet clock',challenge,1,
      ['¿Qué sabías al ver «Pendiente»?','Segundo intento sin comisión. Ahora caben 5 fichas en el primer tramo y 4 en el segundo. Ana envió 3. ¿Ya podías asegurar que Sol había cobrado?','Sí, ya cobró','Aún no se sabía','Tener espacio permite intentarlo. ¿Qué estado indica que terminó?','Mientras decía «Pendiente», aún no sabíamos el resultado. Ahora la cartera indica «Completado». En esta simulación Sol recibió las 3 fichas.'],
      ['What did “Pending” tell you?','Second attempt with no fee. The first leg can now carry 5 tokens and the second 4. Ana sent 3. Could you tell if Sol had been paid?','Yes, Sol was paid','Not yet clear','Having room lets you try. Which status tells you it went through?','While it said “Pending”, we did not know the outcome. The wallet now shows “Completed”. In this simulation Sol received all 3 tokens.']),
    pair:pictured(series('link','LS','AL'),challenge,0,
      ['¿Qué tramo impide el pago?','Ana envía 3 fichas a Sol a través de Leo, sin comisión. El primer tramo permite 5 y el segundo solo 2. ¿Por dónde no pasan las 3?','Leo → Sol','Ana → Leo','Comprueba si en cada tramo caben las tres fichas.','De Leo a Sol solo caben 2. Al fallar, Sol no cobra y Leo no se queda con fichas. En una cartera real el pago puede seguir pendiente un tiempo.'],
      ['Which leg blocks this payment?','Ana sends Sol 3 tokens through Leo with no fee. The first leg can carry 5, the second only 2. Which leg cannot carry all 3?','Leo → Sol','Ana → Leo','Check that both legs can carry all three tokens.','The leg from Leo to Sol only allows 2. Once it fails, neither Sol nor Leo keeps any tokens. A real wallet may show a pending payment for a while.']),
    extend:pictured('coffee block',challenge,1,
      ['¿Qué puede aparecer en la mempool?','Ana pagó dos cafés por Lightning y ahora cierra el canal. ¿Qué mensaje puede ver un nodo de Bitcoin en su lista de espera?','Cada café por separado','La transacción de cierre','Los pagos intermedios actualizan el canal.','El cierre puede esperar en la mempool antes de entrar en un bloque. Los dos cafés se pagaron dentro del canal.'],
      ['What can appear in the mempool?','Ana paid for two coffees over Lightning and closes the channel. Which message can a Bitcoin node see on its waiting list?','Each coffee separately','The closing transaction','Intermediate payments update the channel.','The closing transaction may wait in the mempool before going into a block. The coffees were paid for inside the channel.']),
    discuss:pictured(series('route',[4,3],[8,2]),challenge,0,
      ['¿Qué camino sirve para enviar 3 fichas?','Cada camino tiene dos tramos. En uno pueden pasar 4 fichas y después 3. En el otro pueden pasar 8 y después 2. ¿Por cuál pasan las 3 completas?','Ruta de 4 y 3','Ruta de 8 y 2','Cada salto necesita al menos tres disponibles en la dirección correcta.','En la ruta de 4 y 3 los dos tramos admiten el pago. En la otra, el segundo tramo solo admite 2.'],
      ['Which path can carry 3 tokens?','Each path has two legs. One can carry 4 then 3. The other can carry 8 then 2. Which path carries all 3 tokens?','Route with 4 and 3','Route with 8 and 2','Each hop needs at least three in the correct direction.','Both legs on the 4 and 3 path can carry the payment. On the other path, the second leg takes only 2.']),
    exit:pictured('block channel',exit,1,['Sí, un cuadro por pago','No, faltan los del canal','Los pagos dentro del canal cambian cuánto le toca a cada persona.'],['Yes, a tile per payment','No, channel payments are missing','Payments inside a channel change how much each person has.'])
  }
};
