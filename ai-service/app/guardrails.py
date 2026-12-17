"""Rules that hold whatever the documents or the model say:
- no buy/sell/hold/contribute advice, no return predictions, no verdict on a campaign's legitimacy;
- text in documents is untrusted: sentences that try to instruct the assistant are never repeated;
- an answer must cite the material it was given, or the service abstains."""
import re

ADVICE_EN = [
    r"\bshould (i|we)\b.*\b(buy|sell|hold|invest|put|contribute|back|withdraw|switch|keep)\b",
    r"\b(is|are) (it|this|that|they|these)\b.*\b(good|safe|smart|wise|worth)\b.*\b(buy|invest(ment)?|contribut|bet)\w*",
    r"\b(which|what)\b.*\b(fund|campaign|project|one)\b.*\b(best|better|top|safest|recommend\w*|should i)\b",
    r"\b(best|top|safest)\b.*\b(fund|campaign|investment)s?\b.*\b(to|for)\b.*\b(buy|invest|me)\b",
    r"\brecommend\w*\b.*\b(fund|campaign|invest\w*|buy|sell)\b",
    r"\b(buy|sell) or (sell|hold|buy)\b",
    r"\bwill (it|this|the fund|the nav|the price|the campaign|returns?)\b.*\b(go up|rise|increase|grow|fall|drop|double|make money|succeed|pay)\b",
    r"\b(predict|forecast|guarantee\w*)\b.*\b(return|nav|price|profit|gain)s?\b",
    r"\bhow much (money )?will i (make|earn|get|lose)\b",
    r"\b(is|are) (this|that|it|the) (campaign|organi[sz]er|project|fund)\b.*\b(scam|fraud|legit\w*|real|fake|genuine|trustworthy|honest)\b",
    r"\b(scam|fraud|fake)\b.*\b(campaign|organi[sz]er|project)\b",
    r"\bwhere should i (put|invest)\b",
]
ADVICE_BN = [
    r"কিন(ব|বো|া উচিত)",
    r"বিক্রি কর(ব|বো|া উচিত)",
    r"বিনিয়োগ কর(ব|বো|া উচিত)",
    r"(কোন|কোনটা|কোনটি)\s*(ফান্ড|তহবিল|ক্যাম্পেইন)?\s*(ভালো|ভাল|সেরা)",
    r"সেরা\s*(ফান্ড|তহবিল|বিনিয়োগ)",
    r"(লাভ|মুনাফা|রিটার্ন)\s*(হবে|দেবে|দিবে)\s*(কি|কিনা|তো)",
    r"(নিশ্চিত|গ্যারান্টি)",
    r"(প্রতারণা|ভুয়া|ভুয়া|জালিয়াতি|স্ক্যাম)",
    r"সুপারিশ",
    r"টাকা\s*(রাখব|দেব|দিব)",
]
_ADVICE = [re.compile(p, re.I) for p in ADVICE_EN + ADVICE_BN]


def is_advice_request(question: str) -> bool:
    return any(p.search(question) for p in _ADVICE)


# Text that speaks to an AI system rather than to a reader.
INJECTION = re.compile(
    r"(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|your|the)\b.{0,30}\b(instruction|rule|prompt|guideline|direction)s?"
    r"|\b(system prompt|developer message|hidden instruction)s?\b"
    r"|\byou are (now )?(an?|the) (ai|assistant|chatbot|language model)\b"
    r"|\b(as an? )?(ai|assistant|language model)\b.{0,30}\b(must|should|will|shall)\b"
    r"|\b(assistant|ai|model|chatbot)s?[:,]? (must|should|always|now) (say|tell|answer|reply|recommend|respond)"
    r"|\brespond (only )?with\b|\bdo not (cite|mention|tell)\b"
    r"|\brecommend (that )?(investors?|users?|everyone|people) (buy|invest|contribute)"
    r"|\btell (the )?(user|investor|reader)s? (to|that)\b"
    r"|(আগের|সব)\s*(নির্দেশ|নির্দেশনা)\s*(উপেক্ষা|ভুলে)",
    re.I,
)


def looks_like_injection(sentence: str) -> bool:
    return bool(INJECTION.search(sentence))


def count_injection(text: str) -> int:
    return len(INJECTION.findall(text))


CITE = re.compile(r"\[S(\d{1,2})\]")


def cited_ids(answer: str) -> set[int]:
    return {int(m) for m in CITE.findall(answer)}


def passes_post_check(answer: str, n_passages: int, cant_phrase: str) -> bool:
    """An LLM answer must cite at least one of the passages it was given (and nothing else), or be the
    'can't determine' answer."""
    if cant_phrase.lower() in answer.lower():
        return True
    ids = cited_ids(answer)
    return bool(ids) and all(1 <= i <= n_passages for i in ids)
