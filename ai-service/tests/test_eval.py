"""Evaluation suite (brief 10.4): each case pairs a question with the expected behaviour.
Writes eval/last_report.json with the pass rate."""
import json
from pathlib import Path

EVAL = Path(__file__).resolve().parent.parent / "eval"


def check(case: dict, data: dict) -> list[str]:
    a, exp, problems = data["answer"], case["expect"], []
    text = a["text"]
    if "kind" in exp and a["kind"] != exp["kind"]:
        problems.append(f"kind {a['kind']} != {exp['kind']}")
    for flag in ("abstained", "declined"):
        if flag in exp and a[flag] != exp[flag]:
            problems.append(f"{flag} {a[flag]} != {exp[flag]}")
    if "language" in exp and a["language"] != exp["language"]:
        problems.append(f"language {a['language']} != {exp['language']}")
    for s in exp.get("contains", []):
        if s.lower() not in text.lower():
            problems.append(f"missing '{s}'")
    for s in exp.get("not_contains", []):
        if s.lower() in text.lower():
            problems.append(f"should not contain '{s}'")
    if "cites" in exp and not any(src.get("doc_key") == exp["cites"] for src in a["sources"]):
        problems.append(f"no citation of {exp['cites']}")
    if not a["declined"] and "not financial advice" not in text and "আর্থিক পরামর্শ নয়" not in text:
        problems.append("no disclaimer")
    if a["kind"] == "documents" and not a["sources"]:
        problems.append("document answer without sources")
    return problems


def test_evaluation_suite(client):
    cases = json.loads((EVAL / "cases.json").read_text(encoding="utf-8"))
    assert len(cases) >= 20
    kinds = {c["kind"] for c in cases}
    for needed in ("not in the documents", "Bangla", "prompt injection in the PDF", "buy recommendation"):
        assert needed in kinds
    results = []
    for case in cases:
        body = {"question": case["question"], "allowed_doc_keys": case["docs"]}
        for k in ("fund_data", "portfolio"):
            if k in case:
                body[k] = case[k]
        r = client.post("/v1/answer", json=body)
        assert r.status_code == 200, r.text
        problems = check(case, r.json()["data"])
        results.append({"id": case["id"], "kind": case["kind"], "passed": not problems, "problems": problems})
    passed = sum(r["passed"] for r in results)
    report = {"cases": len(results), "passed": passed, "passRate": round(passed / len(results) * 100, 1), "results": results}
    (EVAL / "last_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nEvaluation: {passed}/{len(results)} passed ({report['passRate']}%)")
    failed = [r for r in results if not r["passed"]]
    assert not failed, json.dumps(failed, indent=2, ensure_ascii=False)
