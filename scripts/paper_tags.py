"""
AI tags for papers (src/content/ai_tags.json), used by the trend charts on /analytics.

  python scripts/paper_tags.py                 report untagged / changed / invalid entries (runs in prebuild)
  python scripts/paper_tags.py --prompt        print a prompt that asks an AI assistant to tag what is missing
  python scripts/paper_tags.py --import F.json validate the assistant's JSON answer and merge it

No AI is called at build time: tags are generated once, reviewed, and committed.
The allowed values live in src/content/tag_vocabulary.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "src" / "content"
PAPERS_JSON = CONTENT / "papers.json"
TAGS_JSON = CONTENT / "ai_tags.json"
VOCAB_JSON = CONTENT / "tag_vocabulary.json"

LIST_FACETS = ("methods", "frameworks", "topics", "languages")


def _read(path: Path, default=None):
    if default is not None and not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def load_papers() -> list[dict]:
    return _read(PAPERS_JSON)


def load_tags() -> dict:
    return _read(TAGS_JSON, {})


def keyed(papers: list[dict]) -> dict[str, dict]:
    """key -> paper. The key is the slug; a repeated slug gets '#2', '#3'...
    Records without a title and an abstract are placeholders and are skipped.
    MUST mirror src/lib/trends.ts."""
    out, seen = {}, {}
    for p in papers:
        slug = p["slug"]
        seen[slug] = seen.get(slug, 0) + 1
        if not (p.get("title") or p.get("abstract")):
            continue
        out[slug if seen[slug] == 1 else f"{slug}#{seen[slug]}"] = p
    return out


def digest(p: dict) -> str:
    """Changes when the text the tags are based on changes."""
    text = json.dumps([p.get("title"), p.get("keywords"), p.get("abstract")], ensure_ascii=False)
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]


def save_tags(tags: dict) -> None:
    lines = [f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in tags.items()]
    TAGS_JSON.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8", newline="\n")


def problems(entry: dict, vocab: dict) -> list[str]:
    bad = []
    if entry.get("field") not in vocab["fields"]:
        bad.append(f"field={entry.get('field')!r}")
    for facet in LIST_FACETS:
        values = entry.get(facet)
        if not isinstance(values, list):
            bad.append(f"{facet} is not a list")
            continue
        bad += [f"{facet}: {v!r}" for v in values if v not in vocab[facet]]
    if not entry.get("methods") or not entry.get("topics"):
        bad.append("needs at least one method and one topic")
    return bad


def make_prompt(todo: dict[str, dict], vocab: dict) -> str:
    options = {k: vocab[k] for k in ("fields", "methods", "frameworks", "topics")}
    items = [
        {"key": k, "title": p.get("title"), "keywords": p.get("keywords"), "abstract": p.get("abstract")}
        for k, p in todo.items()
    ]
    return f"""Tag these linguistics papers using ONLY the keys from the vocabulary below.
Return one JSON object: {{"<key>": {{"field": "...", "methods": [], "frameworks": [], "topics": [], "languages": []}}}}

Rules:
- field: the single main field.
- methods: one or more. Use "theoretical" unless the paper reports its own experiment, corpus or computational work.
- frameworks: only if named or unmistakable in the text; otherwise [].
- topics: one or two, most important first.
- languages: languages whose data the paper analyses, not ones mentioned in passing. [] if none is identified.
  Use the names listed. If a language is missing from the list, use its English name and tell me its family.

VOCABULARY
{json.dumps(options, ensure_ascii=False, indent=1)}

LANGUAGES
{', '.join(vocab['languages'])}

PAPERS
{json.dumps(items, ensure_ascii=False, indent=1)}
"""


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--prompt", action="store_true")
    ap.add_argument("--import", dest="import_file", metavar="FILE")
    args = ap.parse_args()

    papers, vocab, tags = keyed(load_papers()), _read(VOCAB_JSON), load_tags()

    if args.import_file:
        new = json.loads(Path(args.import_file).read_text(encoding="utf-8"))
        errors = [f"{k}: unknown paper" for k in new if k not in papers]
        errors += [f"{k}: {b}" for k, v in new.items() if k in papers for b in problems(v, vocab)]
        if errors:
            print("[tags] Nothing imported. Fix these (new languages go in tag_vocabulary.json):")
            print("\n".join(f"  - {e}" for e in errors))
            return 1
        for k, v in new.items():
            tags[k] = {f: v[f] for f in ("field", *LIST_FACETS)} | {"digest": digest(papers[k])}
        save_tags(tags)
        print(f"[tags] Imported {len(new)} papers. Review the diff of src/content/ai_tags.json, then commit.")
        return 0

    todo = {k: p for k, p in papers.items() if tags.get(k, {}).get("digest") != digest(p)}
    if args.prompt:
        print(make_prompt(todo, vocab) if todo else "All papers are tagged.")
        return 0

    for k in todo:
        print(f"[tags] {'text changed since tagging' if k in tags else 'not tagged'}: {k}")
    for k, v in tags.items():
        if k not in papers:
            print(f"[tags] tag entry without a paper: {k}")
        for b in problems(v, vocab):
            print(f"[tags] invalid value in {k}: {b}")
    if todo:
        print("[tags] Run: python scripts/paper_tags.py --prompt   (see README, 'Yearly update')")
    else:
        print(f"[tags] All {len(papers)} papers are tagged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
