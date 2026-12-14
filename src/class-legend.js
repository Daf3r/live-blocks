// El guion muestra solo los dibujos de la clase. Las láminas para imprimir
// usan las mismas definiciones e ilustraciones (tests/visual/laminas.mjs).
export const terms={
  wallet:[
    ['Cartera','Aplicación que prepara los pagos y te permite firmarlos. Aquí está en el teléfono de Ana.'],
    ['Wallet','An app that prepares payments and lets you sign them. Here it runs on Ana’s phone.']
  ],
  message:[
    ['Transacción','Mensaje que indica qué dinero se gasta y adónde va. El sobre y el cuadro P son el mismo pago.'],
    ['Transaction','A message saying which funds are spent and where they go. The envelope and square P show the same payment.']
  ],
  node:[
    ['Nodo','Computadora con un programa que comprueba si los pagos y los bloques cumplen las reglas de Bitcoin.'],
    ['Node','A computer running software that checks whether payments and blocks follow Bitcoin’s rules.']
  ],
  pool:[
    ['Mempool','Lista de pagos que un nodo aceptó y que siguen sin confirmar. Cada nodo tiene su propia lista.'],
    ['Mempool','The list of unconfirmed payments a node has accepted. Each node has its own list.']
  ],
  miner:[
    ['Minero','Reúne pagos en un bloque. Usa máquinas como esta para buscar una solución y proponer el bloque.'],
    ['Miner','Groups payments in a block and uses machines like this one to find a solution and propose the block.']
  ],
  block:[
    ['Bloque','Grupo de transacciones. Si el nodo añade el bloque con P a su cadena, el pago recibe su primera confirmación.'],
    ['Block','A group of transactions. When the block with P joins the chain the node follows, P has one confirmation.']
  ],
  address:[
    ['Dirección de cobro','Indica adónde enviar el pago. Puedes dársela a quien te va a pagar.'],
    ['Receiving address','Tells the sender where to send a payment. You can give it to the person paying you.']
  ],
  key:[
    ['Clave privada','Secreto que permite firmar para gastar. Se dibuja como una llave. Nunca la compartas.'],
    ['Private key','A secret that lets you sign to spend money. We draw it as a key. Never share it.']
  ],
  sign:[
    ['Firma digital','Prueba de que se autorizó ese gasto. El nodo la revisa sin conocer la clave privada.'],
    ['Digital signature','Proof that a spend was authorized. A node can check it without knowing the private key.']
  ],
  backup:[
    ['Respaldo','Una copia de las palabras de recuperación sirve para restaurar la cartera. Mantenlas en secreto.'],
    ['Backup','Recovery words let you restore your wallet. Keep them secret and out of the classroom.']
  ],
  fee:[
    ['Comisión','Cantidad que puede cobrar el minero por incluir un pago en su bloque.'],
    ['Fee','The amount a miner can collect for including a payment in a block.']
  ],
  ruler:[
    ['Tamaño virtual','Mide el espacio que ocupa un pago en bytes virtuales (vB). Sirve para comparar la comisión por espacio.'],
    ['Virtual size','Measures the space a payment uses in virtual bytes (vB). Use it to compare fees per unit of space.']
  ],
  network:[
    ['Red de Bitcoin','Los nodos conectados comparten pagos y bloques. Cada uno comprueba las reglas por su cuenta.'],
    ['Bitcoin network','Connected nodes share payments and blocks. Each checks the rules independently.']
  ],
  chain:[
    ['Cadena de bloques','Cada bloque enlaza con el anterior. Cada bloque que viene después del de P suma otra confirmación al pago.'],
    ['Blockchain','Each block links to the previous one. Each new block on top of the one containing P adds a confirmation to P.']
  ],
  search:[
    ['Explorador','Herramienta para buscar pagos y bloques. Una dirección por sí sola no te dice quién la usa.'],
    ['Explorer','A tool for looking up payments and blocks. An address alone does not tell you who uses it.']
  ],
  channel:[
    ['Canal Lightning','Dos participantes apartan dinero y actualizan sus saldos sin publicar cada pago en la cadena.'],
    ['Lightning channel','Two participants set funds aside and update their balances without publishing each payment on the blockchain.']
  ]
};

export const lessonTerms={
  bitcoin:['wallet','message','node','pool','miner','block'],
  wallet:['wallet','key','sign','address'],
  safety:['address','key','backup'],
  payment:['wallet','sign','message','node','block'],
  mempool:['message','node','pool','block'],
  relay:['node','network','pool','fee'],
  fees:['fee','ruler','miner'],
  traffic:['pool','ruler','fee','block'],
  mining:['miner','block','node'],
  chain:['block','chain','node'],
  privacy:['address','message','search'],
  lightning:['channel','message','chain']
};
