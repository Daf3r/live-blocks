// Escenas introductorias y recorridos guiados. Cada par de textos sigue el orden ES, EN.
// Los nombres de las escenas también identifican las prácticas compartidas.
export const foundations={
  bitcoin:{
    node:{
      diagram:'nodeCheck',correct:1,
      question:['¿Qué es un nodo de Bitcoin?','What is a Bitcoin node?'],
      lead:['La cartera de Ana firma y envía el pago P. Un nodo es una computadora con un programa de Bitcoin que revisa pagos y bloques.','Ana’s wallet signs payment P for the book and sends it. A node is a computer running Bitcoin software that checks payments and blocks.'],
      easy:['Ana paga con la cartera del teléfono. Una computadora revisa su pago. En Bitcoin, esa computadora se llama nodo.','Ana pays with the wallet on her phone. A computer checks her payment. In Bitcoin, this computer is called a node.'],
      captions:[['Cartera de Ana','Nodo de Bitcoin','A la izquierda, el teléfono con el pago P. A la derecha, una computadora que revisa pagos.'],['Ana’s wallet','Bitcoin node','On the left, a phone with payment P. On the right, a computer that checks payments.']],
      action:['Enviar al nodo','Send to the node'],
      ask:['¿Quién revisa el pago de Ana?','Who checks the payment after Ana sends it?'],
      options:[['La cartera','El nodo'],['The wallet','The node']],
      hint:['Busca la pantalla donde se comprueban la firma y el dinero disponible.','Find the screen that checks the signature and the available funds.'],
      result:['Firma válida y dinero disponible. El nodo guarda P en su lista de espera, la mempool. Aún falta la confirmación.','The node checks that the signature is valid and Ana can still spend the money. It keeps P on its waiting list, the mempool. The payment still needs a confirmation.'],
      guide:['Pide a alguien que haga de cartera y pase una nota con la letra P. Otra persona hace de nodo. ¿Qué revisaría antes de pasar una copia? Pulsa «Revisar el pago» y señala las dos marcas en la pantalla.','Ask someone to play the wallet and hand over a note marked P. Another person plays the node. What would they check before sharing a copy? Press “Check payment” and point to both marks on the screen.'],
      deep:['Lo que hace que una computadora sea un nodo es el programa que ejecuta. Una misma computadora puede tener cartera y nodo.','Running node software is what makes a computer a node. A wallet and a node can run on the same computer.']
    },
    mining:{
      diagram:'mineCheck',correct:0,
      question:['¿Cómo se confirma un pago?','How is Ana’s payment confirmed?'],
      lead:['Un minero agrupa pagos en un bloque. Sus máquinas prueban números hasta encontrar una solución. Entonces envía el bloque.','A miner groups payments into a block. The miner uses machines that try many numbers. Once the miner finds a solution, they send the block to the network.'],
      easy:['El minero arma un bloque con varios pagos, incluido el de Ana. Los nodos revisan el bloque.','The miner builds a block with several payments, including Ana’s. Nodes check the block.'],
      captions:[['Minero','Nodo de Bitcoin','A la izquierda, una máquina con dos ventiladores. En el centro, un bloque con P. A la derecha, la computadora que lo revisa.'],['Miner','Bitcoin node','On the left, a machine with two fans. In the middle, a block with P. On the right, the computer that checks it.']],
      action:['Enviar el bloque','Send the block'],
      ask:['¿Quién propone el bloque que incluye el pago P?','Who proposes the block that includes payment P?'],
      options:[['El minero','El nodo que lo revisa'],['The miner','The node checking it']],
      hint:['Busca la máquina con dos ventiladores que prueba números.','Look for the machine with two fans that tries numbers.'],
      result:['El nodo revisa el bloque del minero y lo añade a su cadena. El pago P ya tiene una confirmación.','The node checks the miner’s block and adds it to its chain. Payment P now has one confirmation.'],
      guide:['Señala P en el bloque. Pide que indiquen qué equipo propone el bloque y cuál lo revisa. Envía el bloque. ¿Qué cambió para Leo desde que el pago estaba en espera?','Point to P in the block. Ask the group to identify which machine proposes the block and which checks it. Send the block. What changed for Leo since the payment was waiting?'],
      deep:['Cada nodo comprueba por su cuenta el trabajo del minero y los pagos del bloque. Un minero también puede tener su propio nodo.','Each node independently checks the miner’s proof of work and the payments in the block. A miner can also run a node.']
    },
    start:{
      diagram:'purchase',correct:1,
      question:['¿Qué es Bitcoin?','What is Bitcoin?'],
      lead:['Bitcoin es una red para enviar dinero digital de una persona a otra por internet. Ana la usa para pagarle a Leo un libro sin pasar por un banco.','Bitcoin is a network for sending digital money from one person to another online. Ana uses it to pay Leo for a book without going through a bank.'],
      easy:['Con Bitcoin puedes enviar dinero por internet. Ana compra un libro que vende Leo.','With Bitcoin you can send money over the internet. Ana buys a book from Leo.'],
      captions:[['Ana compra','Leo vende','Ana tiene el dinero y Leo tiene un libro.'],['Ana buys','Leo sells','Ana has the money and Leo has a book.']],
      action:['Hacer el intercambio','Make the exchange'],
      ask:['¿Quién recibe el dinero del libro?','Who gets the money for the book?'],
      options:[['Ana','Leo'],['Ana','Leo']],
      hint:['Señala a quien vende el libro.','Point to the person selling the book.'],
      result:['Leo recibe el dinero. Bitcoin es la red y el dinero que viaja por ella se llama bitcoin.','Leo gets the money. Bitcoin is the network and the money people send over it is called bitcoin.'],
      guide:['Muestra un libro. Pide a dos personas que representen la compra. Primero usen efectivo. Luego imaginen que viven lejos. ¿Cómo podría pagar Ana por internet?','Hold up a book. Have two people act out the sale using cash. Now imagine they live far apart. How could Ana pay over the internet?'],
      deep:['Muchas computadoras comprueban las mismas reglas para llevar un historial compartido de pagos.','Many computers check the same rules to maintain a shared payment history.']
    },
    example:{
      diagram:'price',correct:0,
      question:['¿Para qué sirve el dinero?','What is money for?'],
      lead:['El dinero sirve para poner precios y pagar. Ana tiene 1.000 sats y cada libro cuesta 1.000 sats. Un sat, o satoshi, es una parte pequeña de un bitcoin.','We use money to set prices and pay for things. Ana has 1,000 sats and each book costs 1,000 sats. A sat, or satoshi, is a tiny part of a bitcoin.'],
      easy:['Ana tiene 1.000 sats. Cada libro cuesta 1.000 sats. Los sats son partes pequeñas de un bitcoin.','Ana has 1,000 sats. Each book costs 1,000 sats. Sats are tiny parts of a bitcoin.'],
      captions:[['Un libro','Dos libros','Cada libro cuesta 1.000 sats.'],['One book','Two books','Each book costs 1,000 sats.']],
      action:['Sumar los precios','Add the prices'],
      ask:['¿Para cuántos libros le alcanza a Ana?','How many books can Ana afford?'],
      options:[['Uno','Dos'],['One','Two']],
      hint:['Cuenta una etiqueta de 1.000 por cada libro.','Count one 1,000 sat price tag for each book.'],
      result:['Un libro cuesta 1.000 sats y dos cuestan 2.000. Se puede pagar con una fracción de un bitcoin.','One book costs 1,000 sats and two cost 2,000. You can pay with a fraction of a bitcoin.'],
      guide:['Escribe un precio en dólares y exprésalo en centavos. Repite con las etiquetas en sats. Pregunta si para pagar algo pequeño haría falta un bitcoin entero.','Write a price in dollars and express it in cents. Repeat with the sat labels. Ask whether a small purchase would require a whole bitcoin.'],
      deep:['El precio es inventado. Para comparar los libros dejamos fuera la comisión de enviar el pago.','The price is fictional. We leave the payment fee out when comparing books.']
    }
  },
  wallet:{
    start:{
      diagram:'wallet',correct:0,
      question:['¿Qué es una cartera de Bitcoin?','What is a Bitcoin wallet?'],
      lead:['Ana usa una aplicación para recibir y enviar bitcoin. Es su cartera. Dentro tiene una clave secreta que le permite aprobar cada pago.','Ana uses an app to receive and send bitcoin. It’s her wallet. It holds a secret key that lets her approve payments.'],
      easy:['Ana usa una cartera para pagar por internet. Su clave secreta le permite aprobar un pago.','Ana uses a wallet to pay online. Her secret key lets her approve a payment.'],
      captions:[['Cartera de Ana','Recibo','La cartera tiene una clave. El recibo muestra una compra.'],['Ana’s wallet','Receipt','The wallet holds a key. The receipt shows a purchase.']],
      action:['Autorizar un pago','Authorize a payment'],
      ask:['¿Con qué puede Ana aprobar un pago?','What can Ana use to approve a payment?'],
      options:[['Su cartera','Un recibo anterior'],['Her wallet','An old receipt']],
      hint:['Busca dónde está la clave de Ana.','Look for Ana’s key.'],
      result:['La cartera usa la clave para firmar el pago. La firma demuestra que Ana puede gastar esos fondos sin mostrar su clave.','The wallet uses the key to sign. The signature proves Ana can spend those funds without revealing her key.'],
      guide:['Pide que nombren dos cosas que llevan en una billetera. Dibuja una llave y un recibo. ¿Cuál sirve para dar permiso y cuál recuerda una compra?','Ask for two things people carry in a wallet. Draw a key and a receipt. Which can grant permission and which records a purchase?'],
      deep:['En este ejemplo Ana controla sus claves. Algunas aplicaciones dejan el control de las claves a un proveedor.','Ana controls her keys in this example. Some apps leave control of the keys with a provider.']
    },
    example:{
      diagram:'available',correct:1,
      question:['¿Cómo sabe Ana cuánto tiene?','How does Ana know her balance?'],
      lead:['La cartera busca en el registro de Bitcoin los pagos que Ana recibió y todavía puede usar. Las fichas tachadas ya se gastaron.','The wallet checks Bitcoin’s records for money Ana received and can still spend. The crossed-out tokens have already been spent.'],
      easy:['Ana recibió dos grupos de fichas. Ya gastó el grupo tachado. Cuenta las que todavía tiene.','Ana received two groups of tokens. She already spent the crossed-out group. Count what is left.'],
      captions:[['Ya gastó','Aún tiene','Dos fichas tachadas y tres disponibles.'],['Already spent','Still available','Two crossed-out tokens and three available.']],
      action:['Calcular el saldo','Find the balance'],
      ask:['¿Cuántas fichas le quedan a Ana?','How many tokens does Ana have left?'],
      options:[['Cinco','Tres'],['Five','Three']],
      hint:['Deja fuera las fichas tachadas.','Leave out the crossed-out tokens.'],
      result:['Quedan tres. El saldo disponible suma solo los pagos que Ana todavía puede gastar.','Three remain. The available balance adds up only the payments Ana can still spend.'],
      guide:['Reparte cinco fichas y retira dos. Pide que señalen las disponibles. Después pregunta si dos pagos que siguen disponibles podrían combinarse para una compra.','Hand out five tokens and take two away. Point out the available ones. Ask whether two available payments could be combined for a purchase.'],
      deep:['Cada parte recibida que sigue disponible se llama salida sin gastar o UTXO.','Each available piece received is called an unspent transaction output, or UTXO.']
    }
  },
  safety:{
    start:{
      diagram:'access',correct:1,
      question:['¿Para qué sirve una clave privada?','What does a private key protect?'],
      lead:['Para recibir un pago das una dirección. Para gastar usas una clave privada. Piensa en tu casa. Puedes dar la dirección sin entregar la llave.','You give out an address to get paid. To spend, you use a private key. Think of your home. You can give out the address and keep the key.'],
      easy:['Una dirección ayuda a encontrar una casa. Una llave abre la puerta. La clave privada de tu cartera es como esa llave.','An address helps you find a house. A key opens the door. Your wallet’s private key is like that key.'],
      captions:[['Dirección','Llave','Una casa identificada con la letra X y una llave.'],['Address','Key','A house marked X and a key.']],
      action:['Abrir la puerta','Open the door'],
      ask:['¿Qué tienes que guardar en secreto?','What must you keep secret?'],
      options:[['La dirección','La clave privada'],['The address','The private key']],
      hint:['Piensa en lo que permite abrir la puerta.','Think about what opens the door.'],
      result:['La clave privada permite gastar. Puedes dar una dirección de cobro a quien va a pagarte y conservar la clave en secreto.','The private key lets you spend. You can give a receiving address to the payer while keeping the key secret.'],
      guide:['Usa una casa inventada. Compara dar indicaciones a un repartidor con entregarle la llave. No solicites ejemplos de datos reales.','Use a fictional house. Compare giving a courier directions with handing over the key. Never ask for real information.'],
      deep:['Una dirección de cobro también puede revelar actividad. Compártela solo cuando sea necesario.','A receiving address can also reveal activity. Share it only when needed.']
    },
    example:{
      diagram:'scam',correct:0,
      question:['¿Para qué sirven las palabras de recuperación?','What if someone asks for your backup?'],
      lead:['Hay carteras que se pueden recuperar con unas palabras secretas si pierdes el teléfono. Alguien dice que quiere ayudarte y te las pide por chat.','Some wallets use secret recovery words to restore access if you lose your phone. Someone claiming to help asks for them in a chat.'],
      easy:['Las palabras de recuperación pueden abrir tu cartera en otro teléfono. Alguien te las pide por mensaje.','Recovery words can open your wallet on another phone. Someone asks for them in a message.'],
      captions:[['Respaldo privado','Chat','Una copia protegida y un mensaje que pide las palabras.'],['Private backup','Chat','A protected backup and a message asking for the words.']],
      action:['Proteger las palabras','Protect the words'],
      ask:['¿Qué haces si te piden esas palabras?','What do you do if they ask for those words?'],
      options:[['Cerrar el chat','Mandar una foto'],['Close the chat','Send a photo']],
      hint:['Una foto también permite leer las palabras.','A photo also lets people read the words.'],
      result:['Cierra el chat. Con esas palabras otra persona podría controlar los fondos. Busca ayuda por un canal que verifiques por tu cuenta.','Close the chat. Someone with those words could control the funds. Seek help through a channel you verify independently.'],
      guide:['Lee un mensaje ficticio de ayuda urgente. Ensayen cómo detenerse y consultar a alguien de confianza. Nunca escriban palabras reales en la pizarra.','Read a fictional urgent support message. Rehearse stopping and asking someone trusted for help. Never write real recovery words on the board.'],
      deep:['El respaldo necesario depende del tipo de cartera. Sigue sus instrucciones de recuperación en un entorno privado.','Required backups vary by wallet. Follow its recovery instructions in private.']
    }
  },
  payment:{
    start:{
      diagram:'order',correct:0,
      question:['¿Qué es una transacción de Bitcoin?','What is a Bitcoin transaction?'],
      lead:['Ana quiere darle 2 fichas a Leo. Su cartera prepara un mensaje que dice cuánto va a enviar y a quién. Ese mensaje se llama transacción.','Ana wants to pay Leo 2 tokens. Her wallet prepares a message saying how much to send and to whom. That message is called a transaction.'],
      easy:['Ana quiere pagar dos fichas a Leo. Su aplicación prepara un mensaje de pago. Ese mensaje se llama transacción.','Ana wants to pay Leo two tokens. Her app prepares a payment message called a transaction.'],
      captions:[['Pedido','Mensaje de pago','El pedido y el mensaje indican dos fichas para Leo.'],['Order','Payment message','The order and message both show two tokens for Leo.']],
      action:['Comparar los datos','Compare details'],
      ask:['¿Qué debe decir el pago de Ana?','What should Ana’s payment say?'],
      options:[['Dos para Leo','Dos para Ana'],['Two for Leo','Two for Ana']],
      hint:['Busca el nombre de quien debe cobrar.','Find the name of the person who should get paid.'],
      result:['Las dos fichas van a Leo. En un pago real, la cartera usa una dirección de cobro para indicar el destino.','The two tokens go to Leo. In a real payment the wallet uses a receiving address to specify the destination.'],
      guide:['Representa una tienda. Una persona dicta un pedido y otra lo escribe. Pide al grupo comprobar por separado el destino y la cantidad. Usa solo fichas ficticias.','Act out a shop. One person dictates an order and another writes it down. Check the destination and amount separately. Use pretend tokens only.'],
      deep:['El mensaje también indica qué fondos se gastan y puede incluir dinero que vuelve a la cartera como cambio.','The message also specifies which funds are spent and may include money returned to the wallet as change.']
    },
    example:{
      diagram:'review',correct:1,
      question:['¿Qué revisas antes de enviar?','What do you check before sending?'],
      lead:['Leo pide 2 fichas en la dirección X. La cartera de Ana muestra 2 fichas para Y. La cantidad coincide, pero la dirección es diferente.','Leo asks for 2 tokens at address X. Ana’s wallet shows 2 for Y. The amount matches, but the address is different.'],
      easy:['Leo pide dos fichas en X. Busca una diferencia entre el pedido y la pantalla.','Leo asks for two tokens at X. Spot a difference between the order and the screen.'],
      captions:[['Leo pide','La cartera muestra','Pedido de dos fichas en X. El borrador indica dos en Y.'],['Leo requests','Wallet shows','The order says two tokens to X. The draft says two to Y.']],
      action:['Marcar la diferencia','Spot the difference'],
      ask:['¿Qué debería hacer Ana antes de pagar?','What should Ana do before paying?'],
      options:[['Enviar ahora','Parar y verificar'],['Send now','Stop and check']],
      hint:['Mira la letra junto a las fichas en cada lado.','Look at the letter next to the tokens on each side.'],
      result:['El destino Y es distinto de X. Ana verifica la dirección con Leo y corrige el mensaje antes de firmar, es decir, de autorizar el pago.','Y differs from X. Ana checks the address with Leo and corrects the message before signing, which means approving the payment.'],
      guide:['Cambia una letra en un pedido inventado. Que una pareja encuentre la diferencia. Corrige el destino en voz alta antes de seguir con el pago P.','Change one letter in a fictional order. Have a pair spot the difference. Correct the destination aloud before continuing to payment P.'],
      deep:['En la práctica se comprueba la dirección completa y también la comisión que propone la cartera.','In practice, check the entire address and the fee suggested by the wallet.']
    }
  },
  mempool:{
    start:{
      diagram:'waiting',correct:0,
      question:['¿Qué es la mempool?','What is the mempool?'],
      lead:['Una computadora que revisa pagos de Bitcoin se llama nodo. Su lista de espera se llama mempool. El nodo ya aceptó el pago P y ahora P espera entrar en un bloque.','A computer that checks Bitcoin payments is called a node. Its waiting list is called a mempool. The node has accepted payment P. Now P is waiting to go into a block.'],
      easy:['Imagina dos bandejas. Una guarda los pagos que esperan. Se llama mempool. La otra muestra los que ya están en un bloque. Busca el pago P.','Imagine two trays. One holds waiting payments and is called the mempool. The other shows payments already in a block. Look for payment P.'],
      captions:[['En espera','En un bloque','El pago P está en la lista de espera. El bloque contiene otros pagos.'],['Waiting','In a block','Payment P is on the waiting list. The block contains other payments.']],
      action:['Localizar el pago P','Locate payment P'],
      ask:['¿Dónde está el pago P ahora?','Where is payment P now?'],
      options:[['En la mempool','En el bloque'],['In the mempool','In the block']],
      hint:['Busca la ficha P entre los pagos sueltos.','Look for P among the loose payments.'],
      result:['P espera en la mempool de este nodo. Otros nodos pueden tener listas distintas.','P is in this node’s mempool. Other nodes may have slightly different lists.'],
      guide:['Entrega tres notas de papel y dibuja una página vacía. Acepta dos notas para la lista de espera. Pide al grupo explicar qué queda pendiente y quién lleva esa lista.','Hand out three paper notes and draw a blank page. Accept two notes for the waiting list. Ask what is pending and who keeps that list.'],
      deep:['Cada nodo decide qué pagos conservar. El orden de llegada por sí solo no determina el próximo bloque.','Each node decides which payments to keep. Arrival order alone does not determine the next block.']
    },
    example:{
      diagram:'include',correct:1,
      question:['¿Cuándo sale P de la lista?','When does P leave the list?'],
      lead:['Un bloque es un grupo de pagos. Cuando el nodo acepta un bloque que incluye el pago P, ese pago se confirma y sale de la lista de espera.','A block is a group of payments. When a node accepts a block containing payment P, that payment is confirmed and leaves the waiting list.'],
      easy:['Un bloque es como una página con pagos. Cuando P queda en la nueva página del registro, pasa de pendiente a confirmado.','A block is like a page of payments. When P appears on the new page of the record it goes from pending to confirmed.'],
      captions:[['Mempool','Bloque nuevo','P espera junto a otros pagos. El bloque nuevo incluirá P.'],['Mempool','New block','P waits with other payments. The new block will include P.']],
      action:['Incluir P en el bloque','Include P in the block'],
      ask:['Si solo se confirmó P, ¿qué pagos siguen esperando?','If only P was confirmed, which payments are still waiting?'],
      options:[['Todos, incluido P','Los demás'],['All, including P','The others']],
      hint:['Mueve solo la ficha P de una bandeja a la otra.','Move only P from one tray to the other.'],
      result:['P sale de la lista porque ya está en el bloque. Los demás pagos de este ejemplo siguen pendientes.','P leaves the list because it is in the block. The other payments in this example are still pending.'],
      guide:['Mueve una nota a la página y deja el resto en la mesa. Pregunta si basta con ver un bloque nuevo o si hay que buscar el pago dentro.','Move one note onto the page and leave the rest on the table. Ask whether seeing a new block is enough or if you must look for the payment inside.'],
      deep:['Un pago también puede salir de una mempool por otros motivos. Para confirmar hay que verificar que quedó en la cadena activa.','A payment can leave a mempool for other reasons too. Confirmation requires inclusion in the active chain.']
    }
  },
  relay:{
    start:{
      diagram:'nodes',correct:1,
      question:['¿Qué es un nodo de Bitcoin?','What is a Bitcoin node?'],
      lead:['Un nodo es una computadora que revisa pagos y comparte mensajes con otras. Ana envía el pago P al nodo A. El mensaje aún va de camino a B.','A node is a computer that checks payments and shares messages with other computers. Ana sends payment P to node A. It’s still on its way to B.'],
      easy:['Dos computadoras revisan pagos. Se llaman nodos. A tiene el mensaje P y puede pasárselo a B.','Two computers check payments. They are called nodes. A has message P and can pass it to B.'],
      captions:[['Nodo A','Nodo B','A ha recibido P. B espera el mensaje.'],['Node A','Node B','A has received P. B is waiting for the message.']],
      action:['Pasar el mensaje','Pass the message'],
      ask:['¿Qué nodo todavía no ha recibido P?','Which node hasn’t received P yet?'],
      options:[['A','B'],['A','B']],
      hint:['Busca la pantalla que todavía está vacía.','Look for the screen that is still empty.'],
      result:['B recibe una copia y la revisa por su cuenta. Compartir el mensaje entre nodos se llama propagación.','B receives a copy and checks it independently. Sharing a message between nodes is called propagation.'],
      guide:['Entrega una nota al primer equipo. Antes de pasarla al segundo, pregunta qué sabe cada uno. Que el segundo equipo la revise antes de reenviarla.','Give the first team a note. Before passing it to the second, ask what each team knows. Have the second check it before passing it on.'],
      deep:['El nodo puede anunciar que tiene un pago. Sus vecinos pueden pedirle el mensaje si aún les falta.','A node can announce a payment. Its neighbors can request the message if they do not already have it.']
    },
    example:{
      diagram:'limits',correct:0,
      question:['¿Quién decide qué pagos guardar?','Who decides which payments to keep?'],
      lead:['La tarifa se mide en satoshis por unidad de espacio (sat/vB). Para guardar un pago, el nodo A pide al menos 2 y el nodo B pide 4. Este pago ofrece 3.','The fee rate tells us how many satoshis a payment offers per unit of space (sat/vB). Node A requires at least 2 to keep a payment. Node B requires 4. This payment offers 3.'],
      easy:['Imagina dos listas de espera. Para entrar en A hacen falta 2 puntos y para entrar en B hacen falta 4. El pago ofrece 3 puntos.','Imagine two waiting lists. A requires 2 points and B requires 4. The payment offers 3 points.'],
      captions:[['Mínimo de A','Mínimo de B','A pide 2 por espacio. B pide 4. El pago ofrece 3.'],['A’s minimum','B’s minimum','A asks for 2 per space. B asks for 4. The payment offers 3.']],
      action:['Comparar los mínimos','Compare minimums'],
      ask:['¿Qué nodo acepta la oferta de 3?','Which node accepts an offer of 3?'],
      options:[['En A','En B'],['At A','At B']],
      hint:['Busca el mínimo que sea menor o igual a 3.','Look for a minimum of 3 or less.'],
      result:['A pide 2 y acepta la oferta de 3. B pide 4 y la deja fuera de su lista. Ambos pueden haber recibido el mismo mensaje.','A requires 2 and accepts 3. B requires 4 and leaves it off the list. Both may have received the same message.'],
      guide:['Asigna a cada equipo un mínimo distinto. Haz la misma oferta a los dos. Pregunta si rechazarla para su lista significa que el pago sea inválido.','Assign different minimums to two teams. Make both the same offer. Ask whether rejecting it for a local list makes the payment invalid.'],
      deep:['El mínimo local de la lista es distinto de las reglas de validez que los nodos comprueban al recibir un bloque.','The local minimum for a list is separate from the validity rules nodes check when a block arrives.']
    }
  },
  fees:{
    start:{
      diagram:'cost',correct:1,
      question:['¿Qué es una comisión de Bitcoin?','What is a Bitcoin fee?'],
      lead:['Ana envía 3 fichas a Leo. También paga 1 ficha por incluir su pago en un bloque. Esa cantidad extra se llama comisión.','Ana sends Leo 3 tokens. She pays 1 extra to get her payment included in a block. That extra amount is called a fee.'],
      easy:['Ana paga tres fichas a Leo. Añade una más para quien registre el pago. Esa ficha extra es la comisión.','Ana pays Leo three tokens. She adds one for whoever records the payment. That extra token is the fee.'],
      captions:[['Para Leo','Comisión','Leo recibe tres fichas. El minero puede cobrar una de comisión.'],['For Leo','Fee','Leo gets three tokens. The miner can collect one as a fee.']],
      action:['Sumar el gasto','Add up the cost'],
      ask:['¿Cuántas fichas gasta Ana en total?','How many tokens does Ana spend altogether?'],
      options:[['Tres','Cuatro'],['Three','Four']],
      hint:['Incluye la ficha extra en el total.','Include the extra token in the total.'],
      result:['Ana gasta cuatro. Leo recibe tres y el minero que incluye el pago puede cobrar una de comisión.','Ana spends four. Leo receives three and the miner who includes the payment can collect one as a fee.'],
      guide:['Reparte cuatro fichas. Asigna los papeles de Ana, Leo y quien arma el bloque. Pide que distingan lo que recibe Leo de lo que sale de la cartera de Ana.','Hand out four tokens. Assign the roles of Ana, Leo and the block builder. Distinguish what Leo receives from what leaves Ana’s wallet.'],
      deep:['La comisión es la diferencia entre el valor que entra en la transacción y lo que se asigna a sus salidas, incluido el cambio.','The fee is the difference between the transaction’s input value and all its outputs, including change.']
    },
    example:{
      diagram:'space',correct:0,
      question:['¿Por qué importa el espacio?','Why does space matter?'],
      lead:['Imagina que un bloque es una caja con casillas. P y Q ofrecen 4 fichas de comisión cada uno. P ocupa una casilla y Q ocupa dos.','Imagine a block is a box with slots. P and Q each offer a fee of 4 tokens. P takes one slot and Q takes two.'],
      easy:['Cada pago ofrece cuatro fichas. P usa una caja y Q usa dos. Compara cuántas fichas hay en una sola caja.','Each payment offers four tokens. P uses one box and Q uses two. Compare the tokens in just one box.'],
      captions:[['Pago P','Pago Q','P ofrece cuatro en una casilla. Q ofrece dos en cada una de dos casillas.'],['Payment P','Payment Q','P offers four in one square. Q offers two in each of two squares.']],
      action:['Comparar por casilla','Compare per square'],
      ask:['¿Qué pago ofrece más por cada casilla?','Which payment offers more per slot?'],
      options:[['P','Q'],['P','Q']],
      hint:['Compara una sola casilla de cada lado.','Compare a single square on each side.'],
      result:['P ofrece cuatro por casilla y Q ofrece dos. En Bitcoin se usan satoshis por byte virtual (sat/vB), una cantidad por unidad de espacio.','P offers four per square and Q offers two. Bitcoin uses satoshis per virtual byte (sat/vB), an amount per unit of space.'],
      guide:['Dibuja tres casillas y reparte ocho fichas como en el ejemplo. Pregunta qué cambia si Q ofrece seis en total. Un satoshi es una pequeña parte de un bitcoin.','Draw three squares and place eight tokens as shown. Ask what changes if Q offers six in total. A satoshi is a tiny part of a bitcoin.'],
      deep:['La tarifa se calcula dividiendo la comisión entre el tamaño virtual. Ofrecer más por espacio puede ayudar, sin garantizar un plazo.','Divide the fee by virtual size to get the fee rate. A higher rate may help but cannot guarantee a deadline.']
    }
  },
  traffic:{
    start:{
      diagram:'capacity',correct:0,
      question:['¿Qué es la congestión en Bitcoin?','What is Bitcoin congestion?'],
      lead:['Los pagos esperan en una lista llamada mempool. Cuando llegan más de los que caben en los bloques, la fila crece. Aquí esperan 5 pagos iguales y caben 3.','Payments wait on a list called a mempool. When more arrive than fit in blocks, the line grows. Five equal payments are waiting and only three fit.'],
      easy:['Imagina que el bloque es un autobús. Hay 5 pagos en la fila y solo quedan 3 asientos. Cada pago ocupa un asiento.','Imagine a block is a bus. Five payments are waiting in line and only three seats are free. Each payment takes up one seat.'],
      captions:[['Pagos en espera','Espacios libres','Cinco pagos del mismo tamaño y tres lugares disponibles.'],['Waiting payments','Open spaces','Five equal-sized payments and three open spaces.']],
      action:['Llenar el bloque','Fill the block'],
      ask:['¿Cuántos quedan en la fila?','How many are left in line?'],
      options:[['Dos','Tres'],['Two','Three']],
      hint:['Aparta un pago por cada espacio libre.','Set aside one payment for each available space.'],
      result:['Entran tres y esperan dos. Un bloque lleno puede dejar pagos pendientes para los siguientes.','Three fit and two wait. A full block can leave some payments waiting for later blocks.'],
      guide:['Marca tres lugares y reparte cinco tarjetas iguales. Pide que ocupen los lugares y cuenten las tarjetas que siguen fuera. Evita prometer un orden de entrada.','Mark three spaces and hand out five equal cards. Fill the spaces and count what is still outside. Avoid promising an order of entry.'],
      deep:['En Bitcoin el límite depende del peso de las transacciones. La cantidad de pagos que caben varía con su tamaño.','In Bitcoin the limit depends on transaction weight. The number of payments that fit varies with their sizes.']
    },
    example:{
      diagram:'flow',correct:1,
      question:['¿Cómo sabemos si crece la fila?','How can we tell if the line is growing?'],
      lead:['Llegan 4 pagos a la lista de espera. Luego, 2 entran en un bloque y salen de la lista.','Four payments join the waiting list. Then two get into a block and leave the list.'],
      easy:['Cuatro se ponen en la fila y dos se van. Imagina que estás al final.','Four join the line and two leave it. Imagine you are at the back.'],
      captions:[['Llegan','Salen','Entran cuatro pagos y salen dos.'],['Arrivals','Departures','Four payments arrive and two leave.']],
      action:['Emparejar entradas y salidas','Match arrivals and departures'],
      ask:['¿La fila se hace más corta o más larga?','Does the line get shorter or longer?'],
      options:[['Más corta','Más larga'],['Shorter','Longer']],
      hint:['Empareja cada salida con una llegada. ¿De qué lado sobran fichas?','Match each departure to one arrival. Which side has tokens left?'],
      result:['La fila crece en dos pagos. Para que se acorte, deben salir más de los que entran en ese tiempo.','The line grows by two payments. For it to shrink, more must leave than arrive in that time.'],
      guide:['Repite dos rondas con cuatro llegadas y dos salidas. Invierte las cantidades. Pregunta cuánto tardaría en bajar la fila si ese ritmo se mantuviera.','Play two rounds with four arrivals and two departures. Swap the numbers. Ask how long it would take to clear the line at that rate.'],
      deep:['En una lista real conviene comparar también el espacio que entra y sale. Un solo pago puede ocupar más que varios pequeños.','For a real list, compare the space arriving and leaving as well. One payment can take more space than several small ones.']
    }
  },
  mining:{
    start:{
      diagram:'build',correct:1,
      question:['¿Qué es la minería de Bitcoin?','What is Bitcoin mining?'],
      lead:['Los pagos de Bitcoin se registran en grupos llamados bloques. Los mineros eligen pagos y usan computadoras para intentar añadir el siguiente grupo al registro.','Bitcoin records payments in groups called blocks. Miners pick payments and use computers to try to add the next group to the record.'],
      easy:['Los mineros reúnen pagos como piezas de un rompecabezas. Con su computadora intentan añadir el grupo, o bloque, al registro de Bitcoin.','Miners gather payments like puzzle pieces. Their computers try to add the group, or block, to Bitcoin’s record.'],
      captions:[['Pagos sueltos','Bloque candidato','A la izquierda, el equipo del minero y nueve pagos sueltos. A la derecha, el bloque que está armando.'],['Loose payments','Candidate block','The miner’s machine and nine loose payments on the left. The block being assembled on the right.']],
      action:['Armar un bloque','Build a block'],
      ask:['¿Qué prepara un minero con esos pagos?','What does a miner build with those payments?'],
      options:[['Un pago suelto','Un bloque'],['A single payment','A block']],
      hint:['Busca el grupo que reúne varias piezas.','Find the group that combines several pieces.'],
      result:['Prepara un bloque candidato. Para proponerlo necesita demostrar que hizo el trabajo de cómputo exigido.','The miner builds a candidate block. To propose it the miner needs to show proof of the required computing work.'],
      guide:['Reparte notas con pagos inventados. Un equipo arma una página. Pregunta si bastaría con escribirla para que los demás la acepten.','Hand out notes with fictional payments. A team assembles a page. Ask if simply writing it is enough to make others accept it.'],
      deep:['Un bloque también señala al anterior. Cambiar los pagos de la propuesta cambia el trabajo que hay que demostrar.','A block also points to its predecessor. Changing the proposed payments changes the work that must be proven.']
    },
    example:{
      diagram:'verifyBlock',correct:0,
      question:['¿Quién comprueba el bloque?','Who checks the block?'],
      lead:['Un minero encontró una solución al problema de su bloque. Antes de aceptarlo, otras computadoras, los nodos, revisan la solución y cada pago. Uno falla.','A miner found a solution for a block. Other computers, called nodes, check that solution and every payment before accepting it. One payment fails.'],
      easy:['Una persona arma un rompecabezas. Otras comprueban que todas las piezas encajen. Los nodos hacen esa revisión.','One person assembles a puzzle. Others check that all the pieces fit. Nodes do that checking.'],
      captions:[['Propuesta','Nodo que revisa','El bloque contiene un pago marcado con una cruz. El nodo debe decidir.'],['Proposal','Checking node','The block includes a payment marked with a cross. The node must decide.']],
      action:['Revisar la propuesta','Check the proposal'],
      ask:['¿Qué hace el nodo si un pago es inválido?','What does the node do if one payment is invalid?'],
      options:[['Lo rechaza','Lo acepta'],['Reject it','Accept it']],
      hint:['Para que encaje el conjunto deben encajar todas las piezas.','For the whole puzzle to fit, every piece must fit.'],
      result:['El nodo rechaza el bloque. Incluso si el minero encontró la prueba, todos los pagos deben cumplir las reglas.','The node rejects the block. Even if the miner found the proof, every payment must follow the rules.'],
      guide:['Dibuja una cruz en un pago de la propuesta. Pide al grupo que explique su decisión. Luego separa la tarea de buscar un resultado de la de verificarlo.','Mark one proposed payment with a cross. Ask the group to explain its decision. Separate the work of finding a result from checking it.'],
      deep:['La prueba de trabajo es difícil de encontrar y rápida de comprobar. El próximo juego representa esa búsqueda con números pequeños.','Proof of work is hard to find and quick to check. The next game models that search with small numbers.']
    }
  },
  chain:{
    start:{
      diagram:'chain',correct:0,
      question:['¿Qué es la cadena de bloques?','What is the blockchain?'],
      lead:['Imagina un libro donde se anotan los pagos. Cada bloque es como una página nueva que señala a la anterior. Todas juntas forman la cadena de bloques.','Imagine a book of payments. Each block is like a new page pointing to the one before it. Together they form the blockchain.'],
      easy:['Imagina un libro de pagos. Cada página nueva se une a la anterior. En Bitcoin esas páginas se llaman bloques.','Imagine a book of payments. Each new page joins the previous one. Bitcoin calls these pages blocks.'],
      captions:[['Bloque anterior','Bloque nuevo','El bloque 2 se une al bloque 1.'],['Previous block','New block','Block 2 links to block 1.']],
      action:['Unir los bloques','Link the blocks'],
      ask:['¿Qué pasa con el bloque 1 al añadir el 2?','What happens to block 1 when block 2 is added?'],
      options:[['Sigue en el historial','Se borra'],['It stays in the record','It disappears']],
      hint:['Al agregar una página, ¿qué pasa con la página anterior?','When you add a page, what happens to the previous one?'],
      result:['El bloque 1 permanece. El bloque 2 se enlaza con él y extiende el historial.','Block 1 stays. Block 2 links to it and extends the record.'],
      guide:['Numera dos hojas. En la segunda escribe a qué hoja sigue. Pide que las unan y expliquen cómo sabrían cuál va primero.','Number two sheets. Write on the second which sheet it follows. Link them and ask how to tell which came first.'],
      deep:['El enlace usa una huella digital del bloque anterior. Si cambia ese bloque, también cambia su huella.','The link uses a digital fingerprint of the previous block. Changing the block changes its fingerprint.']
    },
    example:{
      diagram:'first',correct:1,
      question:['¿Qué es una confirmación?','What is a confirmation?'],
      lead:['El pago P de Ana está en espera. Cuando aparece en un bloque que se añade a la cadena, recibe su primera confirmación.','Ana’s payment P is waiting. When it appears in a block added to the chain, it gets its first confirmation.'],
      easy:['Al principio P espera. Cuando P entra en una página del registro, recibe su primera confirmación.','P starts out waiting. When it enters a page of the record, it gets its first confirmation.'],
      captions:[['En espera','En el registro','P espera fuera del bloque y después entra en él.'],['Waiting','Recorded','P waits outside the block and then enters it.']],
      action:['Registrar el pago P','Record payment P'],
      ask:['¿Cuántas confirmaciones tiene P en ese momento?','How many confirmations does P have then?'],
      options:[['Cero','Una'],['Zero','One']],
      hint:['Cuenta el propio bloque en el que aparece P.','Count the block that contains P itself.'],
      result:['P pasa de cero a una confirmación. Cada bloque que se añade después en esa cadena suma otra.','P goes from zero to one confirmation. Each subsequent block in that chain adds another.'],
      guide:['Coloca la nota P fuera de las hojas. Muévela a la última. Pide al grupo levantar tantos dedos como confirmaciones vea. Añade otra hoja.','Place note P outside the pages. Move it onto the last one. Have the group hold up a finger for each confirmation. Add another page.'],
      deep:['El número depende de la cadena que el nodo acepta en ese momento. Una reorganización puede cambiarlo.','The count depends on the chain the node currently accepts. A reorganization can change it.']
    }
  },
  privacy:{
    start:{
      diagram:'public',correct:1,
      question:['¿Qué se ve de un pago en Bitcoin?','What is visible in a Bitcoin payment?'],
      lead:['Cualquiera puede consultar el registro de pagos de Bitcoin. Aquí dice que se enviaron 2 fichas a X. Usamos X para representar una dirección que recibe dinero.','Anyone can read Bitcoin’s payment record. This entry shows 2 tokens sent to X. X stands for an address that receives money.'],
      easy:['Cualquiera puede leer esta página de pagos. Mira las fichas y la letra X. ¿Ves el nombre de alguna persona?','Anyone can read this page of payments. Look at the tokens and the letter X. Do you see a person’s name?'],
      captions:[['Registro público','Identidad','Dos fichas van a X. La identidad de quien recibe es desconocida.'],['Public record','Identity','Two tokens go to X. The recipient’s identity is unknown.']],
      action:['Ver la evidencia','See the evidence'],
      ask:['¿Qué sabes con solo leer el registro?','What can you tell just from the record?'],
      options:[['X pertenece a Ana','Dos fichas van a X'],['X belongs to Ana','Two tokens go to X']],
      hint:['Señala dónde está escrito cada dato.','Point to where each piece of information is written.'],
      result:['Vemos dos fichas para X. Para saber quién controla X hace falta información adicional.','We see two tokens going to X. Identifying who controls X requires more information.'],
      guide:['Divide la pizarra en «lo veo» y «lo imagino». Pide dos afirmaciones y clasifíquenlas. Trabaja siempre con destinos inventados.','Divide the board into “I see” and “I guess”. Classify two statements together. Always use made-up destinations.'],
      deep:['El historial puede examinarse mucho después. Una pista publicada mañana puede conectar datos de hoy.','The history can be examined much later. A clue shared tomorrow could connect information visible today.']
    },
    example:{
      diagram:'post',correct:0,
      question:['¿Qué cambia al publicar un recibo?','What changes when you post a receipt?'],
      lead:['Ana publica una foto de un recibo con su nombre y la dirección X. El registro público también muestra un pago a X.','Ana posts a photo of a receipt with her name and address X. The public record also shows a payment to X.'],
      easy:['En la foto de Ana aparece la letra X. En el registro de pagos también. Busca la pista que conecta los dos.','Ana’s photo shows X. So does the payment record. Find the clue linking the two.'],
      captions:[['Foto de Ana','Registro público','La foto muestra Ana y X. El registro muestra un pago a X.'],['Ana’s photo','Public record','The photo shows Ana and X. The record shows a payment to X.']],
      action:['Conectar las pistas','Connect the clues'],
      ask:['¿Qué dato conecta el recibo con el pago?','What connects the receipt to the payment?'],
      options:[['La misma X','El color de la foto'],['The same X','The photo’s color']],
      hint:['Compara las letras de ambos lados.','Compare the letters on both sides.'],
      result:['La X repetida permite relacionar datos. Es una pista, pero por sí sola no demuestra que Ana controle esa dirección.','The repeated X links the information. It is a clue, but on its own it does not prove Ana controls that address.'],
      guide:['Usa un recibo ficticio y tapa X. Pide que identifiquen otras pistas, por ejemplo el importe. Para explicar un pago usen una simulación.','Use a pretend receipt and cover X. Identify other clues such as the amount. Use a simulation when teaching about a payment.'],
      deep:['Evita publicar recibos reales. Una combinación de cantidad, hora y otros datos también puede identificar operaciones.','Avoid posting real receipts. A combination of amount, time and other details can also identify transactions.']
    }
  },
  lightning:{
    start:{
      diagram:'lightning',correct:1,
      question:['¿Qué es Lightning?','What is Lightning?'],
      lead:['Ana le compra pan a Leo tres veces. Con Lightning pueden pagar en bitcoin sin registrar cada compra en un bloque. Usan un canal para llevar la cuenta de lo que tiene cada uno.','Ana buys bread from Leo three times. Lightning lets them pay in bitcoin without recording each purchase in a block. They use a channel to track how much each person has.'],
      easy:['Lightning permite hacer varios pagos con bitcoin. Ana compra pan tres veces y con Leo actualiza una cuenta que comparten, llamada canal.','Lightning lets people make several bitcoin payments. Ana buys bread three times. She and Leo update a shared tally called a channel.'],
      captions:[['Tres compras','Un canal abierto','Tres compras de pan y un canal entre Ana y Leo.'],['Three purchases','One open channel','Three bread purchases and a channel between Ana and Leo.']],
      action:['Pagar por el canal','Pay through the channel'],
      ask:['¿Qué actualizan cada vez que Ana compra pan?','What do they update each time Ana buys bread?'],
      options:[['Un bloque nuevo','Su canal'],['A new block','Their channel']],
      hint:['Busca el acuerdo que ya está abierto entre los dos.','Look for the agreement already open between them.'],
      result:['Actualizan el reparto del dinero en el canal. Siguen usando bitcoin en cada compra.','They update the split of funds in the channel. They are still paying with bitcoin each time.'],
      guide:['Representen tres compras pequeñas en una tienda. Hagan una marca por compra. Pregunta si haría falta publicar cada marca si ambas partes acuerdan el nuevo reparto.','Act out three small purchases at a shop. Make one mark per purchase. Ask whether each mark needs publishing if both parties agree on the new split.'],
      deep:['En este ejemplo hay un canal directo. Lightning también permite enviar pagos a través de varios canales conectados.','This example uses a direct channel. Lightning can also route payments through multiple linked channels.']
    },
    example:{
      diagram:'split',correct:0,
      question:['¿De dónde sale el dinero del canal?','Where do channel funds come from?'],
      lead:['Al abrir el canal, Ana aparta 8 fichas y Leo 2. En este ejemplo no hay comisiones. Cuando se pagan entre ellos, solo cambia cuántas fichas tiene cada uno.','Ana sets aside 8 tokens and Leo sets aside 2 to open a channel. There are no fees in this example. Payments only change each person’s share.'],
      easy:['Ana tiene ocho fichas y Leo tiene dos. Juntas forman el dinero del canal. Cada pago cambia el reparto.','Ana has eight tokens and Leo has two. Together they make up the channel funds. Each payment changes the split.'],
      captions:[['Ana','Leo','Ocho fichas del lado de Ana y dos del lado de Leo.'],['Ana','Leo','Eight tokens on Ana’s side and two on Leo’s.']],
      action:['Contar las fichas','Count the tokens'],
      ask:['¿Cuántas fichas hay en el canal en total?','How many tokens are in the channel altogether?'],
      options:[['Diez','Ocho'],['Ten','Eight']],
      hint:['Cuenta los dos lados del canal.','Count both sides of the channel.'],
      result:['Siempre hay diez en este ejemplo. El reparto indica cuánto le corresponde a cada persona en ese momento.','There are always ten in this example. The split shows how much belongs to each person at that moment.'],
      guide:['Dibuja una línea entre ocho fichas y dos. Pide que cuenten el total. Predigan el reparto si Ana le paga dos a Leo y compruébenlo en el paso siguiente.','Draw a line between eight tokens and two. Count the total. Predict the split if Ana pays Leo two and check it in the next step.'],
      deep:['La apertura y el cierre de un canal usan la cadena de Bitcoin. Los pagos intermedios actualizan el acuerdo entre las partes.','Opening and closing a channel use the Bitcoin blockchain. Payments in between update the agreement between the parties.']
    }
  }
};

export function foundationPage(id,key,lang,depth){
  const card=foundations[id][key];
  const {diagram,correct}=card;
  const page={key,diagram,correct,custom:true,attempts:1,plain:card.easy[lang],lead:card[depth===0?'easy':'lead'][lang]};
  for(const field of ['question','captions','action','ask','options','hint','result','guide','deep']){
    page[field]=card[field][lang];
  }
  return page;
}
