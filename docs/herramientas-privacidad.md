# Herramientas de privacidad: estado a diciembre de 2026

Base de `src/privacy-tools.js` (lo que el panel «Privacidad» sugiere según lo que encuentra). No se
publica en el sitio. Revisado el **4 de diciembre de 2026**. Criterios:

- Solo herramientas con código abierto o protocolo público, en uso en la fecha de revisión.
- Neutral: sin enlaces (el sitio va como texto), sin orden de preferencia, sin patrocinio.
- No es asesoramiento legal ni financiero. En algunos países el coinjoin tiene implicaciones
  legales o hace que un servicio rechace los fondos: el panel lo dice.
- Etiquetas como en `analisis-de-cadena.md`: **[establecido]**, **[discutido]**, **[no verificado]**.

| Herramienta | Para qué | Estado (dic. 2026) | Fuente |
|---|---|---|---|
| Bitcoin Core | nodo propio, control de monedas, `avoid_reuse`, Tor | Activo. `avoid_reuse` desde 0.19; `-avoidpartialspends`; transporte cifrado BIP 324 por defecto desde 27.0. Silent payments: fusionado en desarrollo (PR #35301, oct. 2026), sin versión publicada comprobada. **[establecido]** salvo silent payments **[discutido]** | Optech (temas output linking, silent payments); notas de versión |
| Sparrow Wallet | control de monedas, nodo propio, payjoin (envío BIP 78), silent payments | Activo. Quitó Whirlpool en 1.9.0 (2024); silent payments: envío desde 2.3.0, recepción desde 2.5.0 (jun. 2026); payjoin desactivado con salidas silent payments (2.5.4). **[establecido]** | Optech; notas de versión de Sparrow |
| Electrum | control de monedas, servidor propio, proxy Tor | Activo. **[establecido]** | documentación de Electrum |
| BTCPay Server | cobrar con dirección nueva por factura; recibir payjoin | Payjoin desde 2020. **[establecido]** | Optech (tema payjoin) |
| Bull Bitcoin, Cake Wallet | payjoin asíncrono BIP 77 | Bull Bitcoin BIP 77 (ene. 2025) y payjoin por defecto en pedidos (nov. 2026); Cake Wallet payjoin v2 (may. 2025). **[establecido]** | Optech (tema payjoin) |
| Payjoin Dev Kit | biblioteca para wallets (BIP 78 y 77) | `payjoin` 1.0.0, primera estable (ago. 2026). No se sugiere a usuarios: es para desarrolladores. **[establecido]** | docs.rs, notas de versión |
| Wasabi Wallet | coinjoin WabiSabi | zkSNACKs cerró su coordinador el 1-jun-2024; desde 2.0.8 se elige coordinador; el independiente kruw.io mueve ≈99 % de las entradas mezcladas (2025). Versión más reciente: no he podido confirmarla en fuente primaria. **[establecido]** coordinadores, **[no verificado]** versión | Svenda et al., PoPETs 2026; blog de Wasabi (2.0.8) |
| JoinMarket NG · Jam | coinjoin sin coordinador | El repositorio original (joinmarket-clientserver) se archivó el 27-abr-2026; joinmarket-ng (nov. 2025) es compatible con la red; Jam 2.0 beta lo usa. Proyecto joven. **[discutido]** (fuentes secundarias y notas de Jam) | joinmarket-ng.github.io; notas de versión de Jam |
| Ashigaru | coinjoin 5 × 5 (Whirlpool) | Bifurcación de Samourai Wallet (cuyos fundadores fueron condenados en nov. 2025); Whirlpool reabierto el 23-jun-2025 con Ashigaru Terminal: pozos de 0,25 y 0,025 ₿, solo Tor, coordinador central. Distribución solo por Tor (por eso no se da dominio). **[discutido]** | anuncios del proyecto; reseñas secundarias |
| Silent payments (BIP 352) | dirección fija sin reutilización en cadena | Wallets: BitBox02 (envío, 2024), Sparrow (2026), Nunchuk (feb. 2026), complementos de Electrum. Aún minoritario. **[establecido]** | Optech (tema silent payments) |
| Fulcrum, electrs | servidor Electrum propio | Activos. **[establecido]** | repositorios |
| Tor Browser | consultar exploradores sin enseñar la IP | Activo. **[establecido]** | torproject.org |

Lo que el panel reconoce en una tx hecha con algunas de ellas (detalle y cifras en
`analisis-de-cadena.md`, secciones 3, 8 y 9). Reconocer no es recomendar: `src/privacy-tools.js` no
cambia con esto.

- **Stonewall y Stonewall x2** (Samourai; que Ashigaru los mantenga: **[no verificado]**): por la
  forma (4 salidas, dos iguales, comisión a medias exacta). No se distingue una cartera de dos. Lo
  único que se dice a favor es que no se sabe cuál de las dos salidas iguales es el pago; si la tx
  reutiliza direcciones o una moneda sale igual, eso sigue pesando. **[establecido]** la forma,
  medido aquí el resto.
- **Stowaway y payjoins BIP 78/77** (Samourai/Ashigaru; Sparrow, BTCPay Server, Bull Bitcoin, Cake
  Wallet, Payjoin Dev Kit): la mayoría no se ve, y es lo que buscan. Solo un Stowaway que paga un
  importe redondo con una salida que no lo es deja una pista: «posible PayJoin», nunca «seguro».
- **PQSB** (Espresso Systems, 2026): firmas de un solo uso basadas en hashes, escritas con el Script
  de hoy. No es una herramienta de privacidad y no se sugiere; el panel la reconoce para decir que
  la tx destaca. El propio proyecto dice que es experimental y que no está auditado: el panel no
  dice que proteja de nada. **[establecido]** la huella (tres txs reales), **[no verificado]** su
  seguridad.

Descartadas o retiradas, y por qué:

- **Samourai Wallet / Whirlpool original**: cerrado por el FBI en abril de 2024.
- **Coordinador de zkSNACKs (Wasabi)**: cerrado en junio de 2024.
- **Mezcladores custodios**: hay que entregarles las monedas; varios cerrados y procesados.
- **BIP 37 (filtros bloom)**: no da privacidad frente al servidor.
- **Dandelion**: nunca se incorporó a Bitcoin Core.

La fecha de revisión está en `VERIFIED` (`src/privacy-tools.js`) y se enseña en el panel; un test
comprueba que existe y que no es futura. Si pasan más de 12 meses, el panel avisa de que la lista
puede estar desfasada.
