// Las frases del «modo aprender» y del glosario: clave → [término, frase corta, «más»]. Cortas,
// exactas y neutrales: sin promesas, sin juicios y sin precios. Un test (tests/learn.test.mjs)
// vigila que cada frase corta tenga 14 palabras o menos y que todo junto pese menos de 4 KB.
export const LEARN = {
  tx: ['Transacción (tx)', 'Mueve bitcoin: gasta salidas anteriores y crea salidas nuevas.', 'Lo que entra menos lo que sale es la fee, que cobra el minero.'],
  mempool: ['Mempool', 'Txs válidas que esperan a que un minero las incluya en un bloque.', 'Cada nodo guarda el suyo: no existe un mempool único.'],
  vb: ['vB (byte virtual)', 'Unidad de tamaño de una tx: su peso entre cuatro, redondeado hacia arriba.', 'En un bloque caben, como máximo, 1 millón de vB.'],
  satvb: ['sat/vB', 'La fee de una tx dividida entre su tamaño en vB.', 'Los mineros suelen incluir antes las txs que más pagan por vB. 1 BTC son 100 millones de sats.'],
  proximo: ['Próximo bloque', 'Fee estimada para entrar en el siguiente bloque.', 'La calcula el servidor con la cola de ahora; cambia a cada momento.'],
  corte: ['Corte', 'La fee más baja que entraría ahora en el próximo bloque estimado.', 'Por debajo, una tx espera a bloques posteriores.'],
  cola: ['Cola', 'Bloques que harían falta para vaciar el mempool de ahora.', 'Si llegan txs que pagan más, las de menor fee esperan más.'],
  altura: ['Altura', 'Posición de un bloque en la cadena: el bloque 0 fue el primero.', 'Cada bloque nuevo suma uno a la altura.'],
  bloque: ['Bloque', 'Grupo de txs que un minero añade a la cadena.', 'De media se mina uno cada 10 minutos; el intervalo real varía.'],
  estimados: ['Próximos (estimados)', 'Cómo quedarían los siguientes bloques con las txs que esperan ahora.', 'Es una previsión: el contenido real lo decide quien mine el bloque.'],
  confirmados: ['Confirmados', 'Bloques ya minados: sus txs forman parte de la cadena.', 'Cada bloque posterior añade una confirmación.'],
  mediana: ['Fee mediana', 'La mitad de las txs del bloque paga más por vB; el resto, menos.'],
  libre: ['Libre N %', 'Parte del bloque que quedó sin llenar.', 'Ocurre cuando esperan pocas txs o el minero incluye menos.'],
  halving: ['Halving', 'Cada 210.000 bloques, el subsidio por bloque se reduce a la mitad.', 'Ocurre cada cuatro años, aproximadamente. El subsidio es el bitcoin nuevo que emite cada bloque.'],
  dificultad: ['Dificultad', 'Lo difícil que es minar un bloque; se reajusta cada 2.016 bloques.', 'El ajuste busca que, de media, salga un bloque cada 10 minutos.'],
  cometa: ['Cometa', 'Estela breve cuando entra una tx que paga mucho o es muy grande.', 'Paga 20 veces la mediana del próximo bloque (y al menos 10 sat/vB) o mide 100 kvB o más.'],
  pool: ['Pool', 'Mineros que suman su potencia y se reparten lo que gana el grupo.', 'Quien mina el bloque elige qué txs incluye.'],
  hito: ['Hito', 'Marca en un bloque especial: altura redonda, ajuste de dificultad, halving o récord reciente.'],
  // la jerga de la ficha de una tx y de su panel «Privacidad»
  reuso: ['Reutilización de direcciones', 'Usar la misma dirección más de una vez: enlaza esos pagos entre sí.', 'Quien mire la cadena ve que son de la misma persona.'],
  cambio: ['Cambio', 'La parte que vuelve a quien paga, como la vuelta de un billete.', 'Si se distingue del pago, revela cuánto se pagó y cuánto queda.'],
  coinjoin: ['Coinjoin', 'Varias personas pagan juntas en una tx con salidas iguales.', 'Así no se sabe qué salida es de quién.'],
  payjoin: ['PayJoin', 'Quien cobra también pone una entrada: la tx parece un pago normal.', 'Rompe la suposición de que todas las entradas son de una persona.'],
  stonewall: ['Stonewall', 'Tx con forma de coinjoin pequeño: dos salidas iguales y dos cambios.', 'La puede hacer una sola cartera o dos; desde fuera no se distingue.'],
  rbf: ['RBF', 'Sustituir una tx sin confirmar por otra que paga más fee.', 'Replace-by-fee. Sirve para acelerar; la anterior sale del mempool.'],
  cpfp: ['CPFP', 'Una tx hija paga fee de sobra para que minen también a su madre.', 'Child-pays-for-parent. El minero las valora juntas.'],
  segwit: ['SegWit y Taproot', 'Formatos de dirección: bc1q… es SegWit; bc1p…, Taproot.', 'Mezclar formatos en una tx ayuda a distinguir el cambio del pago.'],
  opreturn: ['OP_RETURN', 'Salida que guarda datos y no se puede gastar.', 'Lo que se escribe ahí queda público en la cadena.'],
};
// Los que llevan «?» en la pantalla principal (el resto vive en el glosario)
export const SPOTS = ['altura', 'mempool', 'vb', 'proximo', 'halving', 'cola', 'bloque', 'satvb', 'corte', 'estimados', 'confirmados'];
export const words = s => s.trim().split(/\s+/).length;
export const weight = () => new TextEncoder().encode(Object.values(LEARN).flat().join('')).length;
