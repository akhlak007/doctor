import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { Booking, slot } from '../src/booking.js';
import { interpret } from '../src/dialogue.js';
import worker from '../src/index.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const bookingTime = Date.parse('2026-12-03T19:00:00+06:00');
const doctorKey = 'local-test-doctor-key-000000';
const voiceKey = 'local-test-voice-key-0000000';

function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(schema);

  function prepare(query, args = []) {
    const stmt = sqlite.prepare(query);
    return {
      bind: (...values) => prepare(query, values),
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => stmt.run(...args),
      execute: () => /^SELECT /i.test(query) ? { results: stmt.all(...args) } : stmt.run(...args),
    };
  }

  return {
    sqlite, prepare,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function request(path, token = doctorKey) {
  return new Request('https://clinic.test' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'CF-Connecting-IP': '192.0.2.1' },
    body: '{}',
  });
}

test('dashboard and demo share the browser rate limit before checking the key', async () => {
  let attempts = 0;
  const env = {
    DEMO_MODE: 'true', CHAMBER_DOCTOR_KEY: doctorKey,
    DASHBOARD_RATE_LIMIT: { async limit({ key }) {
      assert.equal(key, '192.0.2.1');
      return { success: ++attempts < 2 };
    } },
  };
  assert.equal((await worker.fetch(request('/api/doctor', 'wrong'), env)).status, 401);
  const limited = await worker.fetch(request('/api/demo/start'), env);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
});

test('voice and demo routes must run on separate Workers and production keys must be strong', async () => {
  const config = { CHAMBER_DOCTOR_KEY: doctorKey, CHAMBER_VOICE_KEY: voiceKey };
  assert.equal((await worker.fetch(request('/api/voice/start', voiceKey), { ...config, DEMO_MODE: 'true' })).status, 404);
  assert.equal((await worker.fetch(request('/api/demo/start'), config)).status, 404);
  assert.equal((await worker.fetch(request('/api/doctor', 'short'), { ...config, CHAMBER_DOCTOR_KEY: 'short' })).status, 503);
  assert.equal((await worker.fetch(request('/api/doctor'), { ...config, CHAMBER_VOICE_KEY: doctorKey })).status, 503);
});

test('55 existing bookings and 6 parallel confirmations allocate only 5 distinct times', async (t) => {
  const db = database(t);
  const booking = new Booking(db);
  const { clinic } = await booking.dashboard(bookingTime, 'enable');
  const insert = db.sqlite.prepare('INSERT INTO appointments VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (let serial = 1; serial <= 55; serial++) {
    insert.run(clinic, serial, '+8801700000010', 'নাম', 'নাম ' + serial, 24, 'ঢাকা');
  }
  const callIds = await Promise.all(Array.from({ length: 6 }, async (_, i) => {
    const { call_id } = await booking.start(bookingTime, '0170000000' + (i + 1));
    await booking.turn(bookingTime, call_id, 'name', 'মায়া ' + i);
    await booking.turn(bookingTime, call_id, 'age', 24);
    await booking.turn(bookingTime, call_id, 'address', 'ঢাকা');
    return call_id;
  }));
  const replies = await Promise.all(callIds.map((id) => booking.turn(bookingTime, id, 'yes')));
  const confirmed = replies.filter((reply) => reply.serial).sort((a, b) => a.serial - b.serial);
  assert.deepEqual(confirmed.map((reply) => reply.serial), [56, 57, 58, 59, 60]);
  assert.deepEqual(confirmed.map((reply) => reply.time), ['বিকেল ৩:৫৫', 'বিকেল ৪:০২', 'বিকেল ৪:০৯', 'বিকেল ৪:১৬', 'বিকেল ৪:২৩']);
  assert.ok(confirmed.every((reply) => reply.time === slot(reply.serial)));
  const unbooked = replies.find((reply) => !reply.serial);
  assert.equal(unbooked.reason, 'full');
  assert.equal(unbooked.time, undefined);
  assert.doesNotMatch(unbooked.message, /আসবেন/);
  assert.equal((await booking.dashboard(bookingTime)).count, 60);
});

test('unambiguous Bengali replies advance and vague replies cannot confirm a booking', () => {
  const expected = new Map([
    ['আচ্ছা', 'clarify_confirmation'], ['হুম', 'clarify_confirmation'],
    ['জি না', 'no'], ['উঁহু', 'no'], ['হ্যাঁ কিন্তু নামটা ভুল', 'correct'],
    ['হুম, বুক করুন', 'yes'], ['জি, সিরিয়াল দিয়া দেন', 'yes'],
  ]);
  for (const [words, action] of expected) assert.equal(interpret('confirm', words)[0], action, words);
});

test('retention requires explicit activation and keeps records on the cutoff date', async (t) => {
  const db = database(t);
  const insert = db.sqlite.prepare('INSERT INTO calls (id, clinic, phone, generation, stage) VALUES (?, ?, ?, 0, ?)');
  insert.run('old', '2026-11-19', '+8801700000001', 'name');
  insert.run('keep', '2026-11-20', '+8801700000002', 'name');
  const env = { DB: db, CALL_RETENTION_DAYS: '14', APPOINTMENT_RETENTION_DAYS: '56' };
  const event = { scheduledTime: Date.parse('2026-12-03T20:00:00Z') };
  await worker.scheduled(event, env);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM calls').get().count, 2);
  await worker.scheduled(event, { ...env, RETENTION_ENABLED: 'true' });
  assert.deepEqual(db.sqlite.prepare('SELECT id FROM calls').all().map((row) => row.id), ['keep']);
});

test('demo speech uses the Bengali voice without writing personal audio to D1', async (t) => {
  const tts = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /OHhJ32z5ulznaiTfV1cI\/stream$/);
    assert.equal(JSON.parse(options.body).text, 'নাম নমুনা।');
    return new Response(new Uint8Array([1, 2, 3]));
  });
  const speech = new Request('https://clinic.test/api/demo/tts', {
    method: 'POST', headers: { Authorization: 'Bearer ' + doctorKey },
    body: JSON.stringify({ text: 'নাম নমুনা।' }),
  });
  const response = await worker.fetch(speech, {
    DEMO_MODE: 'true', CHAMBER_DOCTOR_KEY: doctorKey, ELEVENLABS_API_KEY: 'test-only',
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
  assert.equal(tts.mock.callCount(), 1);
});

test('spoken age, readback, confirmation and replay keep the same spoken booking', async (t) => {
  const booking = new Booking(database(t));
  await booking.dashboard(bookingTime, 'enable');
  const start = await booking.start(bookingTime, '01700000003');
  const say = (text) => booking.turn(bookingTime, start.call_id, 'utterance', text, interpret);
  assert.match(start.message, /^হ্যালো। আপনি সিরিয়াল নেওয়ার জন্য কল করেছেন।/);

  for (const [text, months] of [
    ['জি, ওর বয়স সাড়ে তিন বছর', 42],
    ['আমার বাচ্চার বয়স তিন', 36],
    ['বয়স ১৮ মাস', 18],
    ['দুই বছর ছয় মাস', 30],
    ['দেড় বছর', 18],
    ['দুই বছর না তিন বছর', null],
    ['১২ বা ১৩ মাস', null],
    ['২২', 264],
    ['বাইশ বছর', 264],
    ['বাই ২২ বছর', 264],
    ['বাইশ ২৩ বছর', null],
    ['১২১ বছর', 1452],
    ['একান্ন বছর', 612],
    ['সাতচল্লিশ মাস', 47],
    ['একশো দশ বছর', 1320],
    ['দুই বছর আর সাত মাস', 31],
    ['-২ মাস', null],
  ]) {
    assert.deepEqual(interpret('age', text), months === null ? ['unclear', null] : ['age', months], text);
  }

  await say('আমার বাচ্চার নাম মায়া');
  const tryAge = await say('তিন না চার');
  assert.equal(tryAge.stage, 'age');
  assert.match(tryAge.message, /কত বছর বা কত মাস/);
  assert.equal((await say('বাই ২২ বছর')).stage, 'address');
  const readback = await say('ঠিকানা মিরপুর');
  assert.equal(readback.stage, 'confirm');
  assert.equal(readback.message, 'নাম মায়া। বয়স ২২ বছর। ঠিকানা মিরপুর। ঠিক বলেছি?');
  const result = await say('কোনো ভুল নাই');
  assert.equal(result.serial, 1);
  assert.match(result.message, /আপনার সিরিয়াল ১ নম্বর। শুক্রবার সকাল ৯ বেজে ৩০ মিনিটে আসবেন।/);
  assert.equal((await say('অ্যাঁ?')).message, result.message);
  assert.equal((await say('জি, বুঝছি')).ended, true);
});

test('readback and booking play their exact audio and never fall back to the screen clip', async () => {
  const clientCode = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const voiceCode = readFileSync(new URL('../public/voice-turns.js', import.meta.url), 'utf8');
  const played = [];
  const spoken = [];
  const requested = [];
  const context = {
    AbortController, URL, setTimeout, clearTimeout,
    Audio: class {
      play() { played.push(this.src); return Promise.resolve(); }
      pause() {}
    },
    SpeechSynthesisUtterance: class {
      constructor(text) { this.text = text; }
    },
    window: {
      speechSynthesis: {
        getVoices: () => [{ lang: 'bn-BD' }],
        cancel() {},
        speak(sentence) { spoken.push(sentence.text); sentence.onend(); },
      },
    },
  };
  const voice = runInNewContext(`${voiceCode}
    ${clientCode.slice(clientCode.indexOf('const recordedPrompts'), clientCode.indexOf('function simulatedThursday'))}
    new VoiceTurns(() => {}, () => {}, () => {}, async (text) => {
      requested.push(text);
      return text.startsWith('নাম') ? 'blob:readback' : null;
    });`, { ...context, requested });
  const readback = 'নাম মায়া। বয়স ৩ বছর। ঠিকানা মিরপুর। ঠিক বলেছি?';
  voice.speak({ route: 'agent', stage: 'confirm', message: readback }, true);
  await new Promise(setImmediate);
  assert.deepEqual(played, ['blob:readback']);
  voice.audio.onended();

  const booked = 'আপনার সিরিয়াল ১ নম্বর। শুক্রবার সকাল ৯ বেজে ৩০ মিনিটে আসবেন।';
  voice.speak({ route: 'agent', stage: 'booked', serial: 1, message: booked }, true);
  await new Promise(setImmediate);
  assert.deepEqual(requested, [readback, 'আপনার সিরিয়াল এক নম্বর। শুক্রবার সকাল সাড়ে নয়টায় আসবেন।']);
  assert.deepEqual(spoken, [requested[1]]);
  assert.deepEqual(played, ['blob:readback']);
});

test('the microphone waits for the greeting, and local speech handles consecutive failed cloud turns', async () => {
  const clientCode = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const voiceCode = readFileSync(new URL('../public/voice-turns.js', import.meta.url), 'utf8');
  const played = [];
  const spoken = [];
  let cloudRequests = 0;
  let micStarts = 0;
  const voice = runInNewContext(`${voiceCode}
    ${clientCode.slice(clientCode.indexOf('const recordedPrompts'), clientCode.indexOf('function simulatedThursday'))}
    new VoiceTurns(() => {}, () => {}, () => {}, cloud, local);`, {
    AbortController, URL, setTimeout, clearTimeout, window: {},
    Audio: class {
      play() { played.push(this.src); return Promise.resolve(); }
      pause() {}
    },
    cloud: async () => { cloudRequests++; return null; },
    local: async (message) => {
      spoken.push(message);
      return URL.createObjectURL(new Blob(['audio']));
    },
  });

  voice.autoListen = true;
  const listen = voice.listen.bind(voice);
  voice.listen = () => {
    if (!voice.cancelAudio) micStarts++;
    else listen(); // Pressing the microphone button during playback also leaves the greeting running.
  };
  const greeting = 'হ্যালো। আপনি সিরিয়াল নেওয়ার জন্য কল করেছেন। আপনার বাচ্চার পুরো নাম বলবেন?';
  voice.speak({ call_id: 'demo', route: 'agent', stage: 'name', message: greeting }, true);
  assert.equal(played[0], '/hello-full.mp3?v=4');
  const deployedAudio = readFileSync(new URL('../public/hello-full.mp3', import.meta.url));
  assert.ok(deployedAudio.length > 0);
  assert.deepEqual(deployedAudio, readFileSync(new URL('../../static/voice/hello-full.mp3', import.meta.url)));
  assert.equal(micStarts, 0);
  voice.listen();
  assert.equal(micStarts, 0);
  assert.ok(voice.cancelAudio);
  voice.audio.onended();
  assert.equal(micStarts, 1);

  const readback = 'নাম মায়া। বয়স ২২ বছর। ঠিকানা মিরপুর। ঠিক বলেছি?';
  voice.speak({ stage: 'confirm', message: readback }, true);
  await new Promise(setImmediate);
  assert.match(played.at(-1), /^blob:/);
  assert.deepEqual(spoken, [readback]);
  voice.audio.onended();

  const booking = 'আপনার সিরিয়াল ১ নম্বর। শুক্রবার সকাল ৯ বেজে ৩০ মিনিটে আসবেন।';
  voice.speak({ stage: 'booked', serial: 1, message: booking }, true);
  await new Promise(setImmediate);
  assert.equal(cloudRequests, 1);
  assert.match(spoken.at(-1), /এক নম্বর। শুক্রবার সকাল সাড়ে নয়টায়/);
  assert.match(played.at(-1), /^blob:/);
  voice.audio.onended();
});
