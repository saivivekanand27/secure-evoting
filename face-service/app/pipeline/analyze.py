from typing import Iterable

import numpy as np


def consistency_score(embeddings: Iterable[list[float]]) -> float:
    vectors = [np.asarray(item, dtype=np.float32) for item in embeddings]
    if len(vectors) < 2:
        return 1.0 if len(vectors) == 1 else 0.0
    normalized = [value / max(float(np.linalg.norm(value)), 1e-12) for value in vectors]
    scores = [
        float(np.dot(normalized[i], normalized[j]))
        for i in range(len(normalized))
        for j in range(i + 1, len(normalized))
    ]
    return float(sum(scores) / len(scores))
