// Las etiquetas, opciones y búsquedas solo hacen falta al abrir las herramientas.
// Se vuelve a leer el estado actual cada vez que se presenta el menú.
import { T } from './i18n.js';
import { nf, fmtRate, VER } from './format.js';
import { kindOf } from './flags.js';
export function toolGroups({
  kiosk, setKiosk, enterTv, canFull, toggleFull, pip, kLock, pickK, band, tools, pickView, learn, showGuide, openClassroom,
  hasKeys, keysView, live, scene, discover, openExplore, openFees, discrete, demo, watch, follow, addrs,
  recap, openReview, avisos, openCfg, push, paused, setPause, viewing, startReplay, toggleReport, startCompare,
  trend, lastFees, openAdvisor, openPulse, openBestHour, alerts, spikeOn, video, needVideo, loadFail, openShot,
  txv, copyLink, sound, hostTxt, openServers, prefItems, lookItems, sceneItems, backupSave, backupLoad, copyDiag,
  installApp, installNow
}) {
  return [
    { title: T`Pantalla`, tab: 'ver', items: [
      {label:T`Animaciones y rendimiento`,dest:'esc',icon:'motion',note:T`Escena`,kw:T`animación movimiento efectos velocidad fluidez fps`,keep:true,run:()=>openCfg('esc')},
      { label: kiosk ? T`Salir del modo pantalla` : T`Modo pantalla`, note: kiosk ? '' : T`inmersivo`, kbd: 'k', run: () => setKiosk(!kiosk), quick: { icon: 'screen', label: kiosk ? T`Salir de pantalla` : T`Modo pantalla`, on: kiosk, d: 1 } },
      { label: T`Modo exhibición (TV)`, icon:'screen', note: T`solo mirar · Esc sale`, kbd: 't', run: enterTv },
      canFull && { label: document.fullscreenElement ? T`Salir de pantalla completa` : T`Pantalla completa`, kbd: 'f', run: toggleFull },
      pip.supported && !kLock && { label: pip.open ? T`Cerrar la ventana flotante` : T`Ventana flotante`, note: pip.open ? '' : T`siempre encima`, run: () => pip.toggle() },
      kiosk && { label: T`Bloquear la pantalla`, note: T`solo mirar · Esc sale`, run: () => setKiosk(true, true) },
      { label: T`Resaltar…`, icon:'spark', note: pickK ? kindOf(pickK).label : band ? T`tramo de fee` : T`RBF · CPFP · espera`, keep: true, run: () => tools.show(T`Resaltar`, pickView()) },
    ].filter(Boolean) },
    { title: T`Aprender`, tab: 'ver', items: [
      !kLock && { label: T`Pizarra interactiva`, icon:'book', run:()=>openClassroom(), kw:T`Aprender` },
      { label: T`Modo aprender`, options: [
        { label: T`No`, on: !learn.on, run: () => learn.set(false) },
        { label: T`Sí`, on: learn.on, run: () => learn.set(true), title: T`Un «?» junto a cada rótulo clave: al tocarlo, una frase que lo explica` }] },
      { label:T`Reto de tres preguntas`, icon:'quiz', keep:true, run:()=>tools.show(T`Aprender`,learn.quiz()) },
      { label: T`Glosario`, icon:'book', note: T`${learn.count} términos`, keep: true, kw: T`ayuda palabras significado`, run: () => tools.show(T`Glosario`, learn.glossary()) },
      { label: T`Cómo leerlo`, icon:'book', kbd: '?', kw: T`ayuda guía`, run: () => showGuide(true) },
      hasKeys.matches && { label: T`Atajos de teclado`, icon:'keyboard', keep: true, run: () => tools.show(T`Atajos de teclado`, keysView()) }].filter(Boolean) },
    { title: T`Transacciones`, tab: 'acc', items: [
      live && !kiosk && !scene.replay && { label:T`Descubre un pago`, icon:'search', note:T`Lupa`, run:discover },
      live && scene.assembly?.building && { label:scene.assembly.building==='ready' ? T`Volver a armar el bloque` : T`Mostrar el bloque completo`, icon:'motion', run:() => scene.assembly.rebuild() },
      { label:T`Explorar transacciones`, icon:'grid', note:T`Lista · filtros · A/B`, keep:true, run:()=>openExplore() },
      { label:T`Entender las tarifas`, icon:'fee', keep:true, run:openFees },
      !discrete && !demo && { label: T`Siguiendo`, note: watch.list.length ? T`★ ${watch.list.length} de ${watch.max}` : T`ninguna todavía`, keep: true, kw: T`seguir estrella confirmación`, run: () => follow.open(), quick: { icon: 'star', m: 1 } },
      { label: T`Buscar`, icon:'search', note: T`txid, bloque o dirección`, kbd: '/', run: () => document.getElementById('q').focus() },
      !discrete && addrs && !kLock && { label: T`Direcciones`, icon:'wallet', note: addrs.note, keep: true, kw: T`cartera wallet saldo pagos xpub`, run: () => addrs.open() },
      !discrete && recap && !kLock && { label: T`Tu actividad`, icon:'history', note: recap.note, keep: true, kw: T`resumen registro historial`, run: () => recap.open() },
      !discrete && { label: T`Revisar mi tx antes de enviarla`, icon:'shield', note: T`Privacidad` + ' · PSBT / hex', keep: true, kw: T`privacidad`, run: openReview }].filter(Boolean) },
    !demo && !kLock && { title: T`Notificaciones`, tab: 'acc', items: [
      { label: T`Avisos`, note: avisos.levelName, keep: true, kw: T`notificaciones push campana privacidad` + ' ' + T`Horario silencioso` + ' ' + T`Historial de avisos`, run: () => openCfg('av'), quick: { icon:'bell', d:1, m:1 } },
      !discrete && { label:T`Conexiones`, icon:'relay', note:T`Servidor de datos y relé`, keep:true, run:()=>openCfg('connections') },
      push?.can && !discrete && { label:T`Relé de avisos`, icon:'relay', note:T`Tu propio servidor de avisos`, keep:true, kw:'relay push', run:()=>openCfg('relay') },
    ].filter(Boolean) },
    !kLock && { title: T`En vivo`, tab: 'acc', items: [
      { icon:paused?'play':'pause',label: paused ? T`Volver a lo vivo` : T`Pausar la escena`, note: paused ? T`en pausa` : '', kbd: 'p', run: () => setPause(!paused) }] },
    { title: T`Bloque`, tab: 'acc', items: [
      {label:T`Repetir`, icon:'replay',kw:T`cronología reproducción cámara lenta`, off:!viewing?.thumb, run:startReplay},
      { label: T`Informe`, note: viewing ? '#' + nf.format(viewing.height) : '', kbd: 'i', off: !viewing, run: () => toggleReport(true), quick: { icon: 'report', d: 2, m: 4 } },
      { label: T`Comparar con otro bloque`, off: !viewing, run: () => startCompare(), quick: { icon: 'compare', label: T`Comparar`, d: 3, m: 7 } }] },
    { title: T`Mempool y fee`, tab: 'acc', items: [
      { label: T`Mempool en el tiempo`, note: '2 h · 24 h', keep: true, kw: T`gráfico historial`, run: () => trend.open(), quick: { icon: 'trend', label: T`Mempool 24 h`, d: 4, m: 5 } },
      { label: T`¿Cuánto pago?`, note: lastFees?.fastestFee > 0 ? T`ya: ${fmtRate(lastFees.fastestFee)} sat/vB` : '', keep: true, kw: T`comisión fee tarifa`, run: openAdvisor, quick: { icon: 'fee', d: 5, m: 2 } },
      { label: T`Pulso de la red`, note: T`ritmo · halving`, keep: true, run: openPulse, quick: { icon: 'pulse', label: T`Pulso`, m: 6 } },
      { label: T`¿Cuándo me conviene enviar?`, icon:'clock', note: T`por día y hora`, keep: true, run: openBestHour },
      alerts && { label: T`Aviso de comisión`, icon:'bell', note: [alerts.on && alerts.summary, spikeOn && T`pico`].filter(Boolean).join(' · ') || T`fee · pico de entrada`, keep: true, kw: T`alerta fee notificación`, run: () => alerts.open() }].filter(Boolean) },
    { title: T`Compartir`, tab: 'acc', items: [
      !discrete && { label: T`Imagen…`, note: T`PNG para redes`, kw: T`captura foto compartir`, run: () => openShot(txv.isOpen ? 'tx' : 'pool'), quick: { icon: 'image', label: T`Imagen`, d: 6, m: 3 } },
      !kLock && !video?.isOn && (video?.armed ? {label:T`Cancelar grabación`, run:()=>video.stop()} :
        {label:T`Grabar el próximo bloque`, options:['portrait','landscape'].map((format,i)=>({
          label:i ? '16:9':'9:16',act:true,run:()=>{ tools.close(false); setPause(false); needVideo().then(v=>v.arm(format),loadFail); }
        }))}),
      !kLock && !video?.armed && (video?.isOn ? { label: T`Parar la grabación`, run: () => video.stop() }
        : { label: T`La escena`, options: [
          { label: T`Captura PNG`, act: true, run: () => { needVideo().then(v => v.photo(), loadFail); }, title: T`Una imagen de la escena entera, con sus rótulos y el dominio. Se guarda en tu equipo` },
          typeof MediaRecorder !== 'undefined' && { label: T`Vídeo 10 s`, act: true, run: () => { setPause(false); tools.close(false); needVideo().then(v => v.supported ? v.start() : v.photo(), loadFail); }, title: T`10 segundos de la escena en ${video?.ext?.toUpperCase() || 'MP4 / WebM'}. Se graba en tu equipo` }].filter(Boolean) }),
      !discrete && { label: T`Copiar enlace de esta vista`, icon:'share', run: copyLink }].filter(Boolean) },
    { title: T`Ajustes`, tab: 'aj', items: [
      sound.supported && { label: T`Sonido`, icon:'music', note: avisos.soundNote, keep: true, kw: T`audio volumen estilo` + ' ' + T`firma musical ambiente movimientos noche solo pagos`, run: () => openCfg('snd') },
      { label: T`Servidor`, icon:'relay', note: hostTxt(), kw: T`nodo mempool respaldo privacidad`, run: () => openServers() },
      ...prefItems(), ...lookItems(), ...sceneItems(),
      // «Carteras (xpub)», en pruebas y apagado por defecto (lb.xpubon; addrs.js y wallets.js)
      addrs && !kLock && { label: T`Carteras (xpub)`, icon:'wallet', note: addrs.flagNote, keep: true, kw: T`cartera wallet descriptor`, run: () => openCfg('xp') },
      !demo && !kLock && { label: T`Copia de seguridad`, options: [
        { label: T`Guardar`, act: true, run: backupSave, title: T`Un archivo local con tus ajustes y las txs que sigues (sin la dirección de tu servidor ni tus búsquedas recientes)` },
        { label: T`Restaurar…`, act: true, run: backupLoad, title: T`Elige un archivo de copia de Live·Blocks` }] },
      !kLock && { label: T`Borrar mis datos locales`, keep: true, kw: T`privacidad`, run: () => openCfg('dat') },
      { label: T`Recargar la app`, note: VER, kw: T`actualizar versión`, run: () => location.reload() },      // la PWA de iPhone no tiene gesto de recarga
      { label: T`Copiar diagnóstico`, note: T`sin datos personales`, run: copyDiag },
      ...(way => (way ? [{ label: T`Instalar app`, note: way === 'ios' ? '' : T`en tu equipo`, kw: T`añadir a inicio · añadir a pantalla de inicio · escritorio · pwa`, keep: way === 'ios', run: way === 'ios' ? () => openCfg('app') : installApp }] : []))(installNow()),
    ].filter(Boolean) },
  ].filter(Boolean);
}
