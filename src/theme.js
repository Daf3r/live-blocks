// Tema guardado (lb.theme): se aplica aquí, antes de pintar nada, para que la página no parpadee
// con el otro. Script clásico y síncrono a propósito (los módulos llegan después del primer
// pintado). No toca la red. El selector vive en Herramientas (main.js).
(function () {
  try { if (localStorage.getItem('lb.theme') === 'light') document.documentElement.classList.add('light'); } catch (e) { /* sin almacenamiento: tema por defecto */ }
})();
