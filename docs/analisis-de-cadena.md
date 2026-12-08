# Análisis de cadena y privacidad en Bitcoin: lo que sirve para live-blocks

Estudio de base para el panel «Privacidad» de la vista de transacción. No se publica en el sitio
(`docs/` está en `.assetsignore`). Fecha de la revisión: **4 de diciembre de 2026**; formas de
colaboración (Stonewall, Stowaway), partes que cuadran solas, PQSB y datos dudosos: **8 de
diciembre de 2026** (secciones 3, 8 y 9).

Cómo leerlo. Cada afirmación lleva una etiqueta:

- **[establecido]**: lo dicen la especificación, el código fuente o varios trabajos con datos, y no
  hay discusión seria.
- **[discutido]**: hay datos, pero de una sola fuente, de otra época o con resultados que se
  contradicen; o es una práctica cuya utilidad se debate.
- **[no verificado]**: solo lo he visto citado de segunda mano, o no he podido leer la fuente
  primaria. No se usa para decidir nada en el código.

Y una confianza (alta, media, baja) sobre mi propia lectura. Las cifras de la muestra propia
(sección 9) son de 6.637 txs reales de los bloques 978.704 a 978.706, todas las de esos bloques
salvo las coinbase y dos sin prevouts, y se pueden repetir con `node tests/tools/calibrate.mjs <carpeta>`.

---

## 1. Qué revela una transacción por sí sola

Una tx publicada enseña, sin pedir nada más a nadie:

- **Entradas**: qué salidas anteriores gasta (txid:índice), y con ellas su importe, su dirección
  y su tipo de script. **[establecido · alta]**
- **Testigo / scriptSig**: firmas y claves públicas; en P2SH/P2WSH, el script completo (por
  ejemplo, un multifirma «2 de 3» con sus tres claves); en Taproot, si se gastó con la clave
  (un elemento) o enseñando un script (script + bloque de control). **[establecido · alta]**
  (BIP 141, BIP 341)
- **Salidas**: importes, direcciones y tipos; `OP_RETURN` con datos. **[establecido · alta]**
- **Campos de la tx**: versión (1, 2, 3), `nLockTime`, `nSequence` de cada entrada, orden de
  entradas y salidas, tamaño, comisión y tasa. **[establecido · alta]**
- **Con el contexto de la cadena** (ya fuera de una tx sola): si cada salida se gastó, cuándo y
  junto a qué; cuántas veces cobró una dirección; el tiempo entre recibir y gastar.
  **[establecido · alta]**
- **Fuera de la cadena**: quién la emitió (IP del primer nodo que la anuncia), qué servidor
  consultó el wallet, el momento de envío. **[establecido · alta]** (sección 5)

Lo que **no** revela: nombres, ni a quién pertenece una dirección, salvo que eso se sepa por otro
lado (un exchange con KYC, una factura, una publicación). Todo el análisis de cadena consiste en
encadenar indicios hasta tocar uno de esos puntos de identidad. **[establecido · alta]**

## 2. Heurísticas del análisis de cadena

### 2.1 Propiedad común de las entradas (CIOH)

- Gastar varias entradas exige firmar con todas sus claves; por eso se supone un solo dueño.
  Es la heurística base del agrupamiento de direcciones desde Nakamoto (2008, §10) y Meiklejohn
  et al. (2013). **[establecido · alta]**
- Falla, por diseño, en coinjoin y payjoin, y en txs colaborativas (multifirma de varias
  personas, canales de Lightning abiertos a dos). **[establecido · alta]**
  ([Bitcoin wiki: Privacy](https://en.bitcoin.it/wiki/Privacy), BIP 78)
- Su eficacia práctica se explica por la reutilización de direcciones, las uniones evitables de
  monedas, los «superclústeres» y el crecimiento incremental de los grupos (Harrigan y Fretter
  2016, [arXiv:1605.06369](https://arxiv.org/abs/1605.06369)). **[establecido · alta]**
- Sin filtrar coinjoins, el agrupamiento ingenuo colapsa: une millones de direcciones sin
  relación (Möser y Narayanan 2022, «cluster collapse»). **[establecido · alta]**

### 2.2 Reutilización de direcciones

- Lo cobrado en una misma dirección es del mismo dueño sin margen de duda; es lo más dañino y lo
  más fácil de evitar. Una salida que vuelve a una dirección de entrada delata el cambio.
  **[establecido · alta]** ([wiki](https://en.bitcoin.it/wiki/Privacy#Address_reuse))
- El «ataque del polvo» manda importes ínfimos a direcciones ya usadas para que, si se gastan
  junto con otras monedas, queden enlazadas; Bitcoin Core tiene `avoid_reuse` (0.19) y
  `-avoidpartialspends`. **[establecido · alta]** ([Optech: output linking](https://bitcoinops.org/en/topics/output-linking/))

### 2.3 Detección del cambio (la heurística que más se usa y más falla)

La referencia con datos es **Möser y Narayanan, «Resurrecting Address Clustering in Bitcoin»**
(FC 2022, [arXiv:2107.05749](https://arxiv.org/abs/2107.05749)). Construyen una verdad de
referencia de 35,26 millones de txs de dos salidas cuyo cambio queda revelado por el
agrupamiento multi-entrada (hasta el bloque 689.256, junio de 2021) y miden 26 heurísticas.
Tabla 4 (TPR = aciertos sobre los cambios reales; FPR = señala como cambio el pago):

| Heurística | TPR | FPR |
|---|---|---|
| Cambio óptimo (una salida menor que cualquier entrada; «UIH1») | 0,306 | 0,026 |
| Tipo de dirección (la del mismo tipo que las entradas) | 0,237 | 0,031 |
| Potencia de diez, n = 2 (el pago es múltiplo de 100 sats) | 0,467 | 0,012 |
| Potencia de diez, n = 3 | 0,420 | 0,006 |
| Potencia de diez, n = 4 | 0,375 | 0,005 |
| Potencia de diez, n = 5 | 0,302 | 0,006 |
| Potencia de diez, n = 6 | 0,211 | 0,005 |
| Potencia de diez, n = 7 | 0,107 | 0,001 |
| Huella: locktime | 0,307 | 0,003 |
| Huella: versión | 0,245 | 0,004 |
| Huella: RBF | 0,075 | 0,003 |
| Huella: orden de entradas/salidas | 0,262 | 0,053 |
| Huella: multifirma | 0,140 | 0,001 |
| Huella: SegWit | 0,191 | 0,021 |
| Número de salidas de la tx siguiente | 0,283 | 0,129 |

- Ninguna heurística sola pasa del 47 % de aciertos; la votación por umbral da AUC 0,94
  (37 % de aciertos con menos del 0,1 % de falsos positivos), y un bosque aleatorio, AUC 0,9986
  (82 % con 0,06 %). **[establecido · alta]** (Tabla 4 y §5 del artículo)
- Las heurísticas «universales» pierden fuerza con los años: los importes redondos son cada vez
  menos comunes (pagos en moneda local convertidos a sats). **[establecido · media]** (§4.3)
- La de **tipo de dirección** tiene una FPR del 3,1 %, la segunda peor de las «universales»:
  sola no debe pesar como las demás. **[establecido · alta]**
- **Las de huella** (locktime, versión, RBF) comparan la tx con **la siguiente** (la que gasta
  cada salida): con la tx sola no se pueden aplicar. **[establecido · alta]**
- **Payjoin** está pensado para envenenar justo estas heurísticas (BIP 78, «common-input»,
  «change-scriptpubkey», «change-round-amount»). **[establecido · alta]**
- «Cambio óptimo» (UIH1) y «entrada innecesaria» (UIH2) vienen de la discusión de payjoin (LaurentMT,
  2018); con dos salidas, «ni UIH1 ni UIH2» es imposible, así que no sirven para detectar un
  payjoin. **[discutido · media]** (lo dice la cabecera de `src/privacy.js`; coherente con BIP 78)

### 2.4 Cadenas de pelado («peel chains»)

- Una moneda grande que paga poco a poco: cada tx tiene una salida pequeña (pago) y una grande
  (cambio) que sigue la cadena. Kappos et al., «How to Peel a Million» (USENIX Security 2022):
  clasificador con 89 % de exactitud sobre 120 casos etiquetados. **[establecido · media]**
- Solo se ve mirando varias txs seguidas (no aplicable a una tx sola). **[establecido · alta]**

### 2.5 Consolidaciones y pagos por lotes

- Muchas entradas y una o dos salidas: consolidación (todas quedan enlazadas). Una o pocas
  entradas y muchas salidas: pago por lotes, típico de servicios, que revela a todos los
  receptores como cobradores del mismo pagador. **[establecido · alta]** ([wiki](https://en.bitcoin.it/wiki/Privacy#Batching))
- mempool.space las marca con un cociente simple (≥ 5 entradas por salida = consolidación;
  ≤ 0,2 = pago por lotes). **[establecido · alta]** (código `backend/src/api/common.ts`)

### 2.6 Huella del wallet (fingerprinting)

- Rasgos: versión, `nLockTime` (antifrancotirador de comisiones o 0), `nSequence` (RBF o no,
  igual o distinto entre entradas), orden de entradas y salidas (BIP 69, aleatorio, fijo),
  firmas de R baja (Bitcoin Core rectifica para firmas de 71 bytes desde 2018), tipos de
  script, posición del cambio, tasa redondeada. **[establecido · alta]**
  ([wiki](https://en.bitcoin.it/wiki/Privacy#Wallet_fingerprinting), BIP 69, BIP 326)
- Un trabajo de 2024 (Ishaana Misra) habla de unos 30 rasgos en 8 wallets y de identificar el
  programa a partir de una sola tx en cerca de la mitad de los casos. **[no verificado · baja]**
  (citado de segunda mano; no he leído la fuente primaria)
- BIP 69 (orden lexicográfico) se pensó contra la huella, pero como pocos wallets lo usan,
  hoy **es** una huella. **[establecido · media]** (wiki; en la muestra propia se ve muy poco,
  sección 9)
- BIP 326 propone, para gastos Taproot, poner el antifrancotirador en `nSequence` la mitad de
  las veces, para que los gastos de protocolos con bloqueo relativo (Lightning y otros) no se
  distingan de un pago normal. **[establecido · alta]** (texto del BIP)
- Los payjoins pueden delatarse si el receptor usa otro wallet con otra huella
  ([Optech, 3-abr-2026](https://bitcoinops.org/en/newsletters/)). **[discutido · media]**

### 2.7 Correlación de importes y tiempos

- Un importe que entra y sale casi igual (menos comisión) en poco tiempo, o el mismo importe
  en dos cadenas, enlaza. Fuera de una tx sola. **[establecido · alta]** (wiki)

### 2.8 Medidas cuantitativas: entropía de Boltzmann

- LaurentMT (OXT, 2015-2017) define el número de «interpretaciones» de una tx: formas de repartir
  entradas y salidas en grupos que cuadren (lo que entra ≥ lo que sale, con la comisión como
  holgura). Entropía E = log2(N); matriz de probabilidad de enlace entrada → salida; enlaces
  deterministas (probabilidad 1). **[establecido · alta]** (código `boltzmann/linker/txos_linker.py`)
- Primer resultado publicado: el 85,47 % de las txs hasta el bloque 388.602 tiene entropía 0
  (una sola interpretación). Ejemplos: 2×2 «perfecto» → N = 3; DarkWallet 2×4 → N = 3. **[establecido · media]**
- Valores de coinjoin perfecto (todas las entradas iguales, todas las salidas iguales): 2×2 = 3,
  3×3 = 16, 4×4 = 131, 5×5 = 1.496, 6×6 = 22.482, 7×7 = 426.833, 8×8 = 9.934.563. **[establecido · alta]**
  (constantes del código; reproducidas aquí con un cálculo independiente, ver `tests/boltzmann.test.mjs`)
- Es una cota superior de la ambigüedad «sobre el papel»: no mira huellas, ni tipos de script,
  ni lo que pasa antes o después. **[establecido · alta]**

## 3. Tipos de transacción y cómo se reconocen

| Tipo | Rasgos | Confianza |
|---|---|---|
| Pago simple | 1-2 entradas, 2 salidas (pago + cambio) | indicio; es el caso más común |
| Barrido / sin cambio | N entradas, 1 salida | alta: no hay cambio |
| Consolidación | muchas entradas (≥ 5 por salida), 1-2 salidas | alta en la forma |
| Pago por lotes | pocas entradas, muchas salidas (≥ 5 por entrada) | alta en la forma |
| Coinjoin Whirlpool | 5 entradas, 5 salidas iguales de 0,001/0,01/0,05/0,5 ₿ (Samourai, cerrado) o 0,25/0,025 ₿ (Ashigaru, 2025) | alta |
| Tx0 de Whirlpool | salidas de denominación + ε, una de comisión, un `OP_RETURN` | media |
| Coinjoin WabiSabi (Wasabi 2) | ≥ 15-50 entradas, la mayoría de salidas en denominaciones estándar (2ⁿ, 3ⁿ, 2·3ⁿ, 10ⁿ, 2·10ⁿ, 5·10ⁿ ≥ 5.000 sats), sin RBF, scripts distintos | media-alta |
| Coinjoin JoinMarket | n salidas iguales (3 ≤ n ≤ scripts de entrada), ≤ 2n salidas, scripts distintos | media; falsos positivos posibles |
| Stonewall / Stonewall x2 (Samourai, Ashigaru) | 4 salidas a direcciones nuevas, dos del mismo importe (pago y señuelo); las entradas, en dos grupos completos por dirección, pagan cada uno una salida igual, un cambio y **la mitad exacta de la comisión** (±1 sat) | media; Stonewall (una cartera) y Stonewall x2 (dos) no se distinguen por la forma; sin el reparto a medias, «parecido a un Stonewall» con confianza baja |
| Payjoin (BIP 78/77) | indistinguible por diseño de un pago con dos entradas | no detectable en general |
| Stowaway (payjoin de Samourai) | 2 × 2; la salida mayor que las dos entradas **no** es redonda y le saca a una entrada un importe **redondo** (lo que se pagó) | baja: «posible PayJoin», nunca más; uno con todos los importes redondos no se ve |
| Firma poscuántica experimental (PQSB, Espresso Systems, 2026) | SegWit: P2WSH con un witnessScript de ~2 kB, 9-10 `OP_CODESEPARATOR`, 36-40 `OP_CHECKSIGVERIFY`, varios `OP_SIZE`, muchos empujes de 20 bytes y `OP_PICK`/`OP_ROLL`, 51-52 elementos en el testigo; `nLockTime` ≥ 500.000.000 y `nSequence` con el bit 31, usados como número de un solo uso. Legacy: script desnudo no estándar de ~10 kB gastado con un scriptSig de ~1,7 kB y sin testigo | alta en la huella, al gastar; **que proteja no se afirma**: el propio proyecto dice que es experimental y no está auditado |
| Lightning: apertura | salida P2WSH (o P2TR en canales Taproot) de un 2-de-2; sin marca en la propia tx | baja hasta que se gasta |
| Lightning: cierre unilateral (commitment) | gasta un P2WSH 2-de-2; `nLockTime` con byte alto 0x20 y `nSequence` con byte alto 0x80 (BOLT 3); anclas de 330 sats o P2A de 240 | alta |
| Lightning: cierre cooperativo | gasta un P2WSH 2-de-2, versión 2, locktime 0 | media (otros 2-de-2 se ven igual) |
| HTLC | script con `OP_HASH160 … OP_EQUAL` y bloqueos temporales | media |
| Multifirma P2SH/P2WSH | el script del testigo enseña m-de-n y todas las claves | alta, al gastar |
| Multifirma MuSig2/FROST por Taproot | gasto con la clave: indistinguible de una firma sola | no detectable |
| Inscripción (Ordinals) | gasto Taproot por script con sobre `OP_FALSE OP_IF … OP_ENDIF` | alta |
| Runes | salida `OP_RETURN OP_13 …` | alta |
| Notificación BIP 47 (PayNym) | `OP_RETURN` de 80 bytes que empieza por 01 00 02/03 y pago al «notification address» | alta en la forma |
| Silent payments (BIP 352) | salidas P2TR normales | no detectable (por diseño) |
| TRUC / v3 (BIP 431) | versión 3; hijos pequeños; a menudo con P2A | alta en la forma |
| Scripts antiguos | P2PK, multifirma «desnuda», claves sin comprimir | alta |

Fuentes: Schnoering y Vazirgiannis 2023 ([arXiv:2311.12491](https://arxiv.org/abs/2311.12491))
para Whirlpool, Wasabi y JoinMarket; código de Wasabi `DenominationBuilder.cs`; Svenda et al.,
PoPETs 2026(2) 557-592 ([doi:10.56553/popets-2026-0061](https://doi.org/10.56553/popets-2026-0061));
BOLT 3; BIP 47, 352, 431; documentación de Ordinals y Runes; mempool.space
`backend/src/api/common.ts`; para Stonewall, Stonewall x2 y Stowaway, los esquemas de «Bitcoin
Graphics» con los ejemplos de KYCP.org y de testnet, y la guía de estudiobitcoin.com; para PQSB, el
[README de EspressoSystems/PQSB](https://github.com/EspressoSystems/PQSB) y tres txs reales
(fa160ab…, aa73b4… y ec6e77…, bloques 978.542, 978.456 y 978.560). am-i.exposed (MIT) se ha
mirado solo como guía de qué formas existen: no se ha copiado su código ni su puntuación.

Notas de rigor:

- Las reglas de Schnoering y Vazirgiannis están hechas para tener pocos falsos negativos
  («condiciones necesarias»); admiten falsos positivos y no publican precisión.
  **[establecido · alta]**
- Svenda et al. bajan el mínimo de entradas de WW2 de 50 a 15 tras el cierre de zkSNACKs, y
  filtran falsos positivos con contexto que una tx sola no tiene (enlaces a otros coinjoins,
  > 30 % de direcciones reutilizadas, RBF, falta de salidas Taproot). **[establecido · alta]**
- El detector «rápido» de mempool.space se describe a sí mismo como «fast but bad» (≥ 5 × 5, la
  mitad de importes repetidos, sin reutilización ni `OP_RETURN`). **[establecido · alta]**

## 4. Defensas, de más a menos eficaces

1. **No reutilizar direcciones** (una nueva por cobro; el cambio, a dirección nueva).
   **[establecido · alta]**
2. **Control de monedas** (coin control): no juntar monedas de orígenes distintos; congelar el
   polvo. Bitcoin Core: `avoid_reuse`, `-avoidpartialspends`. **[establecido · alta]**
3. **Evitar el cambio** cuando se pueda (selección exacta, «Branch and Bound» de Core).
   **[establecido · media]**
4. **Mismo tipo de dirección** que el receptor (pagar a bc1q desde bc1q, a bc1p desde bc1p).
   **[establecido · media]** (BIP 78 lo menciona como remedio)
5. **Taproot con gasto por clave**: multifirmas MuSig2/FROST y canales Taproot no se distinguen
   de un pago corriente. **[establecido · alta]** (BIP 340/341/327)
6. **Payjoin** (BIP 78, BIP 77 sin servidor propio del receptor desde 2025): rompe la CIOH y las
   heurísticas de cambio para todo el mundo, no solo para quien lo usa. **[establecido · alta]**
7. **Coinjoin**: aumenta las interpretaciones posibles; su valor depende de cuántos participan
   (estimado en 70+ por coinjoin de WW2 con el coordinador dominante en 2025) y de no juntar
   después lo mezclado. Visible como tal. **[establecido · alta]** (PoPETs 2026)
8. **Silent payments** (BIP 352) y **códigos de pago** (BIP 47): dirección estática sin
   reutilización en cadena; BIP 47 deja una tx de notificación visible; BIP 352 no, a cambio de
   escanear. **[establecido · alta]**
9. **Lightning** para pagos pequeños: lo que pasa por los canales no queda en la cadena; las
   aperturas y cierres sí. **[establecido · media]**

Prácticas criticadas u obsoletas:

- **BIP 37** (filtros bloom de SPV): no da privacidad. **[establecido · alta]**
- **Mezcladores custodios**: hay que fiarse de ellos; varios cerrados por la justicia.
  **[establecido · alta]**
- **BIP 69**: hoy delata más de lo que tapa. **[discutido · media]**
- **Dandelion / Dandelion++**: propuesto (BIP 156) pero no incorporado a Bitcoin Core.
  **[establecido · media]**
- **Coinjoins de coordinador único**: Samourai cerrado (abril 2024), zkSNACKs dejó de coordinar
  (junio 2024); siguen coordinadores independientes y Ashigaru (ver `herramientas-privacidad.md`).
  **[establecido · alta]**

## 5. Capa de red

- El primer nodo que anuncia una tx suele ser el que la creó; con pocas máquinas se enlazan
  txs con IPs, incluso tras NAT, y se puede forzar a que un cliente deje de usar Tor
  (Biryukov, Khovratovich y Pustogarov 2014, [arXiv:1405.7418](https://arxiv.org/abs/1405.7418)).
  **[establecido · alta]**
- Remedios: emitir por Tor/I2P, nodo propio, «broadcast» por un nodo distinto; Dandelion++
  como propuesta ([arXiv:1805.11060](https://arxiv.org/abs/1805.11060)). **[establecido · alta]**
- **BIP 324** (transporte cifrado v2), activado por defecto desde Bitcoin Core 27.0: impide la
  escucha pasiva, no autentica al otro nodo. **[establecido · media]**
- **Servidores Electrum** y **exploradores** (incluido el servidor al que se conecte esta app)
  ven qué direcciones y txs se consultan y desde qué IP. **[establecido · alta]**
- **BIP 157/158** (filtros compactos): el cliente descarga filtros y bloques, sin decir qué busca.
  **[establecido · alta]**
- Tiempo: emitir justo tras recibir, o siempre a la misma hora, enlaza. **[establecido · media]**

## 6. Lightning y la cadena

- Romiti et al. ([arXiv:2007.00764](https://arxiv.org/abs/2007.00764)): agrupan el 19,39 % de las
  entidades que abren canales y el 13,40 % de las que los cierran; enlazan el 45,97 % de los nodos
  con el 29,61 % de las direcciones. **[establecido · media]** (datos de 2020)
- Kappos et al. ([arXiv:2003.12470](https://arxiv.org/abs/2003.12470)): el 98,24 % de los cierres
  tienen como mucho dos salidas; se pueden seguir canales privados con cadenas de pelado.
  **[establecido · media]**
- Los cierres unilaterales llevan una marca inconfundible (BOLT 3, sección 3). Los canales Taproot
  con cierre cooperativo por clave no la llevan. **[establecido · alta]**

## 7. Datos en la cadena (inscripciones, Runes, OP_RETURN)

- Inscripciones: contenido público en el testigo, en un sobre `OP_FALSE OP_IF "ord" … OP_ENDIF`,
  con tx de compromiso y de revelado. Runes: `OP_RETURN OP_13`. Ambos son protocolos de tokens:
  su «privacidad» es la de cualquier tx, más la del contenido, que es público por definición.
  **[establecido · alta]**
- Otros `OP_RETURN` (sellos de tiempo, puentes, Omni `6f6d6e69`) acotan qué programa o servicio
  creó la tx. **[establecido · media]**

## 8. Qué cambia esto en live-blocks

Revisión de lo que había en `src/privacy.js` antes de este cambio:

1. **Las pistas del cambio pesaban igual** (dos cualesquiera = «probable») aunque sus tasas de
   falsos positivos medidas van del 0,6-1,2 % (importe redondo) al 3,1 % (mismo tipo). Ahora el
   importe redondo vale 2 y «menor que cualquier entrada» y «mismo tipo» valen 1 cada una:
   «probable» pide 2 de ventaja sobre la otra salida (el redondo solo basta), «posible» 1, y el
   tipo solo nunca pasa de nada. **Corregido.**
2. **Error en inglés**: la comprobación `onlyType` comparaba el texto traducido con la frase en
   español, así que en inglés esa pista sola llegaba a «posible cambio». **Corregido** con códigos
   internos.
3. **Coinjoin solo con ≥ 5 salidas iguales**: dejaba fuera JoinMarket (3-4) y no reconocía los
   coinjoins de WabiSabi con denominaciones variadas. Se añaden reglas de Schnoering y Vazirgiannis
   ajustadas, con la confianza dicha («parece»), y se comprueban con la muestra.
4. **Nada decía qué tipo de tx es**; ahora `src/txtype.js` lo dice, con confianza y evidencia, y
   cada hallazgo tiene un «Ver evidencia» con su tasa de falsos positivos conocida.
5. **La nota era opaca**: ahora se desglosa (qué resta cada hallazgo) y se compara con la
   muestra real (percentil), con fecha y tamaño de la muestra.
6. **Todo llegaba tarde**: el análisis solo se veía con la tx ya en la cadena o en el mempool. Ahora
   «Revisar mi tx antes de enviarla» (`src/review.js`, `src/psbt.js`) aplica lo mismo a una PSBT
   (BIP 174 o BIP 370) o a una tx en hex antes de difundirla, que es cuando todavía se puede
   cambiar algo («qué cambiaría si…» pasa a ser accionable). Sin red al leerla; las txs anteriores
   que faltan (una tx en hex no trae importes de entrada) solo se piden si se confirma, al servidor
   principal, y se comprueban contra su txid. Con entradas sin datos no se da nota: en la muestra
   de la sección 9, quitar los datos de las entradas sube la nota a 3.645 de 6.639 txs (+23 puntos
   de media), las «Débil» pasan de 3.292 a 255 y la reutilización detectada, de 3.147 a 0.
   [establecido, medido aquí]
7. **El panel no decía qué forma tenía una tx hecha para confundir, ni por qué salía «Débil»**
   (diciembre de 2026). Ahora:
   - **Stonewall / Stonewall x2** (`stonewallOf`, `src/txtype.js`): la forma de la sección 3 con el
     reparto a medias de la comisión. Ahí juntar entradas es lo esperable (pueden ser de dos
     carteras), así que «entradas juntas» lo dice y resta 5 puntos menos; «A favor» explica que no
     se sabe cuál de las dos salidas iguales es el pago. Por la forma, una cartera o dos no se
     distinguen, y se dice.
   - **PayJoin tipo Stowaway** (`payjoinOf`): la regla estrecha de la sección 3, «posible» y nada
     más; «entradas juntas» también resta 5 menos y dice que podrían ser de dos personas.
   - **Una parte que cuadra sola** (`matchOf`): una entrada que sale igual en una salida, o varias
     entradas que suman justo unas salidas (búsqueda acotada a 16 por lado, importes ≥ 5.000 sats,
     y solo si esa parte es la única de su tamaño: con 4 entradas de 1.000.000, tres cualesquiera
     suman dos salidas de 1.500.000 y eso no dice nada).
     Quien analiza la separa como un traspaso y lo que queda tiene menos lecturas: −10. Si pasa
     dentro de un Stonewall, la rebaja de «entradas juntas» se pierde (la parte que cuadra sola
     delata cómo se repartió).
   - **PQSB** (`pqsb`, `src/script.js`): «Posible firma poscuántica experimental», confianza alta
     por la huella; como hallazgo, «Script poscuántico a la vista» (−5, baja): casi nadie lo usa y la
     tx se reconoce. En ningún sitio se dice que proteja.
   - **Datos dudosos** (`doubtOf`, `src/privacy.js`): los datos de las entradas los pone el
     servidor. Si sus importes no cuadran con la comisión que da ese mismo servidor, o si dos
     entradas «de la misma dirección» firman con claves distintas (imposible en P2WPKH y P2PKH), no
     se afirma ninguna reutilización y el panel lo dice. Con la tx sin confirmar y sin dos firmas de
     la misma clave que lo prueben, «varias entradas gastan de la misma dirección» baja a media (−30
     en vez de −55) y lo dice («según el servidor…»). Una PSBT revisada antes de enviarla no pasa por
     aquí: sus entradas no las da un servidor.
   - **Por qué esa nota**: debajo de la etiqueta, lo que más resta y cuánto («Por qué «Débil»:
     reutilización de direcciones (−55) y entradas juntas (−20).»), lo que juega a favor y, si no es
     «Buena», lo primero de «qué cambiaría si…» con la nota que saldría.

**La escala** (sin cambios, revisada): se empieza en 100, cada hallazgo resta lo suyo, se redondea a
múltiplos de 5 y se deja entre 5 y 95 (una tx sola no demuestra nada).

| Nota | Etiqueta | Qué suele haber |
|---|---|---|
| 80-95 | Buena | nada o solo rasgos menores (OP_RETURN, multifirma, Taproot por script, PQSB, polvo: −5 cada uno) |
| 50-75 | Media | entradas juntas (−10 con 2-3; −25 con 4-9), un cambio probable (−25), una parte que cuadra sola (−10), salidas de tipos distintos (−10), HTLC o cierre de canal (−10) |
| 5-45 | Débil | reutilización de direcciones (−55; −30 si es dudosa), salidas gastadas juntas (−25) sumadas a otra cosa, 10 o más entradas juntas (−55) |
| — | Sin indicios | ningún hallazgo (95) |
| 90 / 55 | Coinjoin probable | nota fija: 90, o 55 con reutilización |

La reutilización sola deja una tx en 45, «Débil»: es lo único que enlaza sin margen de error (la
misma dirección es la misma clave). Con forma de Stonewall exacta, 9 entradas y una dirección
repetida, se queda en 25: la forma no tapa la reutilización, y el panel dice que eso es lo que pesa
y qué cambiaría (direcciones distintas: 80). Los umbrales siguen en 80 y 50: con ellos, en la
muestra, «Débil» sale casi en la misma proporción que «reutiliza alguna dirección» (50,0 % frente a
49,0 %) y «Media» queda para lo discutible. Las etiquetas son Buena / Media / Débil (no «Fuerte»).

Lo que se descarta, con motivo:

- **Huella de locktime/versión/RBF entre txs** (Möser): necesita la tx siguiente; con `/outspends`
  se sabe cuál es, pero habría que pedirla, y la regla es «sin red nueva sin avisar».
- **Firmas de R baja**: normFullTx no guarda el testigo, y en la muestra separa poco (sección 9).
- **Huella de wallet concreto por nombre**: no se nombra ningún programa como autor; solo rasgos.
- **Cadenas de pelado, tiempo, correlación entre cadenas**: no caben en una tx sola.
- **PayJoin «suelto»** (2 × 2 con una salida mayor que las dos entradas): sale en 107 de las 212
  txs 2 × 2 limpias de la muestra, casi todas pagos normales que necesitan sus dos monedas. Solo se
  queda la regla estrecha (sección 3).
- **Distinguir Stonewall de Stonewall x2**: la forma es la misma; nada en una tx lo separa.
- **Seguir una salida de un Stonewall en el siguiente** (p. ej., la salida igual de uno que entra
  en otro): necesita la tx siguiente o la anterior, fuera del alcance de una tx sola.

## 9. Calibración con datos reales

**Muestra.** Todas las txs de los bloques 978.704 a 978.706 (4 de diciembre de 2026): 6.642, de las
que se analizan 6.637 (fuera, 3 coinbase y 2 que el servidor no devolvió con sus prevouts).
Descargadas del servidor por defecto con `/api/block/:hash/txs/:inicio` (devuelve 10 por página,
no 25) y, para 193 txs grandes cuyas entradas venían sin `prevout`, una a una con `/api/tx/:txid`.
`tests/tools/calibrate.mjs <carpeta>` repite los recuentos; con `--sample` escribe
`src/privacy-sample.js`, la referencia del percentil. No hay «verdad» con la que comparar (nadie
publica de quién es cada salida): la muestra sirve para ver cuánto sale cada cosa, encontrar
falsos positivos a mano y situar una nota; las tasas de error del cambio vienen de Möser y
Narayanan (sección 2.3). Tres bloques seguidos de un día: una foto, no una media.

**Antes y después** (mismas 6.637 txs, código anterior frente al nuevo):

| | antes | ahora |
|---|---|---|
| Débil | 50,0 % | 50,0 % |
| Media | 5,6 % | 7,1 % |
| Buena | 16,6 % | 16,9 % |
| Sin indicios | 27,7 % | 26,0 % |
| Coinjoin probable | 0 | 2 (los dos WabiSabi del bloque, antes «Débil» por «entradas juntas») |
| Cambio «probable» / «posible» | 200 / 204 | 301 / 109 (la misma salida en 403 de 404) |
| Cambio en inglés | **794** (390 más que en español: el error de `onlyType`) | 410, igual que en español |

Cambia la nota de 293 txs (290 bajan, 3 suben). De las que cambian de etiqueta: 90 pasan de
«Buena» a «Media» porque un cambio que era «posible» ahora es «probable» (importe redondo), y 118
de «Sin indicios» a «Buena», 113 de ellas por los hallazgos nuevos: multifirma a la vista (2,8 %
de la muestra) y HTLC (1,3 %).

**Ahora, por hallazgo:** reutilización 49,0 % · OP_RETURN 16,8 % · entradas juntas 16,0 % ·
salidas de tipos distintos 5,9 % · cambio 6,2 % (4,5 % probable) · script Taproot 3,2 % ·
multifirma 2,8 % · polvo 1,9 % · HTLC 1,3 % · huella del wallet 0,6 % · una entrada que sale
igual 0,2 % (15).

**Por tipo (txtype.js):** pago con cambio 40,7 % · sin cambio 23,9 % · Runes 13,0 % ·
consolidación 6,3 % · pago a varios 4,2 % · inscripción 2,8 % · multifirma 2,7 % · lotes 2,0 % ·
a la misma dirección 1,6 % · sin forma típica 1,3 % · HTLC 1,3 % · posible cierre cooperativo 5 ·
coinjoin WabiSabi 2 · Stonewall 2. Ningún Whirlpool, cierre forzado, PayJoin ni PQSB en la muestra
(se prueban con casos sintéticos y con txs reales de fuera de la muestra en
`tests/txtype.test.mjs` y `tests/privacy-formas.test.mjs`).

**Nota:** reparto de 5 a 95 = 115 · 9 · 24 · 114 · 6 · 35 · 105 · 965 · 1.946 · 12 · 4 · 10 · 105 ·
14 · 327 · 117 · 63 · 619 · 2.047. La mitad de las txs reutiliza alguna dirección, así que «más
privada que el 50 %» no es un listón alto: el panel lo dice.

**Formas de colaboración, partes que cuadran solas y PQSB** (diciembre de 2026; mismas 6.637 txs,
`tests/tools/calibrate.mjs <carpeta> --json` → `tests/fixtures/calibracion-formas.json`, que los
tests comparan con el código). Sin «verdad» con la que comparar: los falsos positivos se miden como
cuántas txs corrientes caen en cada regla, y los falsos negativos, con los ejemplos publicados.

| Regla | En la muestra | Falsos negativos conocidos |
|---|---|---|
| Stonewall (reparto a medias, ±1 sat) | 2 de 6.637 (las únicas 2 con 4 salidas y un par igual ≥ 5.000 sats: 8580de…, 3 entradas, y fd03a3…, 2 entradas, comisión 108 + 108); ninguna «parecida» | exige 4 salidas exactas, entradas con datos, ≤ 16 direcciones de entrada y un par ≥ 5.000 sats. Detecta los esquemas de KYCP.org, testnet y Stonewall x2, y los dos casos revisados a mano (6ba7c7… y 2fbb9b…) |
| PayJoin tipo Stowaway (regla estrecha) | 0 de 212 2 × 2 limpias (la regla suelta: 107; con la salida grande redonda permitida: 4, pagos redondos con una entrada redonda) | un Stowaway con todos los importes redondos (el de testnet: 0,01 + 0,008 → 0,00299504 + 0,015) no se ve. El de KYCP.org sí |
| Una parte que cuadra sola | 15 (14: una moneda pasa entera y otra paga la comisión; 1: una entrada de 1 ₿ vale justo dos salidas de 0,5 ₿, 03af89…) | partes con importes < 5.000 sats; más de 16 entradas o salidas de ≥ 5.000 sats (la búsqueda de sumas no se hace); sumas que cuadran de varias formas (se callan a propósito). Con importes redondos sale a veces sin querer: en el esquema de Stonewall x2, la entrada de 1.500.000 sale igual en las salidas de 1.500.000 |
| PQSB | 0 entradas, de 26.118, con un solo `OP_CODESEPARATOR` | otras variantes del esquema con otra huella; las salidas PQSB no se ven hasta gastarse (la tx que las crea, 0f48e4…, es un lote normal) |
| Datos dudosos | 0 txs con importes que no cuadran y 0 con claves contradictorias. De 1.053 txs con una dirección de entrada repetida, 615 traen la misma clave en dos firmas de cada dirección repetida; las otras 438 (Taproot, P2WSH, multifirmas…) bajarían a «media» solo si estuvieran sin confirmar | lo que el servidor diga mal de forma coherente (importes y claves que cuadran entre sí) |

La nota cambia en 17 de las 6.637 txs: las 2 Stonewall suben 5 (entradas juntas, −5 en vez de
−10) y las 15 con una parte que cuadra sola bajan 10. Ninguna cambia de etiqueta. Ninguna tx tarda
más de 50 ms en analizarse (clasificación incluida).

`script.asm()` nombraba solo una parte de los opcodes: sin el asm del servidor, un script PQSB
salía con `OP_UNKNOWN_79` (`OP_PICK`) y no se reconocía. Ahora los nombra todos como Esplora;
comprobado contra el asm de mempool.space en los 70.107 scripts de la muestra y de los casos
(salidas, scriptSig y witnessScript): ninguno distinto.

**Un caso revisado a mano: «Débil» con «Varias entradas gastan de la misma dirección»** (caso
anonimizado d4e5f6…). No era un fallo de datos. La tx gasta de verdad dos monedas de la misma dirección
(entradas 5 y 7: 35.506 y 86.061 sats), está confirmada y las dos firmas llevan la misma clave. Es
un Stonewall exacto (comisión a medias, 376 + 376), y aun así la reutilización pesa más que la
forma: 25, «Débil». Lo que sí faltaba era decirlo: ahora sale «Por qué «Débil»: reutilización de
direcciones (−55) y entradas juntas (−20).», «A favor: forma de Stonewall…» y «Qué cambiaría: si cada
entrada viniera de una dirección distinta (25 → 80)». La tx siguiente, a1b2c3…, es
otro Stonewall exacto que gasta una salida igual de d4e5f6… y la vuelve a sacar igual (250.000
sats): sale «Media», 65, por esa parte que cuadra sola.

**Boltzmann sobre la muestra:** se calcula en 6.559 txs (78 pasan del límite de 12 entradas o
salidas); N = 1 en el 96,75 %; mediana < 0,01 ms, p99 0,05 ms, máximo 22 ms. Como casi todas dan
lo mismo, no entra en la nota: se enseña aparte, bajo demanda. Comprobado contra los tres
ejemplos publicados por LaurentMT (N = 1, 2 y 3, con sus enlaces deterministas), los valores de
coinjoin perfecto hasta 8 × 8 y una enumeración a lo bruto de 300 txs al azar
(`tests/boltzmann.test.mjs`). El ejemplo 2 («tx ambigua», N = 2) tiene aun así dos enlaces
seguros: la ambigüedad no quita que cada salida tenga un pagador cierto.

**Sorpresas y falsos positivos encontrados a mano:**

- Salidas **P2A** (ancla de 240 sats) en cadenas de txs de Runes, no en Lightning: un ancla no
  basta para decir «canal». Y multifirmas **2 de 2 con versión 1**: no son cierres de canal
  (Lightning usa versión 2). Las dos cosas se tienen en cuenta.
- Lotes de pagos de un exchange con muchas salidas iguales parecían coinjoins con la regla de
  WabiSabi sin más: se exige además salidas Taproot, sin RBF y entradas de muchas direcciones.
- `nSequence` = 0x80000001 aparece en el 4,6 % de las txs (305, con 6.772 entradas: suelen ser
  txs grandes de un mismo emisor): no se añade como huella porque no se ha podido atribuir ni
  medir su tasa de error.
- Firmas de R baja: el 57,9 % de las txs solo P2WPKH las tiene todas bajas (el 58,7 % de las
  firmas; al azar sería el 50 % por firma). Separa poco en txs de una o dos firmas y necesitaría
  guardar el testigo. Descartado.

## 10. Fuentes

- S. Nakamoto, «Bitcoin: A Peer-to-Peer Electronic Cash System», 2008, §10.
- S. Meiklejohn et al., «A Fistful of Bitcoins», IMC 2013.
- F. Reid y M. Harrigan, «An Analysis of Anonymity in the Bitcoin System», 2011, [arXiv:1107.4524](https://arxiv.org/abs/1107.4524).
- M. Harrigan y C. Fretter, «The Unreasonable Effectiveness of Address Clustering», 2016, [arXiv:1605.06369](https://arxiv.org/abs/1605.06369).
- A. Biryukov, D. Khovratovich, I. Pustogarov, «Deanonymisation of clients in Bitcoin P2P network», CCS 2014, [arXiv:1405.7418](https://arxiv.org/abs/1405.7418).
- G. Fanti et al., «Dandelion++», 2018, [arXiv:1805.11060](https://arxiv.org/abs/1805.11060).
- M. Möser y A. Narayanan, «Resurrecting Address Clustering in Bitcoin», FC 2022, [arXiv:2107.05749](https://arxiv.org/abs/2107.05749).
- G. Kappos et al., «How to Peel a Million», USENIX Security 2022.
- G. Kappos et al., «An Empirical Analysis of Privacy in the Lightning Network», FC 2021, [arXiv:2003.12470](https://arxiv.org/abs/2003.12470).
- M. Romiti et al., «Cross-Layer Deanonymization Methods in the Lightning Protocol», FC 2021, [arXiv:2007.00764](https://arxiv.org/abs/2007.00764).
- H. Schnoering y M. Vazirgiannis, «Heuristics for Detecting CoinJoin Transactions on the Bitcoin Blockchain», 2023, [arXiv:2311.12491](https://arxiv.org/abs/2311.12491).
- P. Svenda, J. Gavenda, V. Mavroudis, C. Hicks, «CoinJoin ecosystem insights for Wasabi 1.x, Wasabi 2.x and Whirlpool», PoPETs 2026(2), [doi:10.56553/popets-2026-0061](https://doi.org/10.56553/popets-2026-0061).
- LaurentMT, «Bitcoin Transactions & Privacy» (partes 1-3) y [boltzmann](https://code.samourai.io/oxt/boltzmann) (copia en GitHub: `Samourai-Wallet/boltzmann`).
- BIPs [47](https://github.com/bitcoin/bips/blob/master/bip-0047.mediawiki), [69](https://github.com/bitcoin/bips/blob/master/bip-0069.mediawiki), [78](https://github.com/bitcoin/bips/blob/master/bip-0078.mediawiki), [125](https://github.com/bitcoin/bips/blob/master/bip-0125.mediawiki), [157/158](https://github.com/bitcoin/bips/blob/master/bip-0158.mediawiki), [174](https://github.com/bitcoin/bips/blob/master/bip-0174.mediawiki), [326](https://github.com/bitcoin/bips/blob/master/bip-0326.mediawiki), [341](https://github.com/bitcoin/bips/blob/master/bip-0341.mediawiki), [352](https://github.com/bitcoin/bips/blob/master/bip-0352.mediawiki), [370](https://github.com/bitcoin/bips/blob/master/bip-0370.mediawiki), [431](https://github.com/bitcoin/bips/blob/master/bip-0431.mediawiki).
- [BOLT 3](https://github.com/lightning/bolts/blob/master/03-transactions.md).
- [Bitcoin wiki: Privacy](https://en.bitcoin.it/wiki/Privacy).
- Bitcoin Optech, temas [payjoin](https://bitcoinops.org/en/topics/payjoin/), [silent payments](https://bitcoinops.org/en/topics/silent-payments/), [fee sniping](https://bitcoinops.org/en/topics/fee-sniping/), [output linking](https://bitcoinops.org/en/topics/output-linking/), [coinjoin](https://bitcoinops.org/en/topics/coinjoin/).
- mempool.space, [`backend/src/api/common.ts`](https://github.com/mempool/mempool/blob/master/backend/src/api/common.ts) (clasificación de txs).
- Wasabi Wallet, [`DenominationBuilder.cs`](https://github.com/WalletWasabi/WalletWasabi/blob/master/WalletWasabi/WabiSabi/Client/CoinJoin/Client/Decomposer/DenominationBuilder.cs).
