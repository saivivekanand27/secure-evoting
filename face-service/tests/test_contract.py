import json
from pathlib import Path

from app.schemas import AnalyzeResult


def test_shared_contract_sample_validates():
    path = Path(__file__).parents[1] / "contracts" / "analyze-result.sample.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    parsed = AnalyzeResult.model_validate(payload)
    assert parsed.model.embedding_dim == 512
