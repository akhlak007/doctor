"""Turn interpreter for the local Bengali call simulator."""

import re
import unicodedata

from booking import EN_DIGITS, valid_age_months

NUMBER_WORDS = (
    'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় '
    'দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ '
    'বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ '
    'ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ '
    'চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ '
    'পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট '
    'ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর '
    'সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি '
    'আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই '
    'নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই '
)
NUMBERS = {word: value for value, word in enumerate(unicodedata.normalize('NFC', NUMBER_WORDS).split())}
NUMBERS.update({'দু': 2, 'এগার': 11, 'বার': 12, 'চোদ্দ': 14, 'পনর': 15, 'ষোল': 16, 'ঊনিশ': 19, 'উনত্রিশ': 29, 'বাহাত্তুর': 72, 'উনচল্লিশ': 39, 'উনপঞ্চাশ': 49, 'উনষাট': 59, 'উনসত্তর': 69, 'উনআশি': 79, 'উননব্বই': 89})
INVALID_NUMBER = float('nan')


def spoken_number(phrase):
    if phrase in NUMBERS:
        return NUMBERS[phrase]
    hundred = re.fullmatch(r'(?P<hundreds>[^ ]+?)? *শ(?:ো|ত)?(?: +(?P<rest>[^ ]+))?', phrase)
    if not hundred:
        return INVALID_NUMBER
    multiplier = NUMBERS.get(hundred['hundreds'], INVALID_NUMBER) if hundred['hundreds'] else 1
    remainder = NUMBERS.get(hundred['rest'], INVALID_NUMBER) if hundred['rest'] else 0
    return multiplier * 100 + remainder if 0 < multiplier < 10 else INVALID_NUMBER


def age_months(text):
    text = unicodedata.normalize('NFC', text).translate(EN_DIGITS).lower()
    text = ' '.join(re.sub(r'[।,!]+', ' ', text).split())
    text = re.sub(r'^(?:(?:জি|জ্বি|আচ্ছা|হ্যাঁ) +)+', '', text)
    text = re.sub(r'^(?:(?:আমার )?(?:বাচ্চার|শিশুর|ছেলের|মেয়ের|ওর|তার) +)?'
                  r'(?:বয়স(?:টা)?|age) +(?:(?:হচ্ছে|হলো|is) +)?', '', text)
    text = re.sub(r' +(?:বয়স(?:টা)?|হবে|হয়েছে|বয়স হয়েছে|old)$', '', text)
    text = text.replace('দেড়', '1.5').replace('আড়াই', '2.5').replace('বৎসর', 'বছর')
    text = re.sub(r'(বছর|years?) (?:আর|ও|and) ', r'\1 ', text)

    def amount(phrase):
        value = phrase.removeprefix('সাড়ে ')
        # Recognizers sometimes output both the spoken number and its digits.
        echo = re.fullmatch(r'(.+) ([0-9]+)', value)
        if echo and value == phrase:
            word, digits = echo.groups()
            spoken = 22 if word == 'বাই' else spoken_number(word)
            if spoken == float(digits):
                return spoken
        parsed = float(value) if re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', value) else spoken_number(value)
        return parsed + (0.5 if value != phrase else 0)

    parts = re.fullmatch(r'(?:(?P<years>.+?) *(?:বছর|years?)(?= |$))?'
                         r'(?: *(?P<months>.+?) *(?:মাস|months?))?', text)
    if parts and (parts['years'] or parts['months']):
        months = (amount(parts['years']) * 12 if parts['years'] else 0)
        months += amount(parts['months']) if parts['months'] else 0
    else:
        months = amount(text) * 12
    return int(months) if months % 1 == 0 and valid_age_months(int(months)) else None


# Match complete replies. A yes inside a question or a qualified statement cannot commit.
YES = r'(?:হ্যাঁ|হ্যা|হাঁ|হা|জি|জ্বি|জী|জ্বী|yes|yep|yeah|yup|hae|ha+a+n?|han|hya|hy[aá]n|ji|jii|jee|jwi)'
AGREEMENT = (
    r'(?:(?:সব(?:ই|গুলো)? |একদম )?(?:ঠিক(?:ই)?(?: আছে)?|সঠিক(?: আছে)?)'
    r'|(?:কোনো |কোন )?ভুল (?:নেই|নাই)|কোনো সমস্যা নেই|ওটাই ঠিক|সব মিলে গেছে|অবশ্যই|সব মিলছে|ঠিকই তো'
    r'|(?:shob |sob |ekdom )?(?:thik(?: (?:ache|ase|achhe))?|tik(?: (?:ache|ase))?)'
    r'|ok(?:ay)?|alright|correct|all correct|everything is correct|all good|no problem)'
)
ACKNOWLEDGEMENT = (
    r'(?:শুনেছি|শুনছি|বুঝেছি|বুঝছি|ধন্যবাদ|শুনতে পেরেছি|বুঝতে পেরেছি|বুঝতে পারছি|শুনতে পাচ্ছি'
    r'|পারছি|পেরেছি|পাইছি|got it|understood)'
)
PROCEED = r'(?:আগেরটাই রাখ(?:ুন|েন)|সিরি(?:য়|য়)াল (?:দিন|দেন|দিয়া দেন|দিয়ে দেন)|বুক (?:করে দিন|করেন|করুন)|বুকিং করুন|লিখে নেন|book it|go ahead)'
NO = re.compile(
    r'(?<!\S)(?:না|নাহ|নাঃ|উঁহু|মিলে নাই|না গো|না ভাই|না আপু|no|nope|nah|na|naa+|ভুল(?: হয়েছে| আছে)?'
    r'|ঠিক নেই|ঠিক না|ঠিক হয়নি|ঠিক নাই|সঠিক না|not correct|not right|incorrect'
    r'|not okay|not ok|(?:thik|tik) (?:na|nai|nei|hoyni)|bhul(?: hoise| hoyeche)?|vul(?: hoise| hoyeche)?)(?!\S)'
)
DOUBT = re.compile(
    r'(?<!\S)(?:কিন্তু|তবে|হয়তো|মনে হয়|নিশ্চিত না|নিশ্চিত নই|হতে পারে|দেখি|একটু দাঁড়ান'
    r'|but|maybe|probably|not sure|i think|wait|kintu|tobe|hoyto|mone hoy|sure na)(?!\S)'
)
FIELD = re.compile(
    r'(?<!\S)(?:(?P<name>নাম(?:টা|টি)?|name|naam|nam)'
    r'|(?P<age>বয়স(?:টা|টি)?|বয়স(?:টা|টি)?|age|boyos|boyosh|boyesh)'
    r'|(?P<address>ঠিকানা(?:টা|টি)?|address|thikana|thikanaa|tikana))(?!\S)'
)
EDIT = re.compile(
    r'ভুল|বদল|ঠিক কর|সংশোধন|সঠিক করা|বলেছিলাম|হবে'
    r'|(?<!\S)(?:wrong|change|correct|fix|update|correction|bhul|vul|bodlao|bodlan|shodhon|hobe)(?!\S)'
)
REPEAT = re.compile(
    r'কী বললেন|কি বললেন|কত বললেন|আরেকবার বল|আবার বল|বুঝিনি|শুনিনি|শুনতে পাইনি'
    r'|শুনতে পাচ্ছি না|শোনা যায়নি|শোনা যায়নি|say that again|repeat|didn.?t hear'
    r'|abar bol|arekbar bol|bujhini|shunini'
)


def reply_words(text):
    text = unicodedata.normalize('NFC', text.casefold())
    return ' '.join(re.sub(r'[।,.:;!?…–—-]+', ' ', text).split())


def confirmation_reply(stage, text, words):
    if REPEAT.search(words) or words in {'অ্যাঁ', 'অ্যা', 'হ্যাঁ বলুন', 'আবার', 'বলুন', 'কি', 'কী', 'huh'}:
        return 'repeat', None
    if '?' in text or '？' in text:
        return 'unclear', None
    # "জি, বুঝেছি" acknowledges playback after booking. It is not a booking approval.
    accepted = AGREEMENT + '|' + PROCEED
    if stage == 'booked':
        accepted += '|' + ACKNOWLEDGEMENT
    # Speech recognition sometimes transcribes the opening "জি" as "সি".
    # Treat it as a filler only when a complete acknowledgement follows.
    prefix = rf'(?:(?:{YES}|সি|আ|অ্যা|অ্যাঁ|হুম) )*' if stage == 'booked' else rf'(?:(?:{YES}|আচ্ছা|হুম) )*'
    if re.fullmatch(rf'(?:{prefix}{YES}|{prefix}(?:{accepted})|{YES} আচ্ছা)', words):
        return 'yes', None
    fields = {match.lastgroup for match in FIELD.finditer(words)}
    denied = bool(NO.search(words))
    editing = bool(EDIT.search(words))
    if stage != 'booked' and (editing or denied):
        if len(fields) == 1:
            return 'correct', fields.pop()
        if fields:
            return 'correct', None
    if DOUBT.search(words):
        return 'unclear', None
    if denied or (stage == 'resume' and words in {'নতুন ঠিকানা', 'new address', 'notun thikana'}):
        return 'no', None
    return 'unclear', None


def interpret(stage, text):
    text = ' '.join(text.strip().split())
    query = text.casefold().strip(' ।,.!?')
    words = reply_words(text)
    if not words:
        return 'silence', None
    intent, field = confirmation_reply(stage, text, words)
    if stage == 'booked':
        unsure = re.search(r'না|নাকি|কি|কী|কত|কয়|কয়|কখন|বল|বুঝি|শুনি|\?|মিনিট|what|when|which|again|repeat|koy|koto|\d', query + text[-1:])
        if intent == 'yes':
            return 'yes', None
        if re.search(r'অন্য (সময়|সময়)|আগে আস|পরে আস|সম(?:য়|য়|য).*বদল|change (?:the )?time|reschedule', query):
            return 'reschedule', None
        asks_time = re.search(r'কয়ট|কয়ট|কখন|মিনিট|বাজ|বেজ|সময়|সময়|সকাল|দুপুর|বিকেল|\btime\b|koytay|koitay|kokhon', query)
        asks_serial = re.search(r'সিরি(?:য়|য়|য)াল|নম্বর|নাম্বার|\bserial\b|\bnumber\b|nombor', query)
        if unsure and bool(asks_time) != bool(asks_serial):
            return ('repeat_time' if asks_time else 'repeat_serial'), None
        if intent in {'repeat', 'no'} or unsure:
            return 'repeat', None
        return 'clarify_booking', None
    if stage == 'confirm':
        if intent == 'unclear':
            return 'clarify_confirmation', None
        return intent, field
    if stage == 'resume':
        if intent != 'unclear':
            return intent, field
        if DOUBT.search(words) or '?' in text or '？' in text:
            return 'unclear', None
    if (query in {'কি', 'কী', 'হ্যালো', 'হ্যাল্লো', 'হেলো', 'hello', 'আবার', 'বলুন', 'হুম', 'জি'}
            or REPEAT.search(words)
            or text.endswith('?')):
        return 'repeat', None
    if stage == 'age':
        age = age_months(query)
        return ('age', age) if age is not None else ('unclear', None)
    if stage == 'name':
        name = re.sub(r'^(?:(?:হ্যালো|হ্যাল্লো|হেলো|hello|জি|জ্বি|আচ্ছা|হ্যাঁ|হুম)(?:[\s,।:]+|$))+',
                      '', text, flags=re.IGNORECASE)
        name = re.sub(r'^(?:(?:আমার বাচ্চার|আমার শিশুর|আমার ছেলের|আমার মেয়ের|বাচ্চার|শিশুর|ওর) )?'
                      r'নাম(?: হচ্ছে| হলো)?\s*[:,-]?\s+', '', name)
        request = r'(?:আমি )?(?:একটা )?সিরি(?:য়|য়|য)াল (?:নিতে চাই|নেব(?:ো)?|চাই|দিন|দেন)[।.!]?'
        if not name or re.fullmatch(request, name) or intent in {'yes', 'no'}:
            return 'repeat', None
        return 'name', name
    if stage in ('address', 'resume') and intent not in {'yes', 'no'}:
        prefixes = r'^(?:(?:আমার |বাচ্চার |শিশুর |ওর )?(?:নাম|ঠিকানা)(?: হচ্ছে| হলো)?\s*[:,-]?\s+|ওর বয়স )'
        return 'address', re.sub(prefixes, '', text)
    return 'unclear', None
