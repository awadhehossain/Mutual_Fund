"""Language detection, fixed bilingual phrases, tokenizing and Bangla-to-English term expansion."""
import re
import unicodedata

BANGLA = re.compile(r"[\u0980-\u09FF]")

PHRASES = {
    "cant_determine": {
        "en": "I can't determine that from the available documents.",
        "bn": "উপলব্ধ নথি থেকে আমি এটি নির্ধারণ করতে পারছি না।",
    },
    "disclaimer": {
        "en": "Educational information only, not financial advice. FundBridge figures are simulated or sample data.",
        "bn": "শুধু শিক্ষামূলক তথ্য, আর্থিক পরামর্শ নয়। FundBridge-এর সংখ্যাগুলো সিমুলেটেড বা নমুনা (sample) তথ্য।",
    },
    "needed": {
        "en": "To answer, I would need a FundBridge document or data that covers: {topics}.",
        "bn": "উত্তর দিতে এমন একটি FundBridge নথি বা তথ্য লাগবে যেখানে আছে: {topics}।",
    },
    "from_english_doc": {
        "en": "",
        "bn": "(নথিটি ইংরেজিতে, তাই উদ্ধৃতিগুলো ইংরেজিতে দেওয়া হলো)",
    },
    "refuse_advice": {
        "en": "I can't tell you whether to buy, sell, hold or contribute, predict returns, or judge whether a campaign is genuine. "
        "I can explain how something works, what its documents disclose, or how two funds compare on the same metric and period.",
        "bn": "কোনো ফান্ড বা ক্যাম্পেইনে কিনবেন, বিক্রি করবেন, রাখবেন বা অর্থ দেবেন কি না, রিটার্ন কত হবে, বা কোনো ক্যাম্পেইন সত্যি কি না, "
        "এসব আমি বলতে পারি না। আমি বুঝিয়ে বলতে পারি কোনো কিছু কীভাবে কাজ করে, নথিতে কী ঝুঁকি বলা আছে, বা একই সময় ও একই মাপে দুটি ফান্ড কীভাবে আলাদা।",
    },
    "short": {"en": "Short answer", "bn": "সংক্ষেপে"},
    "explanation": {"en": "Explanation", "bn": "ব্যাখ্যা"},
    "sources": {"en": "Sources and data dates", "bn": "উৎস ও তথ্যের তারিখ"},
}


def detect_language(text: str) -> str:
    """'bn' when Bangla script makes up a good share of the question (vowel signs count too), else 'en'."""
    bangla = len(BANGLA.findall(text))
    latin = sum(1 for c in text if c.isascii() and c.isalpha())
    if bangla == 0:
        return "en"
    return "bn" if bangla / (bangla + latin) >= 0.25 else "en"


def phrase(key: str, lang: str, **kw) -> str:
    return PHRASES[key][lang if lang in ("en", "bn") else "en"].format(**kw)


STOPWORDS = set(
    """a an the and or but if of to in on at by for with from as is are was were be been being this that these those it its
    what which who whom whose when where why how do does did can could should would will shall may might must about into
    than then there their them they you your yours i me my we our us he she his her not no yes so such any all some each
    tell explain please give show me much many more most per also just only very say says said mean means""".split()
)
BN_STOP = set("কি কী কত কেন কোন কোনো কিভাবে কীভাবে এবং ও বা যে এই সেই এর আর তা তার এটা এটি কে হয় হবে আছে ছিল থেকে জন্য দিয়ে নিয়ে বলুন বলো আমাকে আমার".split())

# Bangla (and common Banglish) words mapped to the English terms used in FundBridge documents, so a Bangla
# question can still find an English passage with plain keyword search.
BN_TO_EN = {
    "নিট সম্পদ মূল্য": ["nav", "net", "asset", "value"],
    "এনএভি": ["nav"],
    "ন্যাভ": ["nav"],
    "ঝুঁকি": ["risk", "risks"],
    "ঝুকি": ["risk", "risks"],
    "ফি": ["fee", "fees"],
    "খরচ": ["expense", "cost", "fees"],
    "ব্যয়": ["expense"],
    "এক্সপেন্স": ["expense"],
    "রেশিও": ["ratio"],
    "লভ্যাংশ": ["dividend"],
    "ডিভিডেন্ড": ["dividend"],
    "উদ্দেশ্য": ["objective"],
    "লক্ষ্য": ["target", "objective"],
    "লক্ষ্যমাত্রা": ["target"],
    "তহবিল": ["fund", "funds"],
    "ফান্ড": ["fund"],
    "টাকা": ["money", "tk", "funds"],
    "ব্যবহার": ["use", "used"],
    "রিটার্ন": ["return", "returns"],
    "মুনাফা": ["return", "profit"],
    "লাভ": ["return", "profit", "gain"],
    "ক্যাম্পেইন": ["campaign"],
    "প্রকল্প": ["project"],
    "সৌর": ["solar"],
    "সোলার": ["solar"],
    "শেষ তারিখ": ["deadline"],
    "সময়সীমা": ["deadline"],
    "বিলম্ব": ["delay", "delayed"],
    "ক্ষতি": ["loss", "lost", "lose"],
    "পরিশোধ": ["repay", "repayment"],
    "ইউনিট": ["unit", "units"],
    "বাজার মূল্য": ["market", "price"],
    "মূল্য": ["price", "value"],
    "সম্পদ": ["asset", "assets"],
    "ব্যবস্থাপক": ["manager"],
    "পোর্টফোলিও": ["portfolio"],
    "বৈচিত্র্য": ["diversification"],
    "উদ্যোক্তা": ["organizer"],
    "আয়োজক": ["organizer"],
    "কৃষক": ["farmers", "farmer"],
    "সেচ": ["irrigation"],
    "পাম্প": ["pump", "pumps"],
    "কারখানা": ["factory"],
    "প্যানেল": ["panels"],
    "তারিখ": ["date"],
    "সব বা কিছুই না": ["all-or-nothing"],
}

WORD = re.compile(r"[a-z0-9]+(?:[-'][a-z0-9]+)*|[\u0980-\u09FF]+")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text).lower().replace("\u2019", "'")
    return re.sub(r"'s\b", "", text)  # "fund's" -> "fund"


def _stem(w: str) -> str:
    """Very light English stemming so "risks" finds "risk", "fees" finds "fee" and "funded" finds "fund"."""
    if len(w) > 4 and w.endswith("sses"):
        return w[:-2]
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 5 and w.endswith("ing"):
        return w[:-3]
    if len(w) > 5 and w.endswith("ed"):
        return w[:-2]
    if len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")):
        return w[:-1]
    return w


def tokens(text: str, keep_stop: bool = False) -> list[str]:
    out = []
    for w in WORD.findall(normalize(text)):
        if not keep_stop and (w in STOPWORDS or w in BN_STOP):
            continue
        out.append(_stem(w) if w.isascii() else w)
    return out


# English words people use in questions, mapped to the words documents tend to use.
EN_SYN = {
    "money": ["fund", "funds", "tk", "amount"],
    "spend": ["use", "used", "fund"],
    "spent": ["use", "used", "fund"],
    "used": ["use"],
    "cost": ["fee", "expense", "cost"],
    "charge": ["fee", "expense"],
    "fee": ["fee", "expense", "cost"],
    "profit": ["return", "profit", "gain"],
    "earn": ["return", "profit"],
    "repaid": ["repay", "repayment", "return"],
    "payback": ["repay", "repayment", "return"],
    "danger": ["risk"],
    "downside": ["risk", "loss"],
    "lose": ["loss", "lost", "lose"],
    "end": ["deadline", "end"],
    "close": ["deadline", "close"],
    "goal": ["target", "objective"],
    "aim": ["objective", "target"],
    "purpose": ["objective", "project"],
    "about": ["summary", "project"],
    "solar": ["solar", "panel"],
    "contributor": ["contribution", "contributor", "investor", "backer"],
    "contributors": ["contribution", "contributor", "investor", "backer"],
    "repay": ["repay", "repayment", "return"],
    "repaid": ["repay", "repayment", "return"],
    "paid": ["paid", "pay", "return", "declared"],
    "pay": ["paid", "pay", "declared", "payout"],
    "load": ["load", "fee"],
    "risky": ["risk"],
    "fees": ["fee", "expense", "cost"],
    "costs": ["fee", "expense", "cost"],
}

# Words too common in FundBridge documents to show that a passage answers the question.
GENERIC = {"fund", "campaign", "project", "document", "sample", "fundbridge", "tk", "invest", "investor", "proposal", "student", "doc", "page", "thi"}


def query_groups(question: str) -> list[set[str]]:
    """One group per idea in the question: the word itself plus words that mean the same in documents.
    Bangla financial words become groups of their English equivalents."""
    q = normalize(question)
    groups: list[set[str]] = []
    for raw in WORD.findall(q):
        if not raw.isascii() or raw in STOPWORDS:
            continue  # Bangla words are handled below through BN_TO_EN
        t = _stem(raw)
        groups.append({t, *(_stem(x) for x in EN_SYN.get(raw, EN_SYN.get(t, [])))})
    for bn, en in BN_TO_EN.items():
        if bn in q:
            groups.append({_stem(e) for e in en})
    merged: list[set[str]] = []
    for g in groups:
        if not any(g <= m for m in merged):
            merged.append(g)
    return merged


def topic_words(question: str) -> list[str]:
    """The question's own content words, as typed (for "I would need a document that covers ...")."""
    out = []
    for raw in WORD.findall(normalize(question)):
        if raw in STOPWORDS or raw in BN_STOP or _stem(raw) in GENERIC or len(raw) < 3:
            continue
        if raw.startswith(("এই", "ফান্ড", "ক্যাম্পেইন", "প্রকল্প")) and len(raw) <= 9:
            continue
        if raw not in out:
            out.append(raw)
    return out[:4]


def content_groups(groups: list[set[str]]) -> list[set[str]]:
    return [g for g in groups if not g <= GENERIC]


def expand_query(question: str) -> list[str]:
    """All search terms: query tokens, their synonyms, and English equivalents of Bangla words."""
    seen, out = set(), []
    for g in query_groups(question):
        for t in sorted(g):
            if t not in seen:
                seen.add(t)
                out.append(t)
    return out


SENTENCE = re.compile(r"(?<=[.!?।])\s+(?=[A-Z0-9\u0980-\u09FF\"'(])")


def sentences(text: str) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    return [s.strip() for s in SENTENCE.split(text) if len(s.strip()) > 2]
