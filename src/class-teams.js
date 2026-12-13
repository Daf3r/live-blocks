// Segunda ronda de experimento y debate. Cada columna contiene una condición,
// el dato que se entrega y una comprobación que solo se revela al comparar.
const task=(es,en)=>[es,en].map(([question,lead,a,b,hint,result])=>({question,lead,columns:[a,b],hint,result}));
export const teams={
  bitcoin:{
    extend:task(
      ['¿Qué puede comprobar cada equipo?','Ana firma P sin conexión. Más tarde envía P al nodo B, que lo acepta. Dibujen las dos escenas y marquen cuándo puede verlo otra persona.',
        ['Al firmar','Sin conexión','Solo Ana'],['Al transmitir','Nodo B acepta','Ana y B'],
        'Distingan crear el mensaje de entregarlo.','El primer equipo solo puede mostrar una firma local. El segundo puede mostrar la copia en B. En ninguno de los dos casos hay prueba de confirmación.'],
      ['What can each team verify?','Ana signs P offline. Later she sends it to node B, which accepts it. Draw both scenes and mark when someone else can see P.',
        ['Signing','Offline','Ana only'],['Broadcast','B accepts','Ana and B'],
        'Separate creating a message from delivering it.','The first team can show a local signature. The second can show a copy on B. Neither has evidence of confirmation.']),
    discuss:task(
      ['¿Cuántos gastos distintos hay?','Asignen un nombre a cada salida disponible. P y Q son pagos válidos que usan salidas distintas. Comparen las listas y escriban qué contarán una sola vez.',
        ['Nodo A','P · P · Q','2 gastos'],['Nodo B','Q · P','2 gastos'],
        'Busquen mensajes idénticos antes de sumar.','P llegó dos veces a A. Hay dos pagos distintos en total. Si aparece un tercero que gasta la misma salida que P, es un conflicto, no una copia.'],
      ['How many distinct spends are there?','Name each available output. P and Q are valid payments spending different outputs. Compare lists and decide what to count just once.',
        ['Node A','P · P · Q','2 spends'],['Node B','Q · P','2 spends'],
        'Look for identical messages before adding.','A received P twice. There are two distinct payments in total. A different payment spending the same output as P would be a conflict, not a copy.'])
  },
  wallet:{
    extend:task(
      ['¿Firmarían las dos propuestas?','Se gastan 20.000 sats y Leo debe recibir 15.000. Calculen la comisión de cada propuesta, pásenla a BTC y revisen el cambio antes de firmar.',
        ['Cambio A','3.000 sats','2.000 sats'],['Cambio B','0 sats','5.000 sats'],
        'Resten el pago y el cambio a las entradas.','A cuesta 0,00002 BTC y B cuesta 0,00005 BTC. Verifiquen con el conversor. En B la diferencia de 3.000 sats aumenta la comisión.'],
      ['Would you sign both proposals?','Spend 20,000 sats and pay Leo 15,000. Calculate each fee, convert it to BTC and check the change before signing.',
        ['Change A','3,000 sats','2,000 sats'],['Change B','0 sats','5,000 sats'],
        'Subtract both the payment and the change from the inputs.','A costs 0.00002 BTC and B costs 0.00005 BTC. Check with the converter. In B the missing 3,000 sats increase the fee.']),
    discuss:task(
      ['¿Qué cambia al juntar fondos?','Cada equipo paga 10 fichas y deja 2 de comisión. Dibujen las entradas, las salidas y lo que podría inferir quien vea la operación.',
        ['Propuesta A','12','1 entrada'],['Propuesta B','5 + 7','2 entradas'],
        'Comparen espacio y vínculos públicos, además del total.','Ambas cuadran sin cambio. A suele ocupar menos con entradas del mismo tipo. B relaciona dos salidas previas, aunque eso por sí solo no prueba una identidad.'],
      ['What changes when funds are combined?','Each team pays 10 tokens with a fee of 2. Draw inputs and outputs. What might an observer infer?',
        ['Proposal A','12','1 input'],['Proposal B','5 + 7','2 inputs'],
        'Consider space and public links as well as the total.','Both balance without change. A usually takes less space for the same input type. B links two prior outputs without proving anyone’s identity.'])
  },
  safety:{
    extend:task(
      ['¿Cómo recuperarían la cartera?','Usen dibujos inventados. Se pierde un teléfono bloqueado. La cartera necesita solo su frase para restaurarse. Dibujen un plan para cada persona sin escribir palabras reales.',
        ['Ana','Copia segura','Puede volver'],['Leo','Sin copia','Falta acceso'],
        '¿Qué dato permite reconstruir las claves?','Ana puede restaurar en un dispositivo seguro. Si Leo no conserva ni la copia ni otro acceso a las claves, una dirección pública no recupera los fondos.'],
      ['How would you recover the wallet?','Use fictional drawings. A locked phone is lost. This wallet only needs a recovery phrase to restore it. Draw a plan for each person without writing any real words.',
        ['Ana','Safe backup','Can restore'],['Leo','No backup','No access'],
        'What lets a wallet reconstruct its keys?','Ana can restore on a trusted device. If Leo has neither a backup nor another way to access the keys, a public address cannot recover the funds.']),
    discuss:task(
      ['¿Qué daño puede causar una foto?','Cada equipo recibe una foto ficticia que se hizo pública. Expliquen qué ve otra persona y redacten una advertencia breve para la clase.',
        ['Foto A','Recibo','Privacidad'],['Foto B','Frase completa','Control'],
        'Distingan conocer el historial de poder gastar.','Un recibo puede vincular a alguien con un pago. Si basta la frase para restaurar, su exposición compromete la cartera. Borrar una foto no revoca copias.'],
      ['What harm can a photo cause?','Each team gets a fictional photo that became public. Explain what someone else could learn and write a short warning for the class.',
        ['Photo A','Receipt','Privacy'],['Photo B','Full phrase','Control'],
        'Separate knowing payment history from being able to spend.','A receipt can link a person to a payment. If a phrase alone can restore the wallet, exposing it compromises control. Deleting a photo does not revoke copies.'])
  },
  payment:{
    extend:task(
      ['¿Qué ven a las 10:01?','Cada nodo acepta P al recibirlo. Dibujen una línea de tiempo con las horas de llegada. Intercambien los informes y actualícenlos a las 10:03.',
        ['Nodo A','10:00','Ya lo vio'],['Nodo B','10:02','Aún no'],
        'Comparen cada hora con el instante de la consulta.','A las 10:01 solo A conoce P. A las 10:03 los dos lo han visto. Las horas de recepción no indican cuándo se firmó ni si se confirmó.'],
      ['What is visible at 10:01?','Each node accepts P upon receipt. Draw a timeline of the arrival times. Swap reports and update them at 10:03.',
        ['Node A','10:00','Seen'],['Node B','10:02','Not yet'],
        'Compare each arrival with the time of the query.','At 10:01 only A knows P. By 10:03 both have seen it. Reception times do not tell us when P was signed or whether it was confirmed.']),
    discuss:task(
      ['¿Qué escribirían en un recibo?','Redacten un aviso de una línea para cada tienda. El pago P aparece en la punta de la cadena activa de B. A solo ha visto una propuesta.',
        ['Tienda A','Propuesta','Pendiente'],['Tienda B','Bloque con P','1 confirm.'],
        '¿Qué bloque ha validado y aceptado cada tienda?','A puede informar que vio P pendiente. B ya puede indicar una confirmación. El cliente debe poder distinguir lo observado de una predicción.'],
      ['What would the receipt say?','Write a one-line notice for each shop. P appears in the tip of B’s active chain. A has only seen a candidate.',
        ['Shop A','Candidate','Pending'],['Shop B','Block with P','1 conf.'],
        'Which block has each shop validated and accepted?','A can say P was seen pending. B can report one confirmation. The customer should be able to tell an observation from a prediction.'])
  },
  mempool:{
    extend:task(
      ['¿Qué tarifa cambia el resultado?','En la simulación, pongan la demanda al máximo. Mantengan las nueve plazas y cambien solo la tarifa de A. Dibujen el corte y busquen la primera tarifa entera que funciona.',
        ['Ensayo 1','2 sat/vB','A espera'],['Ensayo 2','5 sat/vB','A entra'],
        'Prueben 3 y 4. Si hay empate, este juego pone a A al final del grupo.','En este juego el noveno ofrece 4 sat/vB. A empata y queda fuera a 4. Con 5 entra. Una mempool real cambia y puede incluir dependencias entre pagos.'],
      ['Which fee rate changes the outcome?','In the simulator, set demand to maximum. Keep nine slots and change only A’s fee rate. Draw the cutoff and find the lowest whole rate that works.',
        ['Trial 1','2 sat/vB','A waits'],['Trial 2','5 sat/vB','A fits'],
        'Try 3 and 4. In this game A goes last among tied entries.','The ninth payment in this game offers 4 sat/vB. A loses the tie at 4 and gets in at 5. Real mempools change and can include dependencies.']),
    discuss:task(
      ['¿Pueden reconstruir las dos listas?','Se confirman 7, 8 y 9. No hay conflictos ni llegadas. Tachen esos pagos si aparecen, unan las dos listas sin duplicados y rodeen las diferencias.',
        ['Nodo A','1 a 9','1 a 6'],['Nodo B','2 a 6 y 10','2 a 6 y 10'],
        '¿En qué nodo aparecen el 1 y el 10?','Quedan seis en cada nodo, con cinco en común y siete distintos en total. Solo A tiene el 1 y solo B tiene el 10. Comparar los contadores ocultaba esa diferencia.'],
      ['Can you reconstruct both lists?','Payments 7, 8 and 9 confirm. There are no conflicts or arrivals. Cross out those payments where present. Merge the lists without duplicates and circle differences.',
        ['Node A','1 to 9','1 to 6'],['Node B','2 to 6 and 10','2 to 6 and 10'],
        'Which node has 1 and which has 10?','Each node has six payments, with five in common and seven distinct in total. Only A has 1 and only B has 10. Comparing counts hid that difference.'])
  },
  relay:{
    extend:task(
      ['¿Qué mensajes compiten?','P ya gasta la salida 7. El equipo A recibe otra copia idéntica de P y B recibe un pago diferente R. Dibujen las flechas y cambien la entrada de R por la 8.',
        ['Equipo A','P usa 7','Copia'],['Equipo B','R usa 7','Conflicto'],
        '¿Se repite el mensaje o solo el fondo que intenta gastar?','La copia no crea otro pago. R compite con P al gastar la 7. Si R usa la 8 y no comparten otras entradas, ese conflicto desaparece.'],
      ['Which messages compete?','P already spends output 7. Team A gets an identical copy of P and B gets a different payment R. Draw the arrows, then change R’s input to 8.',
        ['Team A','P uses 7','Copy'],['Team B','R uses 7','Conflict'],
        'Is the entire message repeated or only the output being spent?','The copy creates no new payment. R competes with P for 7. If R spends 8 and they share no other inputs, that conflict disappears.']),
    discuss:task(
      ['¿Reenviarían P? ¿Y su bloque?','P ofrece 3 sat/vB y cumple el resto de las reglas. Cada equipo aplica su mínimo de retransmisión. Después recibe un bloque válido con P que extiende su cadena.',
        ['Mínimo A','2 sat/vB','Sí al pago'],['Mínimo B','5 sat/vB','No al pago'],
        'Escriban dos decisiones distintas, una por mensaje y otra por bloque.','A retransmite P y B lo descarta según su política. Ambos aceptan el bloque válido. Un gasto doble dentro del bloque haría que ambos lo rechazaran.'],
      ['Relay P? Accept its block?','P offers 3 sat/vB and meets all other rules. Each team applies its relay minimum, then receives a valid block containing P extending its chain.',
        ['Minimum A','2 sat/vB','Relay P'],['Minimum B','5 sat/vB','Drop P'],
        'Make separate decisions about the message and the block.','A relays P and B drops it under local policy. Both accept the valid block. A double spend inside the block would make both reject it.'])
  },
  fees:{
    extend:task(
      ['¿Qué cabe en 400 vB?','Un padre de 200 vB paga 100 sats. Su hijo de 200 vB paga 1.500. Dos pagos independientes de 200 vB pagan 700 cada uno. Construyan y comparen los bloques.',
        ['Padre e hijo','100 + 1.500','4 sat/vB'],['Independientes','700 + 700','3,5 sat/vB'],
        'Sumen primero las comisiones y después dividan entre el espacio ocupado.','El paquete paga 1.600 sats y exige incluir al padre antes que al hijo. Los independientes suman 1.400 sats. El hijo no puede entrar solo si el padre sigue pendiente.'],
      ['What fits in 400 vB?','A 200 vB parent pays 100 sats and its 200 vB child pays 1,500. Two independent 200 vB payments pay 700 each. Build and compare blocks.',
        ['Parent + child','100 + 1,500','4 sat/vB'],['Independent','700 + 700','3.5 sat/vB'],
        'Add the fees first, then divide by the space used.','The package pays 1,600 sats with the parent before the child. The independent payments total 1,400 sats. The child cannot go in alone while the parent remains unconfirmed.']),
    discuss:task(
      ['¿A quién le alcanza para acelerar?','El padre ocupa 200 vB y paga 200 sats. Cada equipo puede gastar una salida de 1.100 sats en un hijo. Busquen 4 sat/vB conjuntos y comprueben cuánto quedaría.',
        ['Hijo A','100 vB','Quedan 100'],['Hijo B','150 vB','Faltan 100'],
        'Calculen la comisión conjunta, resten la del padre y comparen con 1.100.','A necesita 1.000 sats y B necesita 1.200. A cuadra en papel, pero una salida tan pequeña puede no retransmitirse. B necesitaría más fondos y recalcular el tamaño.'],
      ['Who can afford to accelerate?','The 200 vB parent pays 200 sats. Each team can spend a 1,100 sat output in a child. Target 4 sat/vB together and check what remains.',
        ['Child A','100 vB','100 left'],['Child B','150 vB','100 short'],
        'Find the combined fee, subtract the parent fee and compare with 1,100.','A needs 1,000 sats and B needs 1,200. A balances on paper, but a tiny output may fail relay policy. B would need more funds and a new size calculation.'])
  },
  traffic:{
    extend:task(
      ['¿Cuántos pagos logran incluir?','Tienen 800 vB de espacio. Todas las piezas ofrecen 3 sat/vB. Llenen el bloque con las piezas de su equipo y comparen cantidad, espacio y comisión total.',
        ['Piezas A','200 vB','4 pagos'],['Piezas B','400 vB','2 pagos'],
        '¿Cuántas veces cabe cada pieza? Multipliquen el espacio utilizado por la tarifa.','Ambos llenan 800 vB y cobran 2.400 sats. Un bloque con más pagos no tiene por qué ocupar más espacio ni pagar más comisiones.'],
      ['How many payments fit?','There are 800 vB available. Every piece offers 3 sat/vB. Fill the block using your team’s pieces. Compare count, space and total fee.',
        ['Pieces A','200 vB','4 payments'],['Pieces B','400 vB','2 payments'],
        'How often does each piece fit? Multiply space used by fee rate.','Both fill 800 vB and earn 2,400 sats. A block containing more payments need not use more space or pay more in fees.']),
    discuss:task(
      ['¿Qué cola tarda más en vaciarse?','Hay 400 vB por bloque. Dibujen ambas colas, empaqueten las piezas sin partirlas y repitan después de añadir un pago de 200 vB a cada lista.',
        ['Cola A','6 × 100 vB','2 y luego 2'],['Cola B','2 × 400 vB','2 y luego 3'],
        'Al añadir el pago, ¿cabe en el espacio libre del segundo bloque?','Ambas colas necesitan dos bloques al empezar. A deja 200 vB libres. B ocupa ambos bloques completos y el nuevo pago requiere un tercero.'],
      ['Which queue takes longer to empty?','Allow 400 vB per block. Draw both queues and pack whole pieces. Repeat after adding a 200 vB payment to each original list.',
        ['Queue A','6 × 100 vB','2 then 2'],['Queue B','2 × 400 vB','2 then 3'],
        'Can the added payment fit into the space left in block two?','Both queues start out needing two blocks. A leaves 200 vB free. B fills both blocks and the new payment requires a third.'])
  },
  mining:{
    extend:task(
      ['¿Qué cadena puede seguir el nodo?','Dos ramas salen del mismo bloque. Una incluye un gasto doble en su primer bloque. Dibujen qué bloques validaría el nodo y repitan si se corrige el gasto y se rehace el trabajo.',
        ['Rama A válida','3 de trabajo','Candidata'],['Rama B inválida','5 de trabajo','Rechazada'],
        'Comparen primero validez y después trabajo acumulado.','A es la única candidata válida. Si se reconstruye B sin el gasto doble y supera el trabajo acumulado de A, el nodo pasa a B. Los puntos representan trabajo ficticio.'],
      ['Which chain can a node follow?','Two branches share a parent. One starts with a double spend. Draw the valid blocks, then repeat if the spend is fixed and the work is redone.',
        ['Valid branch A','3 work units','Candidate'],['Invalid branch B','5 work units','Rejected'],
        'Check validity first and compare accumulated work second.','Only A is valid. If B is rebuilt without the double spend and has more accumulated work than A, the node switches to B. These work units are fictional.']),
    discuss:task(
      ['¿Cuánto sumaron las comisiones?','En BTC redondeados, el bloque 630.000 tenía un subsidio de 6,25 y el 840.000 de 3,125. Resten el subsidio al total de cada tarjeta y contrasten los datos históricos.',
        ['Bloque 630.000','7,160 BTC','≈ 0,910 BTC'],['Bloque 840.000','40,751 BTC','≈ 37,626 BTC'],
        'La recompensa total incluye subsidio y comisiones.','Las comisiones del bloque de 2024 superaron ampliamente su subsidio. En el bloque de 2020 ocurrió lo contrario. Dos bloques aislados no permiten predecir el siguiente.'],
      ['How much came from fees?','In rounded BTC, block 630,000 had a subsidy of 6.25 and block 840,000 had 3.125. Subtract the subsidy from each total and compare with the historical data.',
        ['Block 630,000','7.160 BTC','≈ 0.910 BTC'],['Block 840,000','40.751 BTC','≈ 37.626 BTC'],
        'The total reward includes the subsidy and fees.','Fees far exceeded the subsidy in the 2024 block. The reverse was true for the 2020 block. Two isolated blocks cannot predict the next one.'])
  },
  chain:{
    extend:task(
      ['¿Prometerían diez minutos?','Conviertan a minutos y segundos los intervalos entre las marcas de tres cabeceras de 2020. Redacten un aviso de espera que sirva para los dos casos.',
        ['Hasta 630.000','20 s','0 min 20 s'],['Hasta 630.001','2.347 s','39 min 7 s'],
        'Un promedio de muchos bloques no fija el tiempo para uno concreto.','Las marcas difieren en 20 s y en 39 min 7 s. No miden la recepción en un nodo. Un aviso posible es «Seguimos esperando un bloque que incluya tu pago».'],
      ['Would you promise ten minutes?','Convert two intervals between three 2020 block header timestamps to minutes and seconds. Write a waiting message that works in both situations.',
        ['To 630,000','20 s','0 min 20 s'],['To 630,001','2,347 s','39 min 7 s'],
        'A long-run average cannot schedule a particular block.','The header gaps are 20 s and 39 min 7 s. They do not measure node reception. One notice could say “Still waiting for a block that includes your payment.”']),
    discuss:task(
      ['¿En qué momento entregarían?','Cada tienda eligió su propio mínimo para este juego. P está en el bloque 100 y la punta es 101. Defiendan el criterio de la otra tienda y revisen la entrega al llegar el 102.',
        ['Tienda A','1 confirm.','Ya entrega'],['Tienda B','3 confirm.','Espera 1 más'],
        'Incluyan el propio bloque de P en la cuenta.','P lleva dos confirmaciones. Con el bloque 102 tendría tres si sigue en la cadena activa. Los mínimos del juego ilustran decisiones de riesgo, no una garantía.'],
      ['When would you deliver?','Each shop set its own minimum for this game. P is in block 100 and the tip is 101. Defend the other shop’s policy and reconsider delivery at block 102.',
        ['Shop A','1 conf.','Deliver now'],['Shop B','3 conf.','Wait for 1'],
        'Include the block containing P in the count.','P has two confirmations. Block 102 would make three if P stays on the active chain. The game’s thresholds illustrate risk decisions, not a guarantee.'])
  },
  privacy:{
    extend:task(
      ['¿Qué se puede vincular?','Cada letra es una dirección ficticia. Unan pagos que comparten destino. Luego X e Y se usan como entradas en el mismo pago. Dibujen qué pista nueva aparece.',
        ['Tres pagos A','X · X · X','Mismo destino'],['Tres pagos B','X · Y · Z','Tres destinos'],
        'Una dirección repetida es visible. Una persona detrás de ella no lo es necesariamente.','A permite agrupar los tres pagos por dirección. En B, usar X e Y juntas crea una pista adicional. Un pago colaborativo puede tener varios participantes.'],
      ['What can be linked?','Letters represent fictional addresses. Link payments sharing a destination. Now X and Y are spent together as inputs. Draw the new clue.',
        ['Payments A','X · X · X','Same target'],['Payments B','X · Y · Z','Three targets'],
        'A repeated address is visible. The person behind it may not be.','A links three payments by address. In B spending X and Y together adds a clue. Collaborative payments can have multiple participants.']),
    discuss:task(
      ['¿Hay una sola historia posible?','A las 12:00 hubo dos pagos de 800 sats. Un recibo solo muestra hora e importe. Inventen dos relatos compatibles. Después se conoce el destino Y.',
        ['Pago P','800 → X','No coincide'],['Pago Q','800 → Y','Candidato'],
        'Distingan identificar un pago entre dos de identificar a una persona.','Con hora e importe, ambos podían coincidir. Entre estas dos opciones solo Q llega a Y. Ese dato no demuestra por sí solo quién controla la dirección.'],
      ['Is there just one possible story?','Two 800 sat payments happened at noon. A receipt only shows time and amount. Invent two possible stories. Then reveal destination Y.',
        ['Payment P','800 → X','No match'],['Payment Q','800 → Y','Candidate'],
        'Distinguish identifying one of two payments from identifying a person.','Both could match the time and amount. Of these two, only Q reaches Y. That alone does not establish who controls the address.'])
  },
  lightning:{
    extend:task(
      ['¿Qué podría ver otro nodo?','El canal empieza con 8 fichas para Ana y 2 para Leo. Ana paga tres cafés de una ficha. Dibujen el saldo y qué se podría observar si cierran de común acuerdo.',
        ['Dentro','3 cafés','5 y 5'],['Al cerrar','1 transacción','5 y 5'],
        'Distingan los nuevos saldos del historial de pagos.','En el juego el cierre reparte cinco a cada lado. Un nodo que solo observa la cadena podría ver el cierre sin reconstruir los tres cafés. Omitimos comisiones y reservas.'],
      ['What could another node see?','The channel starts with 8 tokens for Ana and 2 for Leo. Ana buys three one-token coffees. Draw balances and what could be seen after a cooperative close.',
        ['Inside','3 coffees','5 and 5'],['Closing','1 transaction','5 and 5'],
        'Distinguish resulting balances from payment history.','The game closes with five on each side. An on-chain observer might see the close without reconstructing the three coffees. Fees and reserves are omitted.']),
    discuss:task(
      ['¿Puede Sol devolver el pago?','Cada ruta muestra dos saldos de salida hacia Sol. Cada tramo suma diez fichas entre ambos lados. Envíen tres por una sola ruta sin comisiones y dibujen el regreso.',
        ['Ruta A','6 → 2','Falta 1'],['Ruta B','4 → 5','Queda 1 → 2'],
        'Al mover tres en una dirección, sumen tres a los saldos de vuelta.','La segunda ruta funciona. En sentido inverso quedan 8 y 9 disponibles desde Sol. Devolver tres por esa ruta restaura los saldos iniciales.'],
      ['Can Sol send it back?','Each route shows two outbound balances toward Sol. Each hop holds ten tokens across both sides. Send three along a single route without fees and draw the return.',
        ['Route A','6 → 2','Short by 1'],['Route B','4 → 5','Leaves 1 → 2'],
        'Moving three in one direction adds three to reverse balances.','The second route works. In reverse order Sol now has 8 and 9 available along the path. Returning three on that route restores the initial balances.'])
  }
};
