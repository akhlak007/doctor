/* The hosted preview uses sample bookings stored on the current browser only. */
const storeKey = 'chamber-preview-v1';
const sampleCaller = '01700000001';
const bnNumber = new Intl.NumberFormat('bn-BD', {useGrouping: false});
const wordNumbers = new Map('শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো'.split(' ').map((word, index) => [word, index]));

function canonical(value) {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function latinDigits(text) {
  return text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
}

function ageOf(text) {
  text = latinDigits(canonical(text)).replace(/[।!?]+$/, '')
    .replace(/দেড়|দেড়/g, '1.5').replace(/আড়াই|আড়াই/g, '2.5');
  const amount = (value) => /^\d{1,3}(?:\.5)?$/.test(value) ? Number(value) : wordNumbers.get(value);
  const parts = [...text.matchAll(/(\S+?)\s*(বছর|মাস)(?=\s|$|[,।])/g)];
  const months = parts.length ? parts.reduce((total, [, value, unit]) =>
    total + (amount(value) ?? NaN) * (unit === 'বছর' ? 12 : 1), 0)
    : (amount(text) ?? NaN) * 12;
  return Number.isInteger(months) && months >= 0 && months <= 216 ? months : null;
}

function ageText(age) {
  const years = Math.floor(age / 12);
  const months = age % 12;
  return [years && bnNumber.format(years) + ' বছর',
    (months || !years) && bnNumber.format(months) + ' মাস'].filter(Boolean).join(' ');
}

function appointmentTime(serial) {
  const minutes = 570 + 7 * (serial - 1);
  const hour = Math.floor(minutes / 60);
  const clock = (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0');
  const part = hour < 12 ? 'সকাল' : hour < 15 ? 'দুপুর' : 'বিকেল';
  return part + ' ' + clock.replace(/\d/g, (digit) => bnNumber.format(Number(digit)));
}

function week(demoTime) {
  const date = new Date(demoTime + ':00Z');
  if (Number.isNaN(date.getTime())) throw new Error('পরীক্ষার সময়টি বেছে নিন।');
  const friday = new Date(date);
  friday.setUTCDate(friday.getUTCDate() + (5 - date.getUTCDay() + 7) % 7);
  const clinic = friday.toISOString().slice(0, 10);
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const scheduled = (date.getUTCDay() === 4 && minutes >= 19 * 60)
    || (date.getUTCDay() === 5 && minutes < 570);
  return {clinic, scheduled};
}

function callerId(value) {
  value = latinDigits(value).replace(/[ ()-]/g, '').replace(/^00/, '+');
  if (/^01[3-9]\d{8}$/.test(value)) value = '+88' + value;
  if (/^8801[3-9]\d{8}$/.test(value)) value = '+' + value;
  if (!/^\+[1-9]\d{7,14}$/.test(value)) throw new Error('একটি নমুনা নম্বর দিন।');
  return value;
}

function readData() {
  const stored = localStorage.getItem(storeKey);
  return stored ? JSON.parse(stored) : {enabled: false, generation: 0, weeks: {}};
}

function mode(data, roster, scheduled) {
  if (!data.enabled) return 'off';
  if (!scheduled) return 'scheduled';
  if (roster.cancelled) return 'cancelled';
  return roster.appointments.length === 60 ? 'full' : 'open';
}

function route(status) {
  return status === 'cancelled'
    ? {route: 'announcement', ended: true, message: 'দুঃখিত, এই সপ্তাহে ডাক্তার বসছেন না, সিরিয়াল এখন বন্ধ।'}
    : {route: 'doctor', reason: status, ended: true, message: 'ডেমোতে কলটি ডাক্তারের ফোনে পাঠানো হতো।'};
}

function bookingWords(call) {
  return 'আপনার সিরিয়াল ' + bnNumber.format(call.serial) + ' নম্বর।';
}

function timeWords(call) {
  const [period, clock] = appointmentTime(call.serial).split(' ');
  const [hour, minute] = clock.split(':');
  return 'শুক্রবার ' + period + ' ' + (minute === '০০' ? hour + 'টায়' : hour + ' বেজে ' + minute.replace(/^০/, '') + ' মিনিটে') + ' আসবেন।';
}

function prompt(call) {
  switch (call.stage) {
    case 'name': return 'আচ্ছা, বাচ্চার পুরো নামটা বলবেন?';
    case 'age': return 'আচ্ছা, বাচ্চার বয়স কত?';
    case 'address': return 'ঠিক আছে। বাচ্চার ঠিকানাটা বলবেন?';
    case 'resume': return 'আগের কলের দেওয়া ঠিকানাটা রেখে বুকিং শেষ করব?';
    case 'confirm': return 'নাম ' + call.name + '। বয়স ' + ageText(call.age)
        + '। ঠিকানা ' + call.address + '। তথ্যগুলো ঠিক আছে?';
    default: return bookingWords(call) + ' ' + timeWords(call) + ' সিরিয়াল আর সময় ঠিকমতো শুনতে পেরেছেন?';
  }
}

const matches = (a, b) => a.phone === b.phone && a.age === b.age && canonical(a.name) === canonical(b.name);
const affirmative = /^(?:(?:হ্যাঁ|হ্যা|জি|জ্বি)\s*)?(?:(?:সব|একদম)\s+)?(?:ঠিক(?: আছে)?|শুনেছি|শুনতে পেরেছি|বুঝেছি|বুঝতে পেরেছি|আগেরটাই রাখুন|হ্যাঁ আগেরটাই|yes|ok)$|^(?:হ্যাঁ|হ্যা|জি|জ্বি)$/;

function advance(call, roster, text) {
  const rawQuery = canonical(text).replace(/[।.,!?]+$/, '');
  if (/^(?:হ্যালো|হেলো|hello)$/.test(rawQuery)) {
    return call.stage === 'name' ? 'হ্যালো। ' + prompt(call) : prompt(call);
  }
  const content = text.trim().replace(/^(?:হ্যালো|হেলো|hello)[।.,!?\s]+/i, '');
  const query = canonical(content).replace(/[।.,!?]+$/, '');
  if (!query) return 'আপনি কি শুনতে পাচ্ছেন? ' + prompt(call);
  const yes = affirmative.test(query);
  if (call.stage === 'booked') {
    if (yes) {
      call.ended = true;
      return 'ধন্যবাদ। ভালো থাকবেন।';
    }
    const time = /কয়ট|কয়ট|কখন|মিনিট|সময়|সময়|সকাল|দুপুর|বিকেল/.test(query);
    const serial = /সিরি(?:য়|য়|য)াল|নম্বর|নাম্বার/.test(query);
    if (/অন্য সময়|আগে আস|পরে আস|সময়.*বদল/.test(query)) {
      return bookingWords(call) + ' ' + timeWords(call) + ' সময় বদলানোর জন্য ডাক্তারের সঙ্গে কথা বলবেন।';
    }
    if (time !== serial) return time ? timeWords(call) : bookingWords(call);
    return prompt(call);
  }
  if (call.stage === 'confirm' || call.stage === 'resume') {
    if (yes) {
      if (call.stage === 'resume') {
        call.stage = 'confirm';
        return prompt(call);
      }
      const previous = roster.appointments.find((entry) => matches(call, entry));
      call.serial = previous?.serial ?? roster.appointments.length + 1;
      if (!previous) {
        const {serial, name, age, address, phone} = call;
        roster.appointments.push({serial, name, age, address, phone,
          time: appointmentTime(serial), age_text: ageText(age)});
      }
      call.stage = 'booked';
      return prompt(call);
    }
    if (call.stage === 'resume' && /^(না|no|নতুন ঠিকানা)$/.test(query)) {
      call.address = undefined;
      call.stage = 'address';
      return prompt(call);
    }
    if (/ভুল|সংশোধন|বদল|ঠিক কর|হবে/.test(query)) {
      if (/বয়স|বয়স/.test(query)) call.stage = 'age';
      else if (/ঠিকানা/.test(query)) call.stage = 'address';
      else if (/নাম/.test(query)) call.stage = 'name';
      else return 'কোনটা ঠিক করে বলবেন? নাম, বয়স, নাকি ঠিকানা?';
      return prompt(call);
    }
    if (/^(না|no|ঠিক নেই)$/.test(query)) return 'কোনটা ঠিক করে বলবেন? নাম, বয়স, নাকি ঠিকানা?';
    return prompt(call);
  }
  if (yes || /কী বললেন|কি বললেন|কত বললেন|আরেকবার বল|আবার বল|বুঝিনি|শুনিনি|শুনতে পাইনি|শুনতে পাচ্ছি না/.test(query)
      || text.trim().endsWith('?')) return prompt(call);
  if (call.stage === 'name') {
    if (!/\p{L}/u.test(text)) return prompt(call);
    call.name = content.replace(/^(?:(?:শিশুর |বাচ্চার |ওর )?নাম(?: হচ্ছে| হলো)?\s*[:,-]?\s+)/, '');
    call.stage = 'age';
  } else if (call.stage === 'age') {
    const age = ageOf(query);
    if (age === null) return 'বয়সটা মাস বা বছরে আরেকবার বলবেন?';
    call.age = age;
    const previous = roster.appointments.find((entry) => matches(call, entry));
    if (previous) {
      call.stage = 'booked';
      call.serial = previous.serial;
    } else if (call.address) {
      call.stage = 'confirm';
    } else {
      const draft = Object.values(roster.calls).reverse().find((entry) =>
        entry !== call && entry.generation === call.generation && entry.stage === 'confirm' && matches(call, entry));
      call.address = draft?.address;
      call.stage = draft ? 'resume' : 'address';
    }
  } else {
    if (!/\p{L}/u.test(text)) return prompt(call);
    call.address = text.trim();
    call.stage = 'confirm';
  }
  return prompt(call);
}

function sampleRequest(path, payload, demoTime) {
  const handle = () => {
    const data = readData();
    const {clinic, scheduled} = week(demoTime);
    const roster = data.weeks[clinic] ??= {cancelled: false, appointments: [], calls: {}};
    let result;
    if (path === 'doctor') {
      if (payload.change === 'enable' || payload.change === 'disable') {
        const enabled = payload.change === 'enable';
        if (data.enabled !== enabled) data.generation++;
        data.enabled = enabled;
      } else if (payload.change === 'cancel') {
        roster.cancelled = true;
        Object.values(roster.calls).forEach((call) => { call.ended = true; });
      } else if (payload.change === 'restore') {
        roster.cancelled = false;
      }
      result = {clinic, enabled: data.enabled, cancelled: roster.cancelled,
        count: roster.appointments.length, mode: mode(data, roster, scheduled), appointments: roster.appointments};
    } else if (path === 'demo/start') {
      const status = mode(data, roster, scheduled);
      if (status !== 'open') return route(status);
      const phone = callerId(payload.phone || sampleCaller);
      const previous = Object.values(roster.calls).some((call) => call.phone === phone);
      const call_id = crypto.randomUUID();
      const call = roster.calls[call_id] = {phone, generation: data.generation, stage: 'name'};
      result = {route: 'agent', call_id, stage: call.stage,
        message: 'হ্যালো। ' + (previous ? 'এই নম্বর থেকে আগে কল এসেছিল। ' : '') + prompt(call)};
    } else {
      const status = mode(data, roster, scheduled);
      const call = roster.calls[payload.call_id];
      if (!data.enabled || !scheduled || !call || call.generation !== data.generation) {
        return route(!data.enabled || (call && call.generation !== data.generation) ? 'off' : 'scheduled');
      }
      if (status === 'cancelled') return route(status);
      if (call.ended) return {route: 'ended', ended: true, message: 'কল শেষ হয়েছে।'};
      if (payload.action === 'hangup') {
        call.ended = true;
        result = {route: 'ended', ended: true, message: 'কল শেষ হয়েছে।'};
      } else if (status === 'full' && call.stage !== 'booked') {
        return route(status);
      } else {
        const message = advance(call, roster, payload.text);
        result = {route: 'agent', stage: call.stage, ended: Boolean(call.ended), serial: call.serial, message};
      }
    }
    localStorage.setItem(storeKey, JSON.stringify(data));
    return result;
  };
  return navigator.locks ? navigator.locks.request(storeKey, handle) : Promise.resolve().then(handle);
}

function demoAudio(reply) {
  const {route, stage, message, serial, ended} = reply;
  if (route === 'announcement') return 'cancelled';
  if (route === 'doctor') return 'forward';
  if (route === 'ended') return 'ended';
  if (ended) return 'thanks';
  if (message.startsWith('আপনি কি শুনতে পাচ্ছেন?')) return 'silence';
  if (message.startsWith('কোনটা ঠিক করে বলবেন?')) return 'correct';
  if (message.startsWith('বয়সটা মাস বা বছরে')) return 'age';
  if (serial) {
    if (message.startsWith('শুক্রবার')) return 'time-' + serial;
    if (message === bookingWords({serial})) return 'serial-' + serial;
    if (message.includes('সময় বদলানোর জন্য')) return 'reschedule';
    return 'booking-' + serial;
  }
  if (message.startsWith('হ্যালো। এই নম্বর থেকে আগে')) return 'hello-returning';
  if (message.startsWith('হ্যালো।')) return 'hello';
  return stage;
}
