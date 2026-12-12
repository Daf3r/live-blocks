// Tema guardado (lb.theme): se aplica aquí, antes de pintar nada, para que la página no parpadee
// con el otro. Script clásico y síncrono a propósito (los módulos llegan después del primer
// pintado). No toca la red. El selector vive en Herramientas (main.js).
(function () {
  var ambient = new URLSearchParams(location.search).get('ambient');
  try {
    if (ambient === '1' || (ambient !== '0' && localStorage.getItem('lb.ambient') === '1')) document.documentElement.classList.add('ambient');
    else if (localStorage.getItem('lb.theme') === 'light') document.documentElement.classList.add('light');
  } catch (e) { /* sin almacenamiento: tema por defecto */ }
})();
// Idioma: fuera del español, el diccionario (src/i18n-xx.js, de esta misma página) se pide ya, a la par
// que el resto. Sin esta pista i18n.js lo pide cuando ya ha llegado todo lo demás, y la página espera
// un viaje más. La misma cuenta que i18n.js (?lang → lb.lang → navegador): tests/startup.test.mjs la vigila.
(function () {
  try {
    var LANGS = ['es', 'en', 'pt', 'fr'], l = new URLSearchParams(location.search).get('lang');
    if (LANGS.indexOf(l) < 0) { try { l = localStorage.getItem('lb.lang'); } catch (e) { l = null; } }
    if (LANGS.indexOf(l) < 0) { l = (/^([a-z]{2})\b/i.exec(navigator.language || 'es') || [])[1]; l = l ? l.toLowerCase() : ''; if (LANGS.indexOf(l) < 0) l = 'en'; }
    if (l === 'es') return;
    var k = document.createElement('link'); k.rel = 'modulepreload'; k.href = 'src/i18n-' + l + '.js'; document.head.appendChild(k);
  } catch (e) { /* sin pista: i18n.js lo pide igual */ }
})();
