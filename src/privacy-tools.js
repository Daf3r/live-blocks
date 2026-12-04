import { N, tr } from './i18n.js';
// Herramientas que ayudan con lo que el panel «Privacidad» ha encontrado. Solo datos: nombre, sitio
// escrito como texto (nunca un enlace: aquí no se manda a nadie a ningún sitio), qué hace y para qué
// hallazgos sirve. Sin patrocinio ni orden de preferencia; se comprobó su estado en la fecha de
// VERIFIED (detalle y fuentes en docs/herramientas-privacidad.md). Si pasa mucho tiempo, el panel lo
// dice: el estado de estas herramientas cambia (cierres, juicios, proyectos abandonados).

export const VERIFIED = '2026-12';

// for: ids de hallazgo de privacy.js (y 'cj', el consejo de coinjoin/payjoin; 'node', consultar con nodo propio)
export const TOOLS = [
  { id: 'core', name: 'Bitcoin Core', site: 'bitcoincore.org', for: ['node', 'reuse', 'join', 'dust', 'cospend'],
    what: N`Nodo propio con wallet: control de monedas, evita gastar direcciones ya usadas y puede emitir por Tor.` },
  { id: 'sparrow', name: 'Sparrow Wallet', site: 'sparrowwallet.com', for: ['join', 'cospend', 'dust', 'change', 'mixed', 'reuse', 'node'],
    what: N`Wallet de escritorio con control de monedas, conexión a tu propio nodo, payjoin y silent payments.` },
  { id: 'electrum', name: 'Electrum', site: 'electrum.org', for: ['join', 'cospend', 'dust', 'node'],
    what: N`Wallet ligero con control de monedas; se conecta al servidor que elijas, también al tuyo.` },
  { id: 'btcpay', name: 'BTCPay Server', site: 'btcpayserver.org', for: ['reuse', 'change', 'mixed'],
    what: N`Para cobrar: una dirección nueva en cada factura y cobros con payjoin.` },
  { id: 'payjoin', name: 'Bull Bitcoin · Cake Wallet', site: 'bullbitcoin.com · cakewallet.com', for: ['change', 'mixed', 'join'],
    what: N`Wallets de móvil con payjoin asíncrono (BIP 77): quien cobra no necesita un servidor propio.` },
  { id: 'wasabi', name: 'Wasabi Wallet', site: 'wasabiwallet.io', for: ['coinjoin', 'cj'],
    what: N`Coinjoin WabiSabi con coordinadores independientes: el de sus creadores cerró en junio de 2024.` },
  { id: 'jm', name: 'JoinMarket NG · Jam', site: 'joinmarket-ng.github.io', for: ['coinjoin', 'cj'],
    what: N`Coinjoin sin coordinador central. El proyecto original se archivó en abril de 2026; sigue esta reimplementación, aún joven.` },
  { id: 'ashigaru', name: 'Ashigaru', site: N`solo por Tor`, for: ['coinjoin', 'cj'],
    what: N`Coinjoin de 5 × 5 tipo Whirlpool con coordinador propio desde 2025; parte del código de Samourai Wallet, cerrado en 2024.` },
  { id: 'sp', name: 'Silent payments (BIP 352)', site: N`Sparrow, BitBox, Nunchuk…`, for: ['reuse'],
    what: N`Una dirección fija para cobrar sin reutilizarla en la cadena; aún la aceptan pocos wallets.` },
  { id: 'server', name: 'Fulcrum · electrs', site: 'github.com', for: ['node'],
    what: N`Servidores Electrum para tu propio nodo: tu wallet deja de preguntar a terceros por tus direcciones.` },
  { id: 'tor', name: 'Tor Browser', site: 'torproject.org', for: ['node'],
    what: N`Para mirar exploradores sin enseñar tu IP (el explorador sigue viendo qué miras).` },
];

// Las que sirven para estos hallazgos, de más a menos coincidencias (4 como mucho), con el texto ya traducido.
export function toolsFor(ids, max = 4) {
  const want = new Set(ids);
  return TOOLS.map(t => [t, t.for.filter(x => want.has(x)).length]).filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, max).map(([t]) => ({ ...t, what: tr(t.what), site: tr(t.site) }));
}

// Meses desde la verificación (para avisar si los datos se han quedado viejos)
export function staleMonths(now = new Date(), v = VERIFIED) {
  const [y, m] = v.split('-').map(Number);
  return (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m;
}
