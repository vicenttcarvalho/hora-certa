const $ = id => document.getElementById(id);
const settingsFields = ['plannedEntry', 'tolerance', 'lunchDuration', 'plannedExit'];
const dailyFields = ['actualEntry', 'lunchStart'];
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};
function dayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}
let activeDay = dayKey();
let enabled = storage.get('horaCertaAlerts', false);
let sent = storage.get('horaCertaSent', { date: activeDay, keys: [] });
if (sent.date !== activeDay) sent = { date: activeDay, keys: [] };
let pending = [];
let alertTimer;
let toastTimer;
let notificationRegistration = null;
let soundEnabled = storage.get('horaCertaSound', true) !== false;
let audioContext = null;
const playingTones = new Set();

function updateSoundHelp(message) {
  $('soundHelp').textContent = message || (!soundEnabled ? 'Som desativado.' : audioContext?.state === 'running' ? 'Som liberado nesta página. Volume, modo silencioso e segundo plano dependem do celular.' : 'Toque em “Testar som” para liberar o áudio nesta abertura da página.');
}
async function prepareAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) { updateSoundHelp('Este navegador não oferece áudio para o aviso na página.'); return false; }
  try {
    if (!audioContext || audioContext.state === 'closed') audioContext = new Context();
    if (audioContext.state !== 'running') await audioContext.resume();
    updateSoundHelp();
    return audioContext.state === 'running';
  } catch {
    updateSoundHelp('O navegador bloqueou o áudio. Toque em “Testar som” e confira o volume do aparelho.');
    return false;
  }
}
function stopSound() {
  for (const tone of playingTones) {
    try { tone.stop(); } catch {}
    tone.disconnect();
  }
  playingTones.clear();
}
function playSound(test = false) {
  if (!soundEnabled || audioContext?.state !== 'running') { updateSoundHelp(); return false; }
  stopSound();
  try {
    const start = audioContext.currentTime;
    const notes = test ? 2 : 12;
    for (let i = 0; i < notes; i++) {
      const tone = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const at = start + i * 0.45;
      tone.type = 'sine';
      tone.frequency.setValueAtTime(i % 2 ? 1175 : 880, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.18, at + 0.02);
      gain.gain.linearRampToValueAtTime(0, at + 0.3);
      tone.connect(gain);
      gain.connect(audioContext.destination);
      playingTones.add(tone);
      tone.onended = () => { playingTones.delete(tone); tone.disconnect(); gain.disconnect(); };
      tone.start(at);
      tone.stop(at + 0.32);
    }
    return true;
  } catch { stopSound(); updateSoundHelp('Não foi possível tocar. Tente novamente pelo botão “Testar som”.'); return false; }
}
function showAlert(event) {
  $('alertTitle').textContent = event.title;
  $('alertBody').textContent = event.body;
  $('alertBanner').setAttribute('data-kind', event.type);
  $('alertBanner').hidden = false;
  playSound();
}

async function prepareNotifications() {
  if (!window.navigator?.serviceWorker || !window.isSecureContext) return;
  try {
    await window.navigator.serviceWorker.register('./sw.js');
    notificationRegistration = await window.navigator.serviceWorker.ready;
  } catch { /* File URLs and browsers without workers use the page API. */ }
}

function toMinutes(value) {
  if (!/^\d{2}:\d{2}$/.test(value || '')) return null;
  const [h, m] = value.split(':').map(Number);
  return h < 24 && m < 60 ? h * 60 + m : null;
}
function fromMinutes(value) {
  const total = ((Math.round(value) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function durationLabel(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h && m ? `${h}h ${m}min` : h ? `${h}h` : `${m}min`;
}
function showToast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 6500);
}
function save() {
  storage.set('horaCertaSettings', Object.fromEntries(settingsFields.map(id => [id, $(id).value])));
  storage.set('horaCertaDay', { date: activeDay, ...Object.fromEntries(dailyFields.map(id => [id, $(id).value])) });
}
function resetDay() {
  if (activeDay === dayKey()) return false;
  activeDay = dayKey();
  dailyFields.forEach(id => { $(id).value = ''; });
  sent = { date: activeDay, keys: [] };
  pending = [];
  stopSound();
  $('alertBanner').hidden = true;
  clearTimeout(alertTimer);
  save();
  return true;
}

// The maximum adjustment is the configured tolerance, even for larger delays.
function calculateExit(plannedEntry, plannedExit, actualEntry, tolerance) {
  return plannedExit + Math.min(actualEntry - plannedEntry, tolerance);
}
function calculate() {
  resetDay();
  save();
  const plannedEntry = toMinutes($('plannedEntry').value);
  const plannedExit = toMinutes($('plannedExit').value);
  const actualEntry = toMinutes($('actualEntry').value);
  const lunchStart = toMinutes($('lunchStart').value);
  const tolerance = Number($('tolerance').value);
  const lunchDuration = Number($('lunchDuration').value);
  const valid = settingsFields.every(id => $(id).value !== '' && $(id).checkValidity()) &&
    plannedEntry !== null && plannedExit !== null && plannedExit > plannedEntry &&
    plannedExit + tolerance < 1440 && plannedExit - plannedEntry >= lunchDuration;
  const work = valid ? plannedExit - plannedEntry - lunchDuration : null;
  const late = actualEntry !== null && plannedEntry !== null ? Math.max(0, actualEntry - plannedEntry) : null;
  const exit = valid && actualEntry !== null ? calculateExit(plannedEntry, plannedExit, actualEntry, tolerance) : null;
  const lunchReturn = valid && lunchStart !== null && lunchDuration > 0 && lunchStart + lunchDuration < 1440 ? lunchStart + lunchDuration : null;
  const lunchAlert = lunchReturn !== null ? lunchReturn - 1 : null;

  $('exitTime').textContent = exit === null ? '--:--' : fromMinutes(exit);
  $('workDuration').textContent = work === null ? '—' : durationLabel(work);
  $('lateDuration').textContent = late === null ? '—' : durationLabel(late);
  $('summaryEntry').textContent = actualEntry === null ? '—' : fromMinutes(actualEntry);
  $('summaryLunch').textContent = lunchStart === null ? '—' : fromMinutes(lunchStart);
  $('summaryReturn').textContent = $('lunchReturn').textContent = lunchReturn === null ? '—' : fromMinutes(lunchReturn);
  $('lunchAlert').textContent = lunchAlert === null ? '—' : fromMinutes(lunchAlert);
  $('summaryExit').textContent = exit === null ? '—' : fromMinutes(exit);
  $('settingsSummary').textContent = valid ? `${fromMinutes(plannedEntry)} → ${fromMinutes(plannedExit)} · ${durationLabel(lunchDuration)} de almoço · ${tolerance}min de tolerância` : 'Confira os horários da sua jornada';
  $('ruleNote').textContent = valid ? `Cada minuto de atraso soma à saída, até ${tolerance}min. A partir de ${fromMinutes(plannedEntry + tolerance)}, a saída fica em ${fromMinutes(plannedExit + tolerance)}, mesmo chegando depois. Uma entrada antecipada adianta a saída.` : 'Preencha os horários da jornada no mesmo dia, a tolerância e a duração do intervalo dentro dos limites indicados.';
  $('lunchHint').textContent = lunchStart !== null && lunchReturn === null && valid ? (lunchDuration === 0 ? 'Sem intervalo configurado. Ajuste a duração na jornada para ativar este aviso.' : 'O almoço deve terminar antes da meia-noite.') : 'Aviso 1 minuto antes de terminar seu intervalo.';
  $('resultCaption').textContent = !valid ? 'Confira os horários e a duração do almoço nas configurações.' : exit === null ? 'Informe sua entrada para calcular a saída.' : late > tolerance ? `Entrada às ${fromMinutes(actualEntry)}. Ajuste limitado a ${tolerance}min: saída às ${fromMinutes(exit)}.` : `Com entrada às ${fromMinutes(actualEntry)}, sua saída será às ${fromMinutes(exit)}.`;
  $('statusText').textContent = !valid ? 'Configuração inválida' : exit === null ? 'Aguardando sua entrada' : late > tolerance ? 'Limite de ajuste aplicado' : late > 0 ? 'Dentro da tolerância' : 'No horário';
  $('status').classList.toggle('warning', !valid || (late !== null && late > tolerance));
  scheduleAlerts({ exit, lunchAlert, lunchReturn });
  return { exit, lunchAlert, lunchReturn, late, valid };
}

function targetTimestamp(minutes) {
  const target = new Date();
  target.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return target.getTime();
}
function scheduleAlerts({ exit, lunchAlert, lunchReturn }) {
  clearTimeout(alertTimer);
  const now = Date.now();
  const events = [];
  if (lunchAlert !== null) events.push({ type: 'almoco', minutes: lunchAlert, title: 'Almoço: falta 1 minuto', body: `Hora de voltar às ${fromMinutes(lunchReturn)}.` });
  if (exit !== null) events.push({ type: 'saida', minutes: exit, title: 'Hora de sair!', body: `Seu horário de saída chegou: ${fromMinutes(exit)}.` });
  // Retain a due event during edits so a suspended tab can still deliver it.
  const previousKeys = new Set(pending.map(event => event.key));
  pending = enabled ? events.map(event => ({ ...event, key: `${activeDay}:${event.type}:${event.minutes}`, at: targetTimestamp(event.minutes) }))
    .filter(event => !sent.keys.includes(event.key) && (event.at >= now || previousKeys.has(event.key)))
    .sort((a, b) => a.at - b.at) : [];
  $('notifyBtn').textContent = enabled ? 'Avisos ativados ✓ · Desativar' : 'Ativar avisos de almoço e saída';
  const upcoming = pending.filter(event => event.at >= now).map(event => `${event.type === 'almoco' ? 'Almoço' : 'Saída'} às ${fromMinutes(event.minutes)}`);
  $('notifyHelp').textContent = (enabled ? (upcoming.length ? `${upcoming.join(' · ')}. ` : 'Sem avisos futuros para hoje. Preencha ou ajuste seus horários. ') : 'Aviso 1 minuto antes do fim do almoço e na hora de sair. ') + 'Mantenha a página aberta; com o celular bloqueado, o navegador pode atrasar os avisos.';
  if (pending.length) alertTimer = setTimeout(checkAlerts, Math.max(0, pending[0].at - now));
}
function checkAlerts() {
  if (resetDay()) { calculate(); return; }
  const now = Date.now();
  const due = pending.filter(event => event.at <= now);
  pending = pending.filter(event => event.at > now);
  for (const event of due) {
    if (sent.keys.includes(event.key)) continue;
    sent.keys.push(event.key);
    storage.set('horaCertaSent', sent);
    // Avoid presenting an obsolete lunch countdown after the device wakes up.
    if (now - event.at >= (event.type === 'almoco' ? 60000 : 300000)) continue;
    showToast(`${event.title}. ${event.body}`);
    showAlert(event);
    if ('Notification' in window && Notification.permission === 'granted') {
      const options = {
        body: event.body, tag: `hora-certa-${event.type}`,
        icon: './icon-192.png?v=6', silent: !soundEnabled,
        renotify: true, requireInteraction: true,
        ...(soundEnabled ? { vibrate: [200, 100, 200] } : {})
      };
      const reportFailure = () => { $('notifyHelp').textContent = 'Este navegador só permite o aviso dentro da página. Mantenha-a visível para acompanhar.'; };
      try {
        if (notificationRegistration) notificationRegistration.showNotification(event.title, options).catch(reportFailure);
        else new Notification(event.title, options);
      }
      catch { $('notifyHelp').textContent = 'Este navegador só permite o aviso dentro da página. Mantenha-a visível para acompanhar.'; }
    }
  }
  clearTimeout(alertTimer);
  if (pending.length) alertTimer = setTimeout(checkAlerts, Math.max(0, pending[0].at - Date.now()));
}
async function toggleAlerts() {
  if (enabled) {
    enabled = false;
    stopSound();
    $('alertBanner').hidden = true;
    storage.set('horaCertaAlerts', false);
    calculate();
    showToast('Avisos desativados.');
    return;
  }
  const result = calculate();
  if (!result.valid || (result.exit === null && result.lunchAlert === null)) {
    showToast('Confira a jornada e preencha sua entrada ou seu almoço primeiro.');
    return;
  }
  let permission = 'unavailable';
  // Unlock audio directly from the button gesture, before the permission prompt.
  if (soundEnabled) void prepareAudio();
  if ('Notification' in window && window.isSecureContext) {
    try { permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission; }
    catch { permission = 'unavailable'; }
  }
  enabled = true;
  storage.set('horaCertaAlerts', true);
  calculate();
  if (permission === 'granted') prepareNotifications();
  showToast(permission === 'granted' ? 'Avisos ativados para os horários de hoje.' : permission === 'denied' ? 'Notificações bloqueadas. Avisaremos nesta página; libere a permissão no navegador para receber notificações.' : 'Avisos ativados dentro da página. Notificações dependem do navegador e de HTTPS ou localhost.');
}

const settings = storage.get('horaCertaSettings', {});
settingsFields.forEach(id => { if (settings[id] !== undefined) $(id).value = settings[id]; });
const day = storage.get('horaCertaDay', {});
if (day.date === activeDay) dailyFields.forEach(id => { $(id).value = day[id] || ''; });
settingsFields.concat(dailyFields).forEach(id => {
  $(id).addEventListener('input', calculate);
  $(id).addEventListener('change', calculate);
});
function useNow(id) {
  if (resetDay()) calculate();
  const now = new Date();
  $(id).value = fromMinutes(now.getHours() * 60 + now.getMinutes());
  calculate();
}
$('useNow').addEventListener('click', () => useNow('actualEntry'));
$('useLunchNow').addEventListener('click', () => useNow('lunchStart'));
$('notifyBtn').addEventListener('click', toggleAlerts);
$('soundToggle').checked = soundEnabled;
$('soundToggle').addEventListener('change', () => {
  soundEnabled = $('soundToggle').checked;
  storage.set('horaCertaSound', soundEnabled);
  if (soundEnabled) void prepareAudio();
  else { stopSound(); updateSoundHelp(); }
});
$('testSoundBtn').addEventListener('click', async () => {
  soundEnabled = true;
  $('soundToggle').checked = true;
  storage.set('horaCertaSound', true);
  if (await prepareAudio()) playSound(true);
});
$('dismissAlertBtn').addEventListener('click', () => {
  stopSound();
  $('alertBanner').hidden = true;
});
updateSoundHelp();
document.addEventListener('visibilitychange', () => { checkAlerts(); calculate(); });
setInterval(() => { if (resetDay()) calculate(); else checkAlerts(); }, 15000);
calculate();
if (enabled && 'Notification' in window && Notification.permission === 'granted') prepareNotifications();
