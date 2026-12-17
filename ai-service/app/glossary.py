"""General explanations of common terms, in English and Bangla, for "what is ...?" questions.
These are general education, not facts about any fund, so they carry no fund figures."""
import re

ENTRIES = {
    "nav": {
        "match": [r"\bnav\b", r"net asset value", r"এনএভি", r"নিট সম্পদ মূল্য", r"ন্যাভ"],
        "title": {"en": "NAV (net asset value)", "bn": "নিট সম্পদ মূল্য (NAV)"},
        "en": [
            "NAV per unit is the value of everything a fund owns, minus what it owes, divided by the number of units.",
            "It is usually published on a regular schedule, so each NAV has a date.",
            "For an open-end fund, buying and selling happens at prices based on NAV; for a closed-end fund, the market price can differ from NAV.",
        ],
        "bn": [
            "প্রতি ইউনিট নিট সম্পদ মূল্য (NAV) হলো ফান্ডের মোট সম্পদ থেকে দায় বাদ দিয়ে, মোট ইউনিট সংখ্যা দিয়ে ভাগ করে পাওয়া মান।",
            "NAV নির্দিষ্ট সময় পরপর প্রকাশ করা হয়, তাই প্রতিটি NAV-এর একটি তারিখ থাকে।",
            "ওপেন-এন্ড (open-end) ফান্ডে কেনাবেচা NAV-ভিত্তিক দামে হয়; ক্লোজড-এন্ড (closed-end) ফান্ডের বাজারদাম NAV থেকে আলাদা হতে পারে।",
        ],
    },
    "closed_end": {
        "match": [r"closed[- ]end", r"ক্লোজড[- ]?এন্ড", r"market price.*nav|nav.*market price", r"discount to nav|premium to nav"],
        "title": {"en": "Closed-end fund", "bn": "ক্লোজড-এন্ড ফান্ড (closed-end fund)"},
        "en": [
            "A closed-end fund has a fixed number of units that are listed on a stock exchange.",
            "You buy units from other investors at the market price, which can be above NAV (a premium) or below it (a discount).",
            "On FundBridge, simulated units are valued at NAV, not at market price.",
        ],
        "bn": [
            "ক্লোজড-এন্ড ফান্ডের ইউনিট সংখ্যা নির্দিষ্ট, এবং ইউনিটগুলো স্টক এক্সচেঞ্জে তালিকাভুক্ত থাকে।",
            "অন্য বিনিয়োগকারীর কাছ থেকে বাজারদামে কিনতে হয়; এই দাম NAV-এর চেয়ে বেশি (premium) বা কম (discount) হতে পারে।",
            "FundBridge-এ সিমুলেটেড ইউনিটের মূল্য NAV ধরে হিসাব করা হয়, বাজারদাম ধরে নয়।",
        ],
    },
    "open_end": {
        "match": [r"open[- ]end", r"ওপেন[- ]?এন্ড"],
        "title": {"en": "Open-end fund", "bn": "ওপেন-এন্ড ফান্ড (open-end fund)"},
        "en": [
            "An open-end fund creates new units when investors put money in and cancels units when they take money out.",
            "Those transactions happen at prices based on the fund's NAV, so the number of units changes over time.",
        ],
        "bn": [
            "ওপেন-এন্ড ফান্ডে কেউ টাকা দিলে নতুন ইউনিট তৈরি হয়, টাকা তুলে নিলে ইউনিট বাতিল হয়।",
            "এই কেনাবেচা ফান্ডের NAV-ভিত্তিক দামে হয়, তাই সময়ের সঙ্গে ইউনিট সংখ্যা বদলায়।",
        ],
    },
    "expense_ratio": {
        "match": [r"expense ratio", r"management fee", r"ব্যয় অনুপাত", r"ব্যয়ের অনুপাত", r"এক্সপেন্স ?রেশিও"],
        "title": {"en": "Expense ratio", "bn": "ব্যয় অনুপাত (expense ratio)"},
        "en": [
            "The expense ratio is a fund's yearly running cost as a percentage of the money it manages.",
            "It is taken out of the fund itself, so a higher expense ratio lowers what investors get, all else equal.",
        ],
        "bn": [
            "ব্যয় অনুপাত (expense ratio) হলো ফান্ড পরিচালনার বার্ষিক খরচ, ফান্ডের মোট অর্থের শতাংশ হিসেবে।",
            "এই খরচ ফান্ড থেকেই কাটা হয়, তাই অন্য সব এক থাকলে বেশি ব্যয় অনুপাত মানে বিনিয়োগকারীর জন্য কম।",
        ],
    },
    "dividend": {
        "match": [r"\bdividends?\b", r"লভ্যাংশ", r"ডিভিডেন্ড"],
        "title": {"en": "Dividend", "bn": "লভ্যাংশ (dividend)"},
        "en": [
            "A dividend is income a fund pays out to unit holders, in cash or as new units.",
            "After a dividend, the NAV usually falls by about the amount paid, because that money has left the fund.",
        ],
        "bn": [
            "লভ্যাংশ (dividend) হলো ফান্ডের আয় থেকে ইউনিটধারীদের দেওয়া অংশ, নগদে বা নতুন ইউনিটে।",
            "লভ্যাংশ দেওয়ার পর সাধারণত NAV প্রায় সেই পরিমাণ কমে যায়, কারণ ওই অর্থ ফান্ড থেকে বেরিয়ে গেছে।",
        ],
    },
    "diversification": {
        "match": [r"diversif", r"বৈচিত্র্য", r"concentrat"],
        "title": {"en": "Diversification", "bn": "বৈচিত্র্য (diversification)"},
        "en": [
            "Diversification means spreading money across many different holdings, so one of them doing badly matters less.",
            "It lowers the risk of any single holding but cannot remove the risk of the whole market falling.",
        ],
        "bn": [
            "বৈচিত্র্য (diversification) মানে অর্থ অনেক রকম বিনিয়োগে ভাগ করে রাখা, যাতে একটি খারাপ করলে প্রভাব কম পড়ে।",
            "এতে একক বিনিয়োগের ঝুঁকি কমে, কিন্তু পুরো বাজার পড়ার ঝুঁকি দূর হয় না।",
        ],
    },
    "volatility": {
        "match": [r"volatil", r"standard deviation", r"অস্থিরতা"],
        "title": {"en": "Volatility", "bn": "অস্থিরতা (volatility)"},
        "en": [
            "Volatility measures how much a fund's value moves up and down.",
            "FundBridge shows it as the yearly standard deviation of NAV changes, and only when there are at least 12 NAV observations.",
        ],
        "bn": [
            "অস্থিরতা (volatility) দেখায় ফান্ডের মূল্য কতটা ওঠানামা করে।",
            "FundBridge এটি NAV পরিবর্তনের বার্ষিক standard deviation হিসেবে দেখায়, এবং কেবল যখন অন্তত ১২টি NAV আছে।",
        ],
    },
    "drawdown": {
        "match": [r"drawdown", r"ড্রডাউন"],
        "title": {"en": "Maximum drawdown", "bn": "সর্বোচ্চ পতন (maximum drawdown)"},
        "en": [
            "Maximum drawdown is the biggest fall from a peak value to a later low, as a percentage.",
            "It shows how deep a past decline was, not how long it lasted or what will happen next.",
        ],
        "bn": [
            "সর্বোচ্চ পতন (maximum drawdown) হলো কোনো সর্বোচ্চ মান থেকে পরের সর্বনিম্ন মান পর্যন্ত সবচেয়ে বড় পতন, শতাংশে।",
            "এটি অতীতের পতন কত গভীর ছিল তা দেখায়; কতদিন চলেছে বা ভবিষ্যতে কী হবে তা নয়।",
        ],
    },
    "units": {
        "match": [r"\bunits?\b.*\b(mean|work|calculat)", r"what (is|are) (a )?units?\b", r"ইউনিট"],
        "title": {"en": "Units", "bn": "ইউনিট (units)"},
        "en": [
            "A unit is one share of a mutual fund.",
            "On FundBridge, an approved simulated investment buys units = amount ÷ NAV, rounded to 6 decimal places.",
        ],
        "bn": [
            "ইউনিট হলো মিউচুয়াল ফান্ডের একটি অংশ।",
            "FundBridge-এ অনুমোদিত সিমুলেটেড বিনিয়োগে ইউনিট = পরিমাণ ÷ NAV, ৬ দশমিক ঘর পর্যন্ত।",
        ],
    },
    "all_or_nothing": {
        "match": [r"all[- ]or[- ]nothing", r"sob ba kichui na", r"সব বা কিছুই না", r"what happens if .*(target|goal).*(not|isn'?t) (reached|met)"],
        "title": {"en": "All-or-nothing crowdfunding", "bn": "সব-অথবা-কিছুই-না (all-or-nothing) ক্রাউডফান্ডিং"},
        "en": [
            "In an all-or-nothing campaign, the project receives the money only if contributions reach the target by the deadline.",
            "If the target is not reached, the campaign is unsuccessful and nothing is released. On FundBridge every contribution is simulated.",
        ],
        "bn": [
            "সব-অথবা-কিছুই-না (all-or-nothing) ক্যাম্পেইনে নির্ধারিত সময়ের মধ্যে লক্ষ্যমাত্রা পূরণ হলেই প্রকল্প অর্থ পায়।",
            "লক্ষ্য পূরণ না হলে ক্যাম্পেইন ব্যর্থ হয় এবং কিছুই ছাড়া হয় না। FundBridge-এ সব অবদান সিমুলেটেড।",
        ],
    },
    "transparency": {
        "match": [r"transparency score", r"স্বচ্ছতা"],
        "title": {"en": "FundBridge transparency score", "bn": "FundBridge স্বচ্ছতা স্কোর (transparency score)"},
        "en": [
            "The transparency score is FundBridge's own measure of how much a fund discloses: 6 points for each of 10 disclosed items, plus up to 40 points for how recent the NAV is.",
            "It is not an official rating and says nothing about whether a fund is a good investment.",
        ],
        "bn": [
            "স্বচ্ছতা স্কোর FundBridge-এর নিজস্ব হিসাব: ১০টি তথ্যের প্রতিটি প্রকাশ থাকলে ৬ পয়েন্ট, আর NAV কতটা সাম্প্রতিক তার জন্য সর্বোচ্চ ৪০ পয়েন্ট।",
            "এটি কোনো সরকারি রেটিং নয়, এবং কোনো ফান্ড ভালো বিনিয়োগ কি না তা বলে না।",
        ],
    },
}

DEFINITIONAL = re.compile(
    r"\b(what|what's|whats)\b.*\b(is|are|does|do)\b|\bmean(s|ing)?\b|\bdefin|\bexplain\b|\bhow does\b.*\bwork|\bdifference between\b"
    r"|কী|কি\b|মানে|কাকে বলে|বুঝিয়ে|ব্যাখ্যা",
    re.I,
)
_COMPILED = {k: [re.compile(p, re.I) for p in v["match"]] for k, v in ENTRIES.items()}


def lookup(question: str) -> list[str]:
    """Glossary keys a definitional question is about (empty when it isn't one)."""
    if not DEFINITIONAL.search(question):
        return []
    return [k for k, pats in _COMPILED.items() if any(p.search(question) for p in pats)]
