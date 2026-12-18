import importlib
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
TOKEN = "test-token-for-pytest-only"


@pytest.fixture(scope="session")
def client(tmp_path_factory):
    os.environ["AI_DATA_DIR"] = str(tmp_path_factory.mktemp("ai-data"))
    os.environ["AI_SERVICE_TOKEN"] = TOKEN
    os.environ["LLM_PROVIDER"] = "none"
    from fastapi.testclient import TestClient

    import app.config
    import app.main

    importlib.reload(app.config)
    main = importlib.reload(app.main)
    from tests.fixtures import FACT_SHEET, INJECTED, PROPOSAL, build_pdf

    c = TestClient(main.app)
    h = {"X-Service-Token": TOKEN}
    for key, title, kind, lines, owner, pages in [
        ("fund-doc:1", "Fact sheet November 2026 (Sample)", "FACT_SHEET", FACT_SHEET, "Demo Growth Fund (Sample)", 2),
        ("campaign-doc:1", "Project proposal (Sample)", "PROPOSAL", PROPOSAL, "Village water filter project (Sample)", 1),
        ("campaign-doc:2", "Project proposal (Sample)", "PROPOSAL", INJECTED, "Rice mill upgrade (Sample)", 1),
    ]:
        r = c.post(
            "/v1/documents",
            headers=h,
            data={"doc_key": key, "title": title, "doc_type": kind, "published_date": "2026-11-30", "owner_label": owner},
            files={"file": (f"{key}.pdf", build_pdf(lines, pages), "application/pdf")},
        )
        assert r.status_code == 200, r.text
    c.headers.update(h)
    return c
