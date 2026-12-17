"""Builds answers without a language model: every sentence comes from a document, the fund data the
backend sent, the portfolio summary, or the glossary, and carries its citation. Used when no LLM is
configured, and as the fallback when the LLM can't be reached."""
from dataclasses import dataclass, field

from . import glossary, guardrails, lang
from .chunking import segments
from .retrieval import Hit

MIN_COVERAGE = 0.6  # share of the question's ideas a passage must contain


@dataclass
class Answer:
    language: str
    kind: str  # documents | fund_data | glossary | portfolio | declined | abstained
    short: str
    short_cites: list = field(default_factory=list)
    bullets: list = field(default_factory=list)  # [{"text": str, "cites": [n]}]
    sources: list = field(default_factory=list)  # [{"n", "kind", "title", "owner", "page", "published", "doc_key"}]
    declined: bool = False
    abstained: bool = False
    needed: str | None = None
    chunk_ids: list = field(default_factory=list)
    injection_skipped: int = 0

    def citation_text(self, n: int) -> str:
        s = next(x for x in self.sources if x["n"] == n)
        if s["kind"] == "document":
            published = f"published {s['published']}" if s.get("published") else "publication date not stated"
            owner = f", {s['owner']}" if s.get("owner") else ""
            return f"[{s['title']}{owner}, p. {s['page']}, {published}]"
        if s["kind"] == "fund_data":
            return f"[Fund data as of {s['published']}]"
        if s["kind"] == "portfolio":
            return f"[Your simulated portfolio as of {s['published']}]"
        return "[FundBridge glossary]"

    def text(self) -> str:
        L = self.language
        lines = [self.short + ("" if not self.short_cites else " " + " ".join(self.citation_text(n) for n in self.short_cites))]
        if self.bullets:
            lines += ["", f"{lang.phrase('explanation', L)}:"]
            lines += [f"- {b['text']} " + " ".join(self.citation_text(n) for n in b["cites"]) for b in self.bullets]
        if self.needed:
            lines += ["", self.needed]
        if self.sources:
            lines += ["", f"{lang.phrase('sources', L)}:"]
            lines += [f"{s['n']}. {self.citation_text(s['n'])}" for s in self.sources]
        lines += ["", lang.phrase("disclaimer", L)]
        return "\n".join(lines).strip()

    def to_dict(self) -> dict:
        return {
            "language": self.language,
            "kind": self.kind,
            "shortAnswer": self.short,
            "shortCites": self.short_cites,
            "bullets": self.bullets,
            "sources": [{**s, "citation": self.citation_text(s["n"])} for s in self.sources],
            "declined": self.declined,
            "abstained": self.abstained,
            "needed": self.needed,
            "disclaimer": lang.phrase("disclaimer", self.language),
            "text": self.text(),
        }


def declined(language: str) -> Answer:
    return Answer(language=language, kind="declined", short=lang.phrase("refuse_advice", language), declined=True)


def abstained(language: str, question: str) -> Answer:
    words = lang.topic_words(question)
    topics = ", ".join(words) if words else ("the question's topic" if language == "en" else "প্রশ্নের বিষয়")
    return Answer(
        language=language,
        kind="abstained",
        short=lang.phrase("cant_determine", language),
        abstained=True,
        needed=lang.phrase("needed", language, topics=topics),
    )


# ---------- glossary ----------

def glossary_answer(language: str, keys: list[str]) -> Answer:
    e = glossary.ENTRIES[keys[0]]
    lines = e[language]
    a = Answer(language=language, kind="glossary", short=lines[0], short_cites=[1], sources=[{"n": 1, "kind": "glossary", "title": "FundBridge glossary"}])
    a.bullets = [{"text": t, "cites": [1]} for t in lines[1:]]
    for k in keys[1:2]:  # one more related term at most
        a.bullets += [{"text": t, "cites": [1]} for t in glossary.ENTRIES[k][language]]
    return a


# ---------- fund data sent by the backend ----------

FIELD_WORDS = {
    "latestNav": [r"\bnav\b", r"net asset value", r"\bprice\b", r"এনএভি", r"নিট সম্পদ মূল্য", r"মূল্য", r"দাম"],
    "navAtCost": [r"at cost", r"cost price", r"ক্রয়মূল্য"],
    "category": [r"categor", r"\btype of fund\b", r"\bkind of fund\b", r"ধরন", r"শ্রেণি"],
    "fundType": [r"open[- ]end", r"closed[- ]end", r"\bstructure\b", r"ওপেন|ক্লোজড"],
    "amc": [r"asset manag", r"\bamc\b", r"who manages", r"\bmanager\b", r"ব্যবস্থাপক|পরিচালনা"],
    "inception": [r"launch", r"incep", r"start(ed)?\b", r"how old", r"শুরু|চালু"],
    "expenseRatio": [r"expense", r"\bfees?\b", r"\bcost", r"charges?", r"ব্যয়|খরচ|ফি"],
    "riskLevel": [r"\brisk", r"risky", r"ঝুঁকি|ঝুকি"],
    "benchmark": [r"benchmark", r"বেঞ্চমার্ক"],
    "minInvestment": [r"minimum", r"\bmin\b", r"smallest", r"ন্যূনতম|সর্বনিম্ন"],
    "netAssets": [r"\bsize\b", r"net assets", r"\baum\b", r"how big", r"মোট সম্পদ"],
    "dividends": [r"dividend", r"payout", r"লভ্যাংশ|ডিভিডেন্ড"],
    "objective": [r"objective", r"\bgoal\b", r"\baim\b", r"invest in what", r"উদ্দেশ্য|লক্ষ্য"],
    "returnSinceStart": [r"\breturns?\b", r"perform", r"রিটার্ন|মুনাফা|পারফরম্যান্স"],
}


def fund_data_answer(language: str, question: str, fund: dict) -> Answer | None:
    import re

    fields = fund.get("fields") or {}
    wanted = [k for k, pats in FIELD_WORDS.items() if k in fields and any(re.search(p, question, re.I) for p in pats)]
    if not wanted:
        return None
    name = fund.get("name", "This fund")
    as_of = fund.get("asOf")
    sources = [{"n": 1, "kind": "fund_data", "title": name, "published": as_of}]
    first = fields[wanted[0]]
    def line(f):
        note = f" ({f['note']})" if f.get("note") else ""
        when = f", {f['asOf']}" if f.get("asOf") and f.get("asOf") != as_of else ""
        return f"{f['label']}: {f['value']}{when}{note}."
    short = (f"{name}: " if language == "en" else f"{name}: ") + line(first)
    a = Answer(language=language, kind="fund_data", short=short, short_cites=[1], sources=sources)
    a.bullets = [{"text": line(fields[k]), "cites": [1]} for k in wanted[1:4]]
    missing = [k for k, pats in FIELD_WORDS.items() if k not in fields and any(re.search(p, question, re.I) for p in pats)]
    if missing:
        a.bullets.append({"text": ("Not disclosed in FundBridge data: " if language == "en" else "FundBridge-এর তথ্যে নেই: ") + ", ".join(missing) + ".", "cites": [1]})
    return a


# ---------- the investor's own portfolio summary ----------

def portfolio_answer(language: str, p: dict) -> Answer:
    alloc = sorted(p.get("allocation") or [], key=lambda x: -x["pct"])
    as_of = p.get("asOf")
    src = [{"n": 1, "kind": "portfolio", "title": "Your simulated portfolio", "published": as_of}]
    if not alloc:
        short = "You have no simulated fund holdings yet, so there is no allocation to explain." if language == "en" else "আপনার কোনো সিমুলেটেড ফান্ড হোল্ডিং নেই, তাই বণ্টন ব্যাখ্যা করার কিছু নেই।"
        return Answer(language=language, kind="portfolio", short=short, sources=src)
    top = alloc[0]
    if language == "en":
        short = f"{top['pct']:.1f}% of your simulated fund holdings is in {top['category']}, across {p.get('fundCount', 0)} fund(s)."
        bullets = [f"{x['category']}: {x['pct']:.1f}% of the value at NAV." for x in alloc[1:5]]
        if p.get("largestFundPct") is not None:
            bullets.append(f"Your largest single fund is {p['largestFundPct']:.1f}% of the fund holdings.")
        if top["pct"] >= 50:
            bullets.append("When one category holds half or more, the portfolio is concentrated: that category's ups and downs move most of the value.")
        else:
            bullets.append("No single category holds half of the value, so the holdings are spread across categories.")
        if p.get("campaignCount"):
            bullets.append(f"You also have simulated contributions to {p['campaignCount']} campaign(s); they are shown separately and are not part of these percentages.")
    else:
        short = f"আপনার সিমুলেটেড ফান্ড হোল্ডিংয়ের {top['pct']:.1f}% রয়েছে {top['category']} শ্রেণিতে, মোট {p.get('fundCount', 0)}টি ফান্ডে।"
        bullets = [f"{x['category']}: NAV অনুযায়ী মূল্যের {x['pct']:.1f}%।" for x in alloc[1:5]]
        if p.get("largestFundPct") is not None:
            bullets.append(f"সবচেয়ে বড় একক ফান্ডটি ফান্ড হোল্ডিংয়ের {p['largestFundPct']:.1f}%।")
        bullets.append(
            "একটি শ্রেণিতে অর্ধেক বা তার বেশি থাকলে পোর্টফোলিও কেন্দ্রীভূত (concentrated): সেই শ্রেণির ওঠানামাই মূল্যের বেশিরভাগ নির্ধারণ করে।"
            if top["pct"] >= 50
            else "কোনো একক শ্রেণিতে অর্ধেক মূল্য নেই, তাই হোল্ডিংগুলো বিভিন্ন শ্রেণিতে ছড়ানো।"
        )
        if p.get("campaignCount"):
            bullets.append(f"এ ছাড়া {p['campaignCount']}টি ক্যাম্পেইনে আপনার সিমুলেটেড অবদান আছে; সেগুলো আলাদা দেখানো হয়, এই শতাংশে নেই।")
    return Answer(language=language, kind="portfolio", short=short, short_cites=[1], bullets=[{"text": b, "cites": [1]} for b in bullets], sources=src)


# ---------- documents ----------

def document_answer(language: str, question: str, hits: list[Hit], idf) -> Answer:
    groups = lang.content_groups(lang.query_groups(question))
    if not hits or not groups:
        return abstained(language, question)

    candidates = []  # (score, coverage, heading_hit, sentence, hit, heading, seg_index, sent_index)
    skipped = 0
    for h in hits:
        for si, (heading, para) in enumerate(segments(h.chunk["text"], h.chunk["heading"])):
            head_tokens = set(lang.tokens(heading or ""))
            for ti, sent in enumerate(lang.sentences(para)):
                if guardrails.looks_like_injection(sent):
                    skipped += 1
                    continue
                st = set(lang.tokens(sent))
                matched = [g for g in groups if g & st]
                head = [g for g in groups if g & head_tokens]
                covered = {id(g) for g in matched} | {id(g) for g in head}
                if not covered:
                    continue
                weight = sum(max(idf(t) for t in g) for g in groups if id(g) in covered)
                score = weight + 0.6 * len(head) + 0.4 * len(matched) + 0.02 * h.score
                candidates.append((score, len(covered) / len(groups), bool(head), sent, h, heading, si, ti, len(matched)))
    if not candidates:
        a = abstained(language, question)
        a.injection_skipped = skipped
        return a
    candidates.sort(key=lambda c: (c[1], c[0], -c[6], -c[7]), reverse=True)
    best = candidates[0]
    if best[1] < MIN_COVERAGE:
        a = abstained(language, question)
        a.injection_skipped = skipped
        return a

    sources: list[dict] = []

    def cite(hit: Hit) -> int:
        c = hit.chunk
        for s in sources:
            if s["doc_key"] == c["doc_key"] and s["page"] == c["page"]:
                return s["n"]
        sources.append({"n": len(sources) + 1, "kind": "document", "title": c["title"], "owner": c.get("owner_label"), "page": c["page"], "published": c.get("published_date"), "doc_key": c["doc_key"], "chunk_id": c["id"]})
        return len(sources)

    _, _, head_hit, sent, hit, heading, seg_i, sent_i, direct = best
    n = cite(hit)
    bullets, used = [], set()
    if head_hit and not direct:
        # The question names a section (e.g. "risks") whose sentences don't repeat the word: list that section.
        title = hit.chunk["title"]
        short = (f"The “{heading}” section of {title} says:" if language == "en" else f"{title} নথির “{heading}” অংশে বলা আছে:")
        para = segments(hit.chunk["text"], hit.chunk["heading"])[seg_i][1]
        for s_ in lang.sentences(para):
            if not guardrails.looks_like_injection(s_) and len(bullets) < 6:
                bullets.append({"text": s_, "cites": [n]})
                used.add(s_)
        short_cites = []
    else:
        intro = "" if language == "en" else ("নথি অনুযায়ী: " if not heading else f"নথির “{heading}” অংশ অনুযায়ী: ")
        short = f"{intro}{sent}"
        short_cites = [n]
        used.add(sent)
        if head_hit:
            para = segments(hit.chunk["text"], hit.chunk["heading"])[seg_i][1]
            for s_ in lang.sentences(para):
                if s_ not in used and not guardrails.looks_like_injection(s_) and len(bullets) < 4:
                    bullets.append({"text": s_, "cites": [n]})
                    used.add(s_)
    for c in candidates[1:]:
        if len(bullets) >= 4:
            break
        if c[3] in used or c[0] < 0.5 * best[0]:
            continue
        bullets.append({"text": c[3], "cites": [cite(c[4])]})
        used.add(c[3])
    a = Answer(language=language, kind="documents", short=short, short_cites=short_cites, bullets=bullets, sources=sources)
    if language == "bn" and (any(not lang.BANGLA.search(b["text"]) for b in bullets) or not lang.BANGLA.search(sent)):
        a.needed = lang.phrase("from_english_doc", "bn")
    a.chunk_ids = sorted({s["chunk_id"] for s in sources})
    a.injection_skipped = skipped
    return a
