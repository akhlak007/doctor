const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('bn-BD', {useGrouping: false});
const date = new Intl.DateTimeFormat('bn-BD', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
const dhakaDateParts = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Dhaka',
});
const modes = {off: 'সিস্টেম বন্ধ', scheduled: 'নির্ধারিত সময়ের অপেক্ষায়', open: 'সিরিয়াল চলছে',
  cancelled: 'চেম্বার বাতিল', full: '৬০টি সিরিয়াল পূর্ণ'};

let key;
let demo = false;
let doctor;
let call;
let lastReply;
let busy = false;
let bengaliSpeech;

function prepareBengaliSpeech() {
  if (!bengaliSpeech) {
    bengaliSpeech = import('/bengali-speech/dist/browser.js').then(async ({ createEspeak, encodeWav }) => {
      const engine = await createEspeak({
        languages: ['bn'],
        dataUrl: '/bengali-speech/espeak-ng-data/',
      });
      return (text) => {
        const { samples, sampleRate } = engine.synthesize(text, { voice: 'bn', rate: 180 });
        if (!samples.length) throw new Error('Bengali audio is empty');
        return URL.createObjectURL(new Blob([encodeWav(samples, sampleRate)], { type: 'audio/wav' }));
      };
    }).catch((error) => {
      bengaliSpeech = undefined;
      throw error;
    });
  }
  return bengaliSpeech;
}

const voiceTurns = new VoiceTurns(
  (text) => run(async () => {
    await sendTurn(text);
    byId('utterance').value = '';
  }),
  (message, phase) => {
    audioStatus(message);
    byId('audio-status').dataset.phase = phase || '';
    byId('mic').textContent = phase === 'speaking'
      ? 'এখন এজেন্ট বলছে'
      : phase === 'listening'
        ? 'শুনছি… (থামাতে বা পাঠাতে চাপুন)'
        : 'মাইক্রোফোনে বলুন (ঐচ্ছিক)';
  },
  (text) => { byId('utterance').value = text; },
  async (text, signal) => {
    if (!demo || !key || !text) return null;
    const response = await fetch('/api/demo/tts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
      body: JSON.stringify({text}),
      signal,
    });
    if (!response.ok) return null;
    const audio = await response.blob();
    return audio.size ? URL.createObjectURL(audio) : null;
  },
  async (text) => (await prepareBengaliSpeech())(text),
);

const recordedPrompts = new Map([
  ['হ্যালো। আপনি সিরিয়াল নেওয়ার জন্য কল করেছেন। আপনার বাচ্চার পুরো নাম বলবেন?', 'hello-full'],
  ['শিশুর পুরো নাম বলবেন?', 'name'],
  ['বাচ্চার বয়স কত বছর বা কত মাস?', 'age'],
  ['বাচ্চার ঠিকানাটা বলবেন?', 'address'],
  ['আগের কলের ঠিকানাটা রেখে বুকিং শেষ করব? চাইলে নতুন ঠিকানাও বলতে পারেন।', 'resume'],
  ['কোনটা ঠিক করে বলবেন? নাম, বয়স, নাকি ঠিকানা?', 'correct'],
  ['ধন্যবাদ। ভালো থাকবেন।', 'thanks'],
]);

function stageAgeRetry({stage, message}) {
  return stage === 'age' && message.startsWith('বয়সটা ঠিক শুনতে পাইনি।');
}

function readyAudio(reply) {
  const {message, serial, route, reason} = reply;
  if (reason === 'full' || serial) return recordedPrompts.get(message);
  if (route === 'announcement' || route === 'doctor' || route === 'ended') return demoAudio(reply);
  if (stageAgeRetry(reply)) return 'age';
  return recordedPrompts.get(message);
}

function demoAudio(reply) {
  const {route, stage, message, serial, ended, reason} = reply;
  // Speak the stored appointment and full-capacity result straight from the API.
  if (reason === 'full') return null;
  if (serial) return recordedPrompts.get(message) ?? null;
  if (route === 'announcement') return 'cancelled';
  if (route === 'doctor') return 'forward';
  if (route === 'ended') return 'ended';
  if (ended) return 'thanks';
  if (message.startsWith('আপনি কি শুনতে পাচ্ছেন?')) return 'silence';
  if (message.startsWith('কোনটা ঠিক করে বলবেন?')) return 'correct';
  if (stageAgeRetry(reply)) return 'age';
  if (message.startsWith('সিরিয়াল বা সময় আবার বলব?')) return null;
  if (recordedPrompts.has(message)) return recordedPrompts.get(message);
  return stage === 'confirm' ? null : stage;
}

function simulatedThursday() {
  const parts = Object.fromEntries(dhakaDateParts.formatToParts(new Date()).map(({type, value}) => [type, value]));
  const day = new Date(Date.UTC(+parts.year, parts.month - 1, +parts.day));
  day.setUTCDate(day.getUTCDate() + (4 - day.getUTCDay() + 7) % 7);
  return day.toISOString().slice(0, 10) + 'T19:00';
}

async function api(path, data = {}) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
    body: JSON.stringify(demo ? {...data, demo_time: byId('demo-time').value} : data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'সংযোগটি আবার চেষ্টা করুন।');
  return result;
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
  const effectiveMode = data.cancelled && data.enabled && data.mode === 'scheduled'
    ? 'cancelled' : data.mode;
  byId('clinic').textContent = date.format(new Date(data.clinic));
  byId('current-status').textContent = modes[effectiveMode];
  byId('current-status').dataset.mode = effectiveMode;
  byId('toggle').setAttribute('aria-checked', data.enabled);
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
  if (call) {
    if (result.call_id) voiceTurns.autoListen = byId('voice-from-start').checked;
    voiceTurns.speak(result, true);
  } else {
    voiceTurns.close();
    if (result.route !== 'ended') voiceTurns.speak(result, false);
    else audioStatus('');
  }
}

function audioStatus(text) {
  byId('audio-status').textContent = text;
  byId('audio-status').hidden = !text;
}

byId('login').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    key = byId('key').value.trim();
    render(await api('doctor'));
    byId('key').value = '';
    byId('login-card').hidden = true;
    byId('dashboard').hidden = false;
    byId('logout').hidden = false;
  }, event.submitter);
});

byId('logout').addEventListener('click', () => location.reload());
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
  voiceTurns.unlock();
  run(async () => {
    voiceTurns.close();
    if (call) await sendTurn('', 'hangup');
    byId('messages').replaceChildren();
    audioStatus('');
    const result = await api('demo/start', {phone: byId('phone').value});
    if (result.call_id) prepareBengaliSpeech().catch(() => {});
    updateCall(result);
    if (call) byId('utterance').focus();
  }, event.submitter);
});

async function sendTurn(text, action) {
  if (!call) return;
  voiceTurns.stop();
  if (action === 'hangup') voiceTurns.close();
  const result = await api('demo/turn', {call_id: call.id, text, action});
  if (text) appendMessage(text, true);
  const receivedSerial = result.serial && !lastReply?.serial;
  updateCall(result);
  if (receivedSerial) render(await api('doctor'));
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

byId('play').addEventListener('click', () => voiceTurns.speak(lastReply, Boolean(call)));
byId('mic').addEventListener('click', () => voiceTurns.listen());

byId('demo-time').value = simulatedThursday();
fetch('/api/config').then((response) => response.json()).then((config) => {
  demo = config.demo;
  byId('demo-card').hidden = !demo;
  byId('demo-login').hidden = !demo;
}).catch(showError);

window.setInterval(() => {
  if (!demo && doctor && !busy) run(async () => render(await api('doctor')));
}, 15000);
