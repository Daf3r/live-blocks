// Segunda ronda de experimento y debate. Cada columna contiene una condición,
// el dato que se entrega y una comprobación que solo se revela al comparar.
const task=(es,en)=>[es,en].map(([question,lead,a,b,hint,result])=>({question,lead,columns:[a,b],hint,result}));
export const teams={
  bitcoin:{
    extend:task(
      ['¿Quién puede ver el pago?','Ana firma el pago P sin internet. Más tarde se conecta y lo envía al nodo B. Comparen quién tiene el mensaje antes y después de enviarlo.',
        ['Al firmar','Sin conexión','Solo Ana'],['Al transmitir','Nodo B acepta','Ana y B'],
        'Distingan crear el mensaje de entregarlo.','Antes de enviar P solo Ana lo ve. Después también lo ve el nodo B. Eso todavía no dice si entró en un bloque.'],
      ['Who can see the payment?','Ana signs payment P offline. Later she connects and sends it to node B. Compare who has the message before and after she sends it.',
        ['Signing','Offline','Ana only'],['Broadcast','B accepts','Ana and B'],
        'Separate creating a message from delivering it.','Only Ana sees P at first. Node B sees it after she sends it. That doesn’t tell us whether it made it into a block.']),
    discuss:task(
      ['¿Cuántos pagos distintos hay?','Cada letra identifica un pago. Si la letra se repite, es otra copia del mismo pago. Cuenten los pagos distintos que ve cada nodo.',
        ['Nodo A','P · P · Q','2 gastos'],['Nodo B','Q · P','2 gastos'],
        'Busquen mensajes idénticos antes de sumar.','P llegó dos veces a A. Ambos nodos conocen los mismos dos pagos, P y Q.'],
      ['How many different payments are there?','Each letter stands for one payment. A repeated letter is another copy. Count the different payments each node sees.',
        ['Node A','P · P · Q','2 spends'],['Node B','Q · P','2 spends'],
        'Look for identical messages before adding.','A received P twice. Both nodes know about the same two payments, P and Q.'])
  },
  wallet:{
    extend:task(
      ['¿Qué comisión pagaría Ana?','Ana usa 20.000 sats y Leo recibe 15.000. Cada tarjeta muestra cuánto vuelve a Ana. Calculen lo que queda de comisión en cada caso.',
        ['Cambio A','3.000 sats','2.000 sats'],['Cambio B','0 sats','5.000 sats'],
        'Resten el pago y el cambio a las entradas.','A paga 2.000 sats de comisión y B paga 5.000. En B, los 3.000 que Ana esperaba recuperar se suman a la comisión.'],
      ['What fee would Ana pay?','Ana spends 20,000 sats and Leo gets 15,000. Each card shows Ana’s change. Find the fee left over in each case.',
        ['Change A','3,000 sats','2,000 sats'],['Change B','0 sats','5,000 sats'],
        'Subtract both the payment and the change from the inputs.','A pays 2,000 sats in fees and B pays 5,000. In B, the 3,000 Ana expected back went to fees.']),
    discuss:task(
      ['¿Cuántos pagos anteriores usa Ana?','Para reunir 12 fichas, Ana puede usar el dinero de un pago anterior o juntar dos cantidades. Cuenten cuántas usa en cada caso.',
        ['Propuesta A','12','1 entrada'],['Propuesta B','5 + 7','2 entradas'],
        'Comparen espacio y vínculos públicos, además del total.','Ambas cuadran sin cambio. A suele ocupar menos con entradas del mismo tipo. B relaciona dos salidas previas, aunque eso por sí solo no prueba una identidad.'],
      ['How many earlier payments does Ana use?','Ana needs 12 tokens. She can use one earlier payment or combine two amounts. Count how many payments each option uses.',
        ['Proposal A','12','1 input'],['Proposal B','5 + 7','2 inputs'],
        'Consider space and public links as well as the total.','Both balance without change. A usually takes less space for the same input type. B links two prior outputs without proving anyone’s identity.'])
  },
  safety:{
    extend:task(
      ['¿Quién puede recuperar su cartera?','Ana y Leo perdieron sus teléfonos. Estas carteras se recuperan con las palabras secretas. Comparen los dos casos usando solo los dibujos.',
        ['Ana','Copia segura','Puede volver'],['Leo','Sin copia','Falta acceso'],
        '¿Qué dato permite reconstruir las claves?','Ana puede restaurar en un dispositivo seguro. Si Leo no conserva ni la copia ni otro acceso a las claves, una dirección pública no recupera los fondos.'],
      ['Who can restore their wallet?','Ana and Leo lost their phones. Their wallets can be restored with recovery words. Compare the cases using the drawings only.',
        ['Ana','Safe backup','Can restore'],['Leo','No backup','No access'],
        'What lets a wallet reconstruct its keys?','Ana can restore on a trusted device. If Leo has neither a backup nor another way to access the keys, a public address cannot recover the funds.']),
    discuss:task(
      ['¿Qué riesgo tiene cada foto?','Alguien publicó dos fotos de ejemplo. Una muestra un recibo y la otra las palabras que abren una cartera. Expliquen qué podría hacer quien las vea.',
        ['Foto A','Recibo','Privacidad'],['Foto B','Frase completa','Control'],
        'Distingan conocer el historial de poder gastar.','Un recibo puede vincular a alguien con un pago. Si basta la frase para restaurar, su exposición compromete la cartera. Borrar una foto no revoca copias.'],
      ['What risk does each photo pose?','Someone posted two sample photos. One shows a receipt, the other the words that restore a wallet. What could a viewer do with each?',
        ['Photo A','Receipt','Privacy'],['Photo B','Full phrase','Control'],
        'Separate knowing payment history from being able to spend.','A receipt can link a person to a payment. If a phrase alone can restore the wallet, exposing it compromises control. Deleting a photo does not revoke copies.'])
  },
  payment:{
    extend:task(
      ['¿Quién vio el pago a las 10:01?','Las tarjetas dicen a qué hora llegó el pago a cada nodo. Decidan si a las 10:01 ya lo había recibido cada uno.',
        ['Nodo A','10:00','Ya lo vio'],['Nodo B','10:02','Aún no'],
        'Comparen cada hora con el instante de la consulta.','A las 10:01 solo A conoce P. A las 10:03 los dos lo han visto. Las horas de recepción no indican cuándo se firmó ni si se confirmó.'],
      ['Who saw the payment by 10:01?','Each card shows when the payment reached a node. Decide whether each node had received it by 10:01.',
        ['Node A','10:00','Seen'],['Node B','10:02','Not yet'],
        'Compare each arrival with the time of the query.','At 10:01 only A knows P. By 10:03 both have seen it. Reception times do not tell us when P was signed or whether it was confirmed.']),
    discuss:task(
      ['¿Qué diría cada tienda?','La tienda A vio el pago en una propuesta de bloque. La B ya lo encontró en el último bloque aceptado. ¿Qué aviso daría cada una al cliente?',
        ['Tienda A','Propuesta','Pendiente'],['Tienda B','Bloque con P','1 confirm.'],
        '¿Qué bloque ha validado y aceptado cada tienda?','A puede informar que vio P pendiente. B ya puede indicar una confirmación. El cliente debe poder distinguir lo observado de una predicción.'],
      ['What would each shop say?','Shop A saw the payment in a proposed block. B found it in the latest accepted block. What should each tell its customer?',
        ['Shop A','Candidate','Pending'],['Shop B','Block with P','1 conf.'],
        'Which block has each shop validated and accepted?','A can say P was seen pending. B can report one confirmation. The customer should be able to tell an observation from a prediction.'])
  },
  mempool:{
    extend:task(
      ['¿Cuándo consigue entrar el pago A?','En este juego el último lugar lo ocupa un pago que ofrece 4 sat/vB. En caso de empate conserva su lugar. ¿Qué ocurre con cada oferta de A?',
        ['Ensayo 1','2 sat/vB','A espera'],['Ensayo 2','5 sat/vB','A entra'],
        'Compara cada oferta con 4. Para quitarle el lugar al último pago hay que superarlo.','En este juego el noveno ofrece 4 sat/vB. A empata y queda fuera a 4. Con 5 entra. Una mempool real cambia y puede incluir dependencias entre pagos.'],
      ['When does payment A get in?','In this game, the last spot goes to a payment offering 4 sat/vB. It keeps the spot on a tie. What happens with each of A’s offers?',
        ['Trial 1','2 sat/vB','A waits'],['Trial 2','5 sat/vB','A fits'],
        'Compare each offer to 4. A must beat that number to take the last spot.','The ninth payment in this game offers 4 sat/vB. A loses the tie at 4 and gets in at 5. Real mempools change and can include dependencies.']),
    discuss:task(
      ['¿Qué pagos quedan en cada lista?','Un bloque confirma los pagos 7, 8 y 9. Tócalos para tacharlos donde aparezcan. Luego compara las dos listas.',
        ['Nodo A','1 a 9','1 a 6'],['Nodo B','2 a 6 y 10','2 a 6 y 10'],
        '¿En qué nodo aparecen el 1 y el 10?','Quedan seis en cada nodo, con cinco en común y siete distintos en total. Solo A tiene el 1 y solo B tiene el 10. Comparar los contadores ocultaba esa diferencia.'],
      ['Which payments are left on each list?','A block confirms payments 7, 8 and 9. Tap them to cross them off wherever they appear. Then compare the two lists.',
        ['Node A','1 to 9','1 to 6'],['Node B','2 to 6 and 10','2 to 6 and 10'],
        'Which node has 1 and which has 10?','Each node has six payments, with five in common and seven distinct in total. Only A has 1 and only B has 10. Comparing counts hid that difference.'])
  },
  relay:{
    extend:task(
      ['¿Ves una copia o un pago diferente?','El pago P ya usa la moneda 7. Cada equipo recibe el mensaje de su tarjeta. ¿Es otra copia de P o alguien intenta gastar la misma moneda otra vez?',
        ['Equipo A','P usa 7','Copia'],['Equipo B','R usa 7','Conflicto'],
        '¿Se repite el mensaje o solo el fondo que intenta gastar?','En A vuelve a aparecer P. Solo es una copia. En B llega R, otro pago que quiere usar la misma moneda que P.'],
      ['Is this a copy or a different payment?','Payment P already uses coin 7. Each team gets the message on its card. Is it another copy of P or a second attempt to spend the coin?',
        ['Team A','P uses 7','Copy'],['Team B','R uses 7','Conflict'],
        'Is the entire message repeated or only the output being spent?','A sees P again. It’s just a copy. B sees R, a different payment trying to spend the same coin as P.']),
    discuss:task(
      ['¿Quién le pasa el pago a otro nodo?','El pago P ofrece 3 sat/vB. Comparen esa tarifa con el mínimo que pide cada nodo para reenviar el mensaje.',
        ['Mínimo A','2 sat/vB','Sí al pago'],['Mínimo B','5 sat/vB','No al pago'],
        'Escriban dos decisiones distintas, una por mensaje y otra por bloque.','A pide 2 y acepta la oferta de 3. B pide 5, así que no reenvía P. Los dos pueden aceptar después un bloque válido que incluya P.'],
      ['Who passes the payment on?','P offers 3 sat/vB. Compare that with the minimum each node requires to forward the message.',
        ['Minimum A','2 sat/vB','Relay P'],['Minimum B','5 sat/vB','Drop P'],
        'Make separate decisions about the message and the block.','A requires 2 and accepts an offer of 3. B requires 5, so it doesn’t forward P. Both can later accept a valid block containing P.'])
  },
  fees:{
    extend:task(
      ['¿Qué pareja ofrece más por espacio?','Cada pareja de pagos ocupa 400 vB. Sumen las comisiones de cada pareja y dividan entre 400 para comparar cuántos sats paga por vB.',
        ['Un pago usa el otro','100 + 1.500','4 sat/vB'],['Independientes','700 + 700','3,5 sat/vB'],
        'Sumen primero las comisiones y después dividan entre el espacio ocupado.','La primera pareja suma 1.600 sats. El segundo pago usa dinero del primero, así que deben ir en ese orden. La otra pareja suma 1.400 sats.'],
      ['Which pair pays more per space?','Each pair of payments uses 400 vB. Add up each pair’s fees and divide by 400 to compare their rates in sats per vB.',
        ['Linked payments','100 + 1,500','4 sat/vB'],['Independent','700 + 700','3.5 sat/vB'],
        'Add the fees first, then divide by the space used.','The first pair pays 1,600 sats. Its second payment spends money from the first, so they must go in that order. The other pair pays 1,400 sats.']),
    discuss:task(
      ['¿Alcanzan 1.100 sats?','El primer pago ocupa 200 vB y ofrece 200 sats. Para el segundo hay 1.100 sats. ¿En qué caso alcanzan para pagar entre ambos 4 sat/vB?',
        ['Caso A','100 vB','Quedan 100'],['Caso B','150 vB','Faltan 100'],
        'Calculen la comisión conjunta, resten los 200 sats del primer pago y comparen con 1.100.','En A hacen falta 1.000 sats y sobran 100. En B hacen falta 1.200 y faltan 100. En la red real, un nodo podría rechazar un pago que deje solo 100 sats de cambio.'],
      ['Will 1,100 sats be enough?','The first payment uses 200 vB and pays 200 sats. There are 1,100 sats for the second. In which case can the pair reach 4 sat/vB?',
        ['Case A','100 vB','100 left'],['Case B','150 vB','100 short'],
        'Find the combined fee, subtract the first 200 sats and compare with 1,100.','A needs 1,000 sats and leaves 100. B needs 1,200 and falls 100 short. On the real network a node might reject a payment that leaves only 100 sats in change.'])
  },
  traffic:{
    extend:task(
      ['¿Cuántos pagos caben?','En un bloque hay 800 vB libres. Cada equipo usa pagos del tamaño que indica su tarjeta. ¿Cuántos puede colocar sin partirlos?',
        ['Piezas A','200 vB','4 pagos'],['Piezas B','400 vB','2 pagos'],
        '¿Cuántas veces cabe cada pieza? Multipliquen el espacio utilizado por la tarifa.','En A caben 4 pagos de 200 vB y en B caben 2 de 400 vB. Los dos grupos ocupan 800 vB en total.'],
      ['How many payments fit?','A block has 800 vB free. Each team uses payments of the size on its card. How many fit without splitting them?',
        ['Pieces A','200 vB','4 payments'],['Pieces B','400 vB','2 payments'],
        'How often does each piece fit? Multiply space used by fee rate.','A fits four payments of 200 vB. B fits two of 400 vB. Each group uses 800 vB in total.']),
    discuss:task(
      ['¿En qué fila cabe un pago más?','Cada bloque admite 400 vB. Repartan los pagos de cada fila en dos bloques sin partirlos. ¿Dónde cabe todavía otro pago de 200 vB?',
        ['Cola A','6 × 100 vB','2 y luego 2'],['Cola B','2 × 400 vB','2 y luego 3'],
        'Al añadir el pago, ¿cabe en el espacio libre del segundo bloque?','Ambas colas necesitan dos bloques al empezar. A deja 200 vB libres. B ocupa ambos bloques completos y el nuevo pago requiere un tercero.'],
      ['Which line has room for another payment?','Each block holds 400 vB. Fit each line into two blocks without splitting payments. Where would another 200 vB payment fit?',
        ['Queue A','6 × 100 vB','2 then 2'],['Queue B','2 × 400 vB','2 then 3'],
        'Can the added payment fit into the space left in block two?','Both queues start out needing two blocks. A leaves 200 vB free. B fills both blocks and the new payment requires a third.'])
  },
  mining:{
    extend:task(
      ['¿Qué camino puede aceptar el nodo?','Los puntos indican cuánto trabajo hizo cada grupo. La rama B gasta dos veces la misma moneda. ¿Qué rama puede seguir el nodo?',
        ['Rama A válida','3 de trabajo','Candidata'],['Rama B inválida','5 de trabajo','Rechazada'],
        'Comparen primero validez y después trabajo acumulado.','A es la única candidata válida. Si se reconstruye B sin el gasto doble y supera el trabajo acumulado de A, el nodo pasa a B. Los puntos representan trabajo ficticio.'],
      ['Which path can the node accept?','Points show how much work each group did. Path B spends the same coin twice. Which path can the node follow?',
        ['Valid branch A','3 work units','Candidate'],['Invalid branch B','5 work units','Rejected'],
        'Check validity first and compare accumulated work second.','Only A is valid. If B is rebuilt without the double spend and has more accumulated work than A, the node switches to B. These work units are fictional.']),
    discuss:task(
      ['¿Cuánto se cobró en comisiones?','Del total en cada tarjeta, resten los bitcoin nuevos. En el bloque 630.000 fueron 6,25 BTC. En el 840.000 fueron 3,125 BTC.',
        ['Bloque 630.000','7,160 BTC','≈ 0,910 BTC'],['Bloque 840.000','40,751 BTC','≈ 37,626 BTC'],
        'La recompensa total incluye subsidio y comisiones.','Las comisiones del bloque de 2024 superaron ampliamente su subsidio. En el bloque de 2020 ocurrió lo contrario. Dos bloques aislados no permiten predecir el siguiente.'],
      ['How much came from fees?','Subtract the new bitcoin from each total. Block 630,000 added 6.25 BTC in new coins. Block 840,000 added 3.125 BTC.',
        ['Block 630,000','7.160 BTC','≈ 0.910 BTC'],['Block 840,000','40.751 BTC','≈ 37.626 BTC'],
        'The total reward includes the subsidy and fees.','Fees far exceeded the subsidy in the 2024 block. The reverse was true for the 2020 block. Two isolated blocks cannot predict the next one.'])
  },
  chain:{
    extend:task(
      ['¿Todos los bloques tardan lo mismo?','Las tarjetas muestran los segundos entre las horas anotadas en dos bloques seguidos. Pasen cada tiempo a minutos y segundos.',
        ['Hasta 630.000','20 s','0 min 20 s'],['Hasta 630.001','2.347 s','39 min 7 s'],
        'Un promedio de muchos bloques no fija el tiempo para uno concreto.','Las marcas difieren en 20 s y en 39 min 7 s. No miden la recepción en un nodo. Un aviso posible es «Seguimos esperando un bloque que incluya tu pago».'],
      ['Do all blocks take the same time?','The cards show seconds between timestamps of consecutive blocks. Convert each time to minutes and seconds.',
        ['To 630,000','20 s','0 min 20 s'],['To 630,001','2,347 s','39 min 7 s'],
        'A long-run average cannot schedule a particular block.','The header gaps are 20 s and 39 min 7 s. They do not measure node reception. One notice could say “Still waiting for a block that includes your payment.”']),
    discuss:task(
      ['¿Qué tienda ya entrega el pedido?','El pago está en el bloque 100. El último es el 101. Cuenten las confirmaciones y compárenlas con lo que pide cada tienda.',
        ['Tienda A','1 confirm.','Ya entrega'],['Tienda B','3 confirm.','Espera 1 más'],
        'Incluyan el propio bloque de P en la cuenta.','P lleva dos confirmaciones. Con el bloque 102 tendría tres si sigue en la cadena activa. Los mínimos del juego ilustran decisiones de riesgo, no una garantía.'],
      ['Which shop hands over the order now?','The payment is in block 100 and the latest block is 101. Count confirmations and compare with each shop’s minimum.',
        ['Shop A','1 conf.','Deliver now'],['Shop B','3 conf.','Wait for 1'],
        'Include the block containing P in the count.','P has two confirmations. Block 102 would make three if P stays on the active chain. The game’s thresholds illustrate risk decisions, not a guarantee.'])
  },
  privacy:{
    extend:task(
      ['¿Qué pagos van al mismo lugar?','Cada letra representa una dirección. Señalen en qué grupo se repite el destino. ¿Qué se puede saber solo con esas letras?',
        ['Tres pagos A','X · X · X','Mismo destino'],['Tres pagos B','X · Y · Z','Tres destinos'],
        'Una dirección repetida es visible. Una persona detrás de ella no lo es necesariamente.','El grupo A repite X tres veces. El grupo B usa tres direcciones distintas. Estos datos por sí solos no indican cuántas personas hay detrás.'],
      ['Which payments go to the same address?','Each letter is an address. Find the group that repeats a destination. What can the letters alone tell you?',
        ['Payments A','X · X · X','Same target'],['Payments B','X · Y · Z','Three targets'],
        'A repeated address is visible. The person behind it may not be.','Group A uses X three times. Group B uses three different addresses. Those facts alone don’t tell you how many people are involved.']),
    discuss:task(
      ['¿Cuál de los dos pagos coincide?','Los dos pagos fueron de 800 sats a la misma hora. El recibo indica que el dinero se envió a Y. ¿Qué pago coincide con el recibo?',
        ['Pago P','800 → X','No coincide'],['Pago Q','800 → Y','Candidato'],
        'Distingan identificar un pago entre dos de identificar a una persona.','Con hora e importe, ambos podían coincidir. Entre estas dos opciones solo Q llega a Y. Ese dato no demuestra por sí solo quién controla la dirección.'],
      ['Which payment matches?','Both payments were for 800 sats at the same time. The receipt says the money went to Y. Which payment matches the receipt?',
        ['Payment P','800 → X','No match'],['Payment Q','800 → Y','Candidate'],
        'Distinguish identifying one of two payments from identifying a person.','Both could match the time and amount. Of these two, only Q reaches Y. That alone does not establish who controls the address.'])
  },
  lightning:{
    extend:task(
      ['¿Qué verá quien mira los bloques?','Ana tiene 8 fichas y Leo 2. Ana le compra tres cafés a Leo por una ficha cada uno. Calculen cuánto queda para cada uno al cerrar el canal.',
        ['Dentro','3 cafés','5 y 5'],['Al cerrar','1 transacción','5 y 5'],
        'Distingan los nuevos saldos del historial de pagos.','En el juego el cierre reparte cinco a cada lado. Un nodo que solo observa la cadena podría ver el cierre sin reconstruir los tres cafés. Omitimos comisiones y reservas.'],
      ['What can someone see in the blocks?','Ana has 8 tokens and Leo has 2. Ana buys three coffees from Leo for one token each. Find each person’s share when they close.',
        ['Inside','3 coffees','5 and 5'],['Closing','1 transaction','5 and 5'],
        'Distinguish resulting balances from payment history.','The game closes with five on each side. An on-chain observer might see the close without reconstructing the three coffees. Fees and reserves are omitted.']),
    discuss:task(
      ['¿Qué ruta permite enviar tres fichas?','Cada número indica lo que se puede enviar por ese tramo. El pago de 3 debe pasar entero por los dos tramos, sin comisiones. Comparen las rutas.',
        ['Ruta A','6 → 2','Falta 1'],['Ruta B','4 → 5','Queda 1 → 2'],
        'Al mover tres en una dirección, sumen tres a los saldos de vuelta.','En A solo pasan 2 por el segundo tramo. B permite el pago de 3. Al enviarlo, quedan 1 y 2 fichas disponibles en esa dirección.'],
      ['Which path can send three tokens?','Each number is the amount that can move along that leg. All 3 tokens must fit on both legs. Compare the paths without fees.',
        ['Route A','6 → 2','Short by 1'],['Route B','4 → 5','Leaves 1 → 2'],
        'Moving three in one direction adds three to reverse balances.','A only allows 2 on the second leg. B lets 3 through. After the payment, the two legs have 1 and 2 tokens left in that direction.'])
  }
};
