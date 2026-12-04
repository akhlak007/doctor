const EN_DIGITS = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

export function toEnDigits(text) {
  return text.replace(/[০-৯]/g, (ch) => EN_DIGITS[ch]);
}

const NUMBER_WORDS = [
  'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয়',
  'দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ',
  'বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ',
  'ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ',
  'চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ',
  'পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট',
  'ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর',
  'সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি',
  'আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই',
  'নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই',
].join(' ').normalize('NFC').split(' ');
const NUMBERS = new Map(NUMBER_WORDS.map((word, index) => [word, index]));
for (const [word, value] of Object.entries({ 'দু': 2, 'এগার': 11, 'বার': 12, 'চোদ্দ': 14, 'পনর': 15, 'ষোল': 16, 'ঊনিশ': 19, 'উনত্রিশ': 29, 'বাহাত্তুর': 72, 'উনচল্লিশ': 39, 'উনপঞ্চাশ': 49, 'উনষাট': 59, 'উনসত্তর': 69, 'উনআশি': 79, 'উননব্বই': 89 })) {
  NUMBERS.set(word, value);
}

function spokenNumber(phrase) {
  if (NUMBERS.has(phrase)) return NUMBERS.get(phrase);
  const hundred = /^(?<hundreds>[^ ]+?)? *শ(?:ো|ত)?(?: +(?<rest>[^ ]+))?$/.exec(phrase)?.groups;
  if (!hundred) return NaN;
  const multiplier = hundred.hundreds ? NUMBERS.get(hundred.hundreds) : 1;
  const remainder = hundred.rest ? NUMBERS.get(hundred.rest) : 0;
  return multiplier > 0 && multiplier < 10 ? multiplier * 100 + remainder : NaN;
}

export function validAgeMonths(months) {
  return Number.isSafeInteger(months) && months >= 0;
}

export function ageMonths(rawText) {
  let text = toEnDigits(rawText.normalize('NFC')).toLowerCase()
    .replace(/[।,!]+/g, ' ').trim().replace(/\s+/g, ' ')
    .replace(/^(?:(?:জি|জ্বি|আচ্ছা|হ্যাঁ) +)+/, '')
    .replace(/^(?:(?:আমার )?(?:বাচ্চার|শিশুর|ছেলের|মেয়ের|ওর|তার) +)?(?:বয়স(?:টা)?|age) +(?:(?:হচ্ছে|হলো|is) +)?/, '')
    .replace(/ +(?:বয়স(?:টা)?|হবে|হয়েছে|বয়স হয়েছে|old)$/, '');
  text = text.replace(/দেড়/g, '1.5').replace(/আড়াই/g, '2.5')
    .replace(/বৎসর/g, 'বছর').replace(/(বছর|years?) (?:আর|ও|and) /g, '$1 ');
  const amount = (phrase) => {
    const half = phrase.startsWith('সাড়ে ');
    const value = half ? phrase.slice('সাড়ে '.length) : phrase;
    // Speech recognition can produce both the spoken number and its digits.
    const echo = /^(.+) (\d+)$/.exec(value);
    if (echo) {
      const [, word, digits] = echo;
      const spoken = word === 'বাই' ? 22 : spokenNumber(word);
      if (!half && spoken === Number(digits)) return spoken;
    }
    const parsed = /^\d+(?:\.[0-9]+)?$/.test(value) ? Number(value) : spokenNumber(value);
    return Number.isFinite(parsed) ? parsed + (half ? 0.5 : 0) : NaN;
  };
  const age = /^(?:(?<years>.+?) *(?:বছর|years?)(?= |$))?(?: *(?<months>.+?) *(?:মাস|months?))?$/;
  const parts = age.exec(text)?.groups;
  const months = parts && (parts.years || parts.months)
    ? (parts.years ? amount(parts.years) * 12 : 0) + (parts.months ? amount(parts.months) : 0)
    : amount(text) * 12;
  return validAgeMonths(months) ? months : null;
}

const YES = '(?:হ্যাঁ|হ্যা|হাঁ|হা|জি|জ্বি|জী|জ্বী|yes|yep|yeah|yup|hae|ha+a+n?|han|hya|hy[aá]n|ji|jii|jee|jwi)';
const AGREEMENT =
  '(?:(?:সব(?:ই|গুলো)? |একদম )?(?:ঠিক(?:ই)?(?: আছে)?|সঠিক(?: আছে)?)' +
  '|(?:কোনো |কোন )?ভুল (?:নেই|নাই)|কোনো সমস্যা নেই|ওটাই ঠিক|সব মিলে গেছে|অবশ্যই|সব মিলছে|ঠিকই তো' +
  '|(?:shob |sob |ekdom )?(?:thik(?: (?:ache|ase|achhe))?|tik(?: (?:ache|ase))?)' +
  '|ok(?:ay)?|alright|correct|all correct|everything is correct|all good|no problem)';
const ACKNOWLEDGEMENT = '(?:শুনেছি|শুনছি|বুঝেছি|বুঝছি|ধন্যবাদ|শুনতে পেরেছি|বুঝতে পেরেছি|বুঝতে পারছি|শুনতে পাচ্ছি|পারছি|পেরেছি|পাইছি|got it|understood)';
const PROCEED = '(?:আগেরটাই রাখ(?:ুন|েন)|সিরি(?:য়|য়)াল (?:দিন|দেন|দিয়া দেন|দিয়ে দেন)|বুক (?:করে দিন|করেন|করুন)|বুকিং করুন|লিখে নেন|book it|go ahead)';

const NO = /(?:^|\s)(?:না|নাহ|নাঃ|উঁহু|মিলে নাই|না গো|না ভাই|না আপু|no|nope|nah|na|naa+|ভুল(?: হয়েছে| আছে)?|ঠিক নেই|ঠিক না|ঠিক হয়নি|ঠিক নাই|সঠিক না|not correct|not right|incorrect|not okay|not ok|(?:thik|tik) (?:na|nai|nei|hoyni)|bhul(?: hoise| hoyeche)?|vul(?: hoise| hoyeche)?)(?=$|\s)/;
const DOUBT = /(?:^|\s)(?:কিন্তু|তবে|হয়তো|মনে হয়|নিশ্চিত না|নিশ্চিত নই|হতে পারে|দেখি|একটু দাঁড়ান|but|maybe|probably|not sure|i think|wait|kintu|tobe|hoyto|mone hoy|sure na)(?=$|\s)/;
const FIELD = /(?:^|\s)(?:(?<name>নাম(?:টা|টি)?|name|naam|nam)|(?<age>বয়স(?:টা|টি)?|বয়স(?:টা|টি)?|age|boyos|boyosh|boyesh)|(?<address>ঠিকানা(?:টা|টি)?|address|thikana|thikanaa|tikana))(?=$|\s)/g;
const EDIT = /ভুল|বদল|ঠিক কর|সংশোধন|সঠিক করা|বলেছিলাম|হবে|(?:^|\s)(?:wrong|change|correct|fix|update|correction|bhul|vul|bodlao|bodlan|shodhon|hobe)(?=$|\s)/;
const REPEAT = /কী বললেন|কি বললেন|কত বললেন|আরেকবার বল|আবার বল|বুঝিনি|শুনিনি|শুনতে পাইনি|শুনতে পাচ্ছি না|শোনা যায়নি|শোনা যায়নি|say that again|repeat|didn.?t hear|abar bol|arekbar bol|bujhini|shunini/;

function replyWords(text) {
  const normalized = text.toLowerCase().normalize('NFC');
  return normalized.replace(/[।,.:;!?…–—-]+/g, ' ').trim().split(/\s+/).filter(Boolean).join(' ');
}

function confirmationReply(stage, text, words) {
  if (REPEAT.test(words) || ['অ্যাঁ', 'অ্যা', 'হ্যাঁ বলুন', 'আবার', 'বলুন', 'কি', 'কী', 'huh'].includes(words)) {
    return ['repeat', null];
  }
  if (text.includes('?') || text.includes('？')) return ['unclear', null];

  const accepted = stage === 'booked'
    ? `${AGREEMENT}|${PROCEED}|${ACKNOWLEDGEMENT}`
    : `${AGREEMENT}|${PROCEED}`;
  // Only allow speech-recognition fillers when a complete acknowledgement follows.
  const prefix = stage === 'booked' ? `(?:(?:${YES}|সি|আ|অ্যা|অ্যাঁ|হুম) )*` : `(?:(?:${YES}|আচ্ছা|হুম) )*`;
  const fullYesRe = new RegExp(`^(?:${prefix}(?:${YES}|${accepted})|${YES} আচ্ছা)$`);
  if (fullYesRe.test(words)) return ['yes', null];

  const fields = new Set();
  for (const match of words.matchAll(FIELD)) {
    if (match.groups?.name) fields.add('name');
    else if (match.groups?.age) fields.add('age');
    else if (match.groups?.address) fields.add('address');
  }
  const denied = NO.test(words);
  const editing = EDIT.test(words);
  if (stage !== 'booked' && (editing || denied)) {
    if (fields.size === 1) return ['correct', fields.values().next().value];
    if (fields.size > 1) return ['correct', null];
  }
  if (DOUBT.test(words)) return ['unclear', null];
  if (denied || (stage === 'resume' && new Set(['নতুন ঠিকানা', 'new address', 'notun thikana']).has(words))) {
    return ['no', null];
  }
  return ['unclear', null];
}

export function interpret(stage, rawText) {
  const text = String(rawText ?? '').trim().split(/\s+/).filter(Boolean).join(' ');
  const query = text.toLowerCase().replace(/^[ ।,.!?]+|[ ।,.!?]+$/g, '');
  const words = replyWords(text);
  if (!words) return ['silence', null];

  const [intent, field] = confirmationReply(stage, text, words);
  if (stage === 'booked') {
    const unsure = /না|নাকি|কি|কী|কত|কয়|কয়|কখন|বল|বুঝি|শুনি|\?|মিনিট|what|when|which|again|repeat|koy|koto|\d/.test(query + text.slice(-1));
    if (intent === 'yes') return ['yes', null];
    if (/অন্য (সময়|সময়)|আগে আস|পরে আস|সম(?:য়|য়|য).*বদল|change (?:the )?time|reschedule/.test(query)) {
      return ['reschedule', null];
    }
    const asksTime = /কয়ট|কয়ট|কখন|মিনিট|বাজ|বেজ|সময়|সময়|সকাল|দুপুর|বিকেল|\btime\b|koytay|koitay|kokhon/.test(query);
    const asksSerial = /সিরি(?:য়|য়|য)াল|নম্বর|নাম্বার|\bserial\b|\bnumber\b|nombor/.test(query);
    if (unsure && Boolean(asksTime) !== Boolean(asksSerial)) {
      return [asksTime ? 'repeat_time' : 'repeat_serial', null];
    }
    if (intent === 'repeat' || intent === 'no' || unsure) return ['repeat', null];
    return ['clarify_booking', null];
  }

  if (stage === 'confirm') {
    if (intent === 'unclear') return ['clarify_confirmation', null];
    return [intent, field];
  }

  if (stage === 'resume') {
    if (intent !== 'unclear') return [intent, field];
    if (DOUBT.test(words) || text.includes('?') || text.includes('？')) {
      return ['unclear', null];
    }
  }

  if (
    new Set(['কি', 'কী', 'হ্যালো', 'হ্যাল্লো', 'হেলো', 'hello', 'আবার', 'বলুন', 'হুম', 'জি']).has(query) ||
    REPEAT.test(words) ||
    text.endsWith('?')
  ) {
    return ['repeat', null];
  }

  if (stage === 'age') {
    const age = ageMonths(query);
    return age !== null ? ['age', age] : ['unclear', null];
  }

  if (stage === 'name') {
    const name = text.replace(/^(?:(?:হ্যালো|হ্যাল্লো|হেলো|hello|জি|জ্বি|আচ্ছা|হ্যাঁ|হুম)(?:[\s,।:]+|$))+/iu, '')
      .replace(/^(?:(?:আমার বাচ্চার|আমার শিশুর|আমার ছেলের|আমার মেয়ের|বাচ্চার|শিশুর|ওর) )?নাম(?: হচ্ছে| হলো)?\s*[:,-]?\s+/u, '');
    const request = /^(?:আমি )?(?:একটা )?সিরি(?:য়|য়|য)াল (?:নিতে চাই|নেব(?:ো)?|চাই|দিন|দেন)[।.!]?$/u;
    return !name || request.test(name) || intent === 'yes' || intent === 'no'
      ? ['repeat', null] : ['name', name];
  }
  if ((stage === 'address' || stage === 'resume') && intent !== 'yes' && intent !== 'no') {
    const stripped = text.replace(
      /^(?:(?:আমার |বাচ্চার |শিশুর |ওর )?(?:নাম|ঠিকানা)(?: হচ্ছে| হলো)?\s*[:,-]?\s+|ওর বয়স )/,
      '',
    );
    return ['address', stripped];
  }

  return ['unclear', null];
}
