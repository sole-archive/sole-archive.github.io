"""
Layout for the "Map of ConSOLE" on /analytics -> src/content/paper_map.json

Papers are placed by text similarity (TF-IDF over title, keywords and abstract, plus
their AI tags) and projected to 2D with t-SNE. Region labels are the topics most
over-represented in each cluster. No network access and no model download.

The layout is only recomputed when the papers or tags change, so it stays put between builds.
"""
from __future__ import annotations

import hashlib
import json
from collections import Counter

import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.manifold import TSNE
from sklearn.preprocessing import normalize

from build_related_slugs import _build_document, _tokenize
from paper_tags import CONTENT, VOCAB_JSON, keyed, load_papers, load_tags

OUT = CONTENT / "paper_map.json"
VERSION = 1  # bump when the algorithm changes
N_REGIONS = 12


def main() -> None:
    papers, tags = keyed(load_papers()), load_tags()
    topics = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))["topics"]
    keys = list(papers)
    docs = [_build_document(papers[k]) for k in keys]
    used = [[tags.get(k, {}).get(f) for f in ("field", "topics")] for k in keys]
    fingerprint = hashlib.sha1(json.dumps([VERSION, keys, docs, used], ensure_ascii=False).encode()).hexdigest()[:12]

    if OUT.exists() and json.loads(OUT.read_text(encoding="utf-8")).get("fingerprint") == fingerprint:
        print("[map of ConSOLE] Up to date.")
        return

    text = TfidfVectorizer(tokenizer=_tokenize, token_pattern=None, min_df=2, max_df=0.5, sublinear_tf=True).fit_transform(docs)
    text = normalize(TruncatedSVD(60, random_state=0).fit_transform(text))

    columns = {t: i for i, t in enumerate(topics)}
    fields = sorted({t["field"] for t in tags.values()})
    tag_matrix = np.zeros((len(keys), len(columns) + len(fields)))
    for row, k in enumerate(keys):
        t = tags.get(k)
        if not t:
            continue
        for rank, topic in enumerate(t["topics"]):
            tag_matrix[row, columns[topic]] = 1.0 if rank == 0 else 0.6
        tag_matrix[row, len(columns) + fields.index(t["field"])] = 0.8
    features = np.hstack([text, normalize(tag_matrix)])

    xy = TSNE(2, perplexity=25, init="pca", learning_rate="auto", random_state=0).fit_transform(features)
    xy = (xy - xy.min(0)) / (xy.max(0) - xy.min(0))

    cluster = KMeans(N_REGIONS, n_init=20, random_state=0).fit_predict(xy)
    overall = Counter(t for k in keys for t in tags.get(k, {}).get("topics", []))
    candidates = []
    for c in range(N_REGIONS):
        members = np.where(cluster == c)[0]
        for topic, n in Counter(t for i in members for t in tags.get(keys[i], {}).get("topics", [])).items():
            # share of the region, weighted by how concentrated the topic is there
            candidates.append((n / len(members) * (n / overall[topic]) ** 0.5, c, topic))
    regions, taken = {}, set()
    for _, c, topic in sorted(candidates, reverse=True):
        if c not in regions and topic not in taken:
            taken.add(topic)
            members = [i for i in np.where(cluster == c)[0] if topic in tags.get(keys[i], {}).get("topics", [])]
            cx, cy = np.median(xy[members], axis=0)
            regions[c] = {"topic": topic, "x": round(float(cx), 3), "y": round(float(cy), 3)}

    OUT.write_text(json.dumps({
        "fingerprint": fingerprint,
        "regions": list(regions.values()),
        "points": {k: [round(float(x), 4), round(float(y), 4)] for k, (x, y) in zip(keys, xy)},
    }, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"[map of ConSOLE] Recomputed layout for {len(keys)} papers.")


if __name__ == "__main__":
    main()
