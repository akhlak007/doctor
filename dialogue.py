"""Turn interpreter for the local Bengali call simulator."""

import re

from booking import EN_DIGITS

NUMBERS = {
    'শূন্য': 0, 'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6,
    'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'নয়': 9, 'দশ': 10, 'এগারো': 11,
    'এগার': 11, 'বারো': 12, 'তেরো': 13, 'চৌদ্দ': 14, 'পনেরো': 15, 'ষোল': 16,
    'ষোলো': 16, 'সতেরো': 17, 'আঠারো': 18, 'বিশ': 20, 'চব্বিশ': 24,
}


def age_months(text):
    text = text.translate(EN_DIGITS).lower()
    for phrase, count in {'দেড়': '1.5', 'দেড়': '1.5', 'আড়াই': '2.5', 'আড়াই': '2.5'}.items():
        text = text.replace(phrase, count)

    def number(value):
        if re.fullmatch(r'\d{1,3}(?:\.5)?', value):
            return float(value)
        return NUMBERS.get(value)

    total = 0
    found = False
    for value, unit in re.findall(r'(\S+?)\s*(বছর|মাস|years?|months?)(?=\s|$|[।,.])', text):
        amount = number(value)
        if amount is None:
            return None
        found = True
        total += amount * (12 if unit.startswith(('বছর', 'year')) else 1)
    if found:
        return int(total) if int(total) == total else None
    value = number(text.strip(' ।,.'))
    return int(value * 12) if value is not None else None


def interpret(stage, text):
    text = ' '.join(text.strip().split())
    query = text.casefold().strip(' ।,.!?')
    if not query:
        return 'silence', None
    affirmative = query in {
        'হ্যাঁ', 'হ্যা', 'জি', 'জ্বি', 'ঠিক', 'ঠিক আছে', 'হুম', 'হ্যাঁ ঠিক আছে',
        'জি ঠিক আছে', 'শুনতে পেরেছি', 'বুঝতে পেরেছি', 'বুঝেছি', 'হ্যাঁ শুনেছি',
        'সব ঠিক আছে', 'ঠিকই আছে', 'হ্যাঁ আগেরটাই', 'আগেরটাই রাখুন', 'yes', 'ok',
    }
    affirmative = affirmative or bool(re.fullmatch(
        r'(?:হ্যাঁ|হ্যা|জি|জ্বি)\s+(?:(?:সব|একদম)\s+)?(?:ঠিক আছে|শুনেছি|বুঝেছি|শুনতে পেরেছি)',
        query,
    ))
    correction = re.search(r'ভুল|বদল|ঠিক কর|সংশোধন|হবে|বলেছিলাম', query)
    if stage == 'booked':
        unsure = re.search(r'না|নাকি|কি|কী|কত|কয়|কয়|কখন|বল|বুঝি|শুনি|\?|মিনিট|\d', text)
        if affirmative:
            return 'yes', None
        if re.search(r'অন্য (সময়|সময়)|আগে আস|পরে আস|সম(?:য়|য়|য).*বদল', query):
            return 'reschedule', None
        asks_time = re.search(r'কয়ট|কয়ট|কখন|মিনিট|বাজ|বেজ|সময়|সময়|সকাল|দুপুর|বিকেল', query)
        asks_serial = re.search(r'সিরি(?:য়|য়|য)াল|নম্বর|নাম্বার', query)
        if unsure and bool(asks_time) != bool(asks_serial):
            return ('repeat_time' if asks_time else 'repeat_serial'), None
        return 'repeat', None
    if stage in ('confirm', 'resume'):
        if affirmative:
            return 'yes', None
        if correction:
            for word, field in (('নাম', 'name'), ('বয়স', 'age'), ('বয়স', 'age'), ('ঠিকানা', 'address')):
                if word in query:
                    return 'correct', field
        if query in {'না', 'ভুল', 'ঠিক নেই', 'না ঠিক নেই', 'no', 'নতুন ঠিকানা'}:
            return 'no', None
    if (query in {'কি', 'কী', 'হ্যালো', 'হ্যাল্লো', 'hello', 'আবার', 'বলুন', 'হুম', 'জি'}
            or re.search(r'কী বললেন|কি বললেন|কত বললেন|আরেকবার বল|আবার বল|বুঝিনি|শুনিনি|শুনতে পাইনি|শুনতে পাচ্ছি না|শোনা যায়নি|শোনা যায়নি', query)
            or text.endswith('?')):
        return 'repeat', None
    if stage == 'age':
        age = age_months(query)
        return ('age', age) if age is not None else ('unclear', None)
    if stage in ('name', 'address', 'resume') and not affirmative:
        field = 'name' if stage == 'name' else 'address'
        prefixes = r'^(?:(?:আমার |বাচ্চার |শিশুর |ওর )?(?:নাম|ঠিকানা)(?: হচ্ছে| হলো)?\s*[:,-]?\s+|ওর বয়স )'
        return field, re.sub(prefixes, '', text)
    return 'unclear', None
