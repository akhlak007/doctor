const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('bn-BD', {useGrouping: false});
const date = new Intl.DateTimeFormat('bn-BD', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
const dhakaDateParts = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Dhaka',
});
const modes = {off: 'সিস্টেম বন্ধ', scheduled: 'নির্ধারিত সময়ের অপেক্ষায়', open: 'সিরিয়াল চলছে',
  cancelled: 'চেম্বার বাতিল', full: '৬০টি সিরিয়াল পূর্ণ'};

let doctor;
let call;
let lastReply;
const voiceTurns = new VoiceTurns(
  (text) => run(() => sendTurn(text)),
  (message, phase) => {
    audioStatus(message);
    byId('audio-status').dataset.phase = phase || '';
    byId('mic').textContent = phase === 'speaking' ? 'এখন আমি বলব' : 'মাইক্রোফোনে বলুন';
  },
  (text) => { byId('utterance').value = text; },
);
let busy = false;

function simulatedThursday() {
  const parts = Object.fromEntries(dhakaDateParts.formatToParts(new Date()).map(({type, value}) => [type, value]));
  const day = new Date(Date.UTC(+parts.year, parts.month - 1, +parts.day));
  day.setUTCDate(day.getUTCDate() + (4 - day.getUTCDay() + 7) % 7);
  return day.toISOString().slice(0, 10) + 'T19:00';
}

function api(path, data = {}) {
  return sampleRequest(path, data, byId('demo-time').value);
}

function showError(error) {
  byId('error').textContent = error ? error.message : '';
  byId('error').hidden = !error;
}

async function run(work, button) {
  if (busy) return;
  busy = true;
  if (button) button.disabled = true;
  showError();
  try {
    await work();
  } catch (error) {
    showError(error);
  } finally {
    if (button) button.disabled = false;
    busy = false;
  }
}

function render(data) {
  doctor = data;
  byId('clinic').textContent = date.format(new Date(data.clinic));
  byId('current-status').textContent = data.cancelled && data.enabled && data.mode === 'scheduled'
    ? modes.cancelled : modes[data.mode];
  byId('current-status').dataset.mode = data.mode;
  byId('toggle').setAttribute('aria-checked', data.enabled);
  byId('dial-status').textContent = data.enabled
    ? '' : 'এজেন্ট বন্ধ আছে। চালু করে কল করলে বাংলা কথোপকথন শুরু হবে।';
  byId('dial-status').hidden = data.enabled;
  byId('dial-off').hidden = data.enabled;
  byId('dial-button').textContent = data.enabled ? 'কল করুন' : 'এজেন্ট চালু করে কল করুন';
  byId('switch-caption').textContent = data.enabled
    ? 'চালু · বৃহস্পতিবার সন্ধ্যা ৭টা থেকে'
    : 'বন্ধ · কল সরাসরি ডাক্তারের ফোনে';
  byId('cancel').textContent = data.cancelled
    ? 'এই সপ্তাহের চেম্বার পুনরায় চালু করুন'
    : 'এই সপ্তাহের চেম্বার বাতিল করুন';
  byId('count').textContent = number.format(data.count);
  byId('progress').value = data.count;
  byId('empty').hidden = data.count > 0;
  byId('table-wrap').hidden = !data.count;
  byId('appointments').replaceChildren(...data.appointments.map((entry) => {
    const row = document.createElement('tr');
    for (const content of [number.format(entry.serial), entry.time, entry.name, entry.age_text, entry.address, entry.phone]) {
      const cell = row.insertCell();
      cell.textContent = content;
    }
    return row;
  }));
}

function appendMessage(text, caller = false) {
  const item = document.createElement('li');
  item.classList.toggle('caller', caller);
  item.textContent = text;
  const messages = byId('messages');
  messages.append(item);
  messages.scrollTop = messages.scrollHeight;
}

function updateCall(result) {
  voiceTurns.stop();
  lastReply = result;
  appendMessage(result.message);
  call = result.ended || result.route !== 'agent' ? undefined : {
    id: result.call_id || call?.id, stage: result.stage,
  };
  byId('call-actions').hidden = !call;
  byId('play').hidden = false;
  if (call) voiceTurns.speak(result, true);
  else {
    voiceTurns.close();
    if (result.route !== 'ended') voiceTurns.speak(result, false);
    else audioStatus('');
  }
}

function audioStatus(text) {
  byId('audio-status').textContent = text;
  byId('audio-status').hidden = !text;
}

byId('toggle').addEventListener('click', () => run(async () => {
  render(await api('doctor', {change: doctor.enabled ? 'disable' : 'enable'}));
}, byId('toggle')));

byId('cancel').addEventListener('click', () => run(async () => {
  if (doctor.cancelled || window.confirm('এই সপ্তাহের চেম্বার বাতিল করবেন?')) {
    render(await api('doctor', {change: doctor.cancelled ? 'restore' : 'cancel'}));
  }
}, byId('cancel')));

byId('demo-time').addEventListener('change', () => run(async () => render(await api('doctor'))));

byId('dial').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    voiceTurns.close();
    if (call) await sendTurn('', 'hangup');
    byId('messages').replaceChildren();
    audioStatus('');
    if (!doctor.enabled && event.submitter?.id !== 'dial-off') {
      render(await api('doctor', {change: 'enable'}));
    }
    const reply = await api('demo/start', {phone: byId('phone').value});
    updateCall(reply);
  }, event.submitter);
});

async function sendTurn(text, action) {
  if (!call) return;
  voiceTurns.stop();
  if (action === 'hangup') voiceTurns.close();
  byId('utterance').value = '';
  const result = await api('demo/turn', {call_id: call.id, text, action});
  if (text) appendMessage(text, true);
  updateCall(result);
  if (result.serial) render(await api('doctor'));
}

byId('say').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const utterance = byId('utterance');
    await sendTurn(utterance.value);
    utterance.value = '';
    if (call) utterance.focus();
  }, event.submitter);
});
byId('hangup').addEventListener('click', () => run(() => sendTurn('', 'hangup'), byId('hangup')));
byId('mute').addEventListener('click', () => run(() => sendTurn(''), byId('mute')));

byId('voice-preview').addEventListener('click', () => {
  voiceTurns.speak({stage: 'name', message: 'হ্যালো।'}, Boolean(call));
});
byId('play').addEventListener('click', () => voiceTurns.speak(lastReply, Boolean(call)));
byId('mic').addEventListener('click', () => voiceTurns.listen());

let installPrompt;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});
byId('install').addEventListener('click', async () => {
  if (installPrompt) {
    await installPrompt.prompt();
    installPrompt = undefined;
  } else {
    byId('install-help').hidden = !byId('install-help').hidden;
  }
});

byId('demo-time').value = simulatedThursday();
byId('demo-card').hidden = false;
run(async () => render(await api('doctor')));
