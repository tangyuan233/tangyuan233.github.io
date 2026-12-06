#!/usr/bin/env python3
"""
Generate DeepSeek AI summaries + bias checks for new articles in content/Clips/
and content/Cabinet/Clippings/.

- Never touches content/Writing/ or content/Topics/ (personal writing).
- For content/Clips/: injects the callout directly & caches in scripts/summary_cache.json.
- For content/Cabinet/Clippings/ (synced by Obsidian Quartz Syncer): stores the
  generated callout ONLY in scripts/summary_cache.json without mutating the synced
  markdown file, preventing diff conflicts with Quartz Syncer. Injection happens at
  build time via scripts/prepare_build_content.py.
"""

import json
import os
import re
import urllib.parse
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CLIPS_DIR = ROOT / "content" / "Clips"
SYNCED_CLIPS_DIR = ROOT / "content" / "Cabinet" / "Clippings"
CACHE_PATH = ROOT / "scripts" / "summary_cache.json"
MARKER = "<!-- ai-summary -->"

PROMPT = """请阅读以下文章内容，并严格以 JSON 格式输出：
{
  "summary": "200-350字左右的中文核心摘要，客观准确概括文章主旨与核心论证",
  "key_points": ["要点1", "要点2", "要点3", "要点4", "要点5"],
  "bias_check": "简要检查文章是否存在明显立场偏向、情绪化措辞或未证实断言（如客观平和也请简述）"
}
要求：
1. key_points 控制在 3-6 条，每条一句完整的话，直击核心。
2. 仅输出合法 JSON，不要包含 Markdown 代码块围栏或多余文字。
"""


def unwrap_multiline_image_links(text: str) -> str:
    """Unwrap broken Substack/clipper multi-line `[\\n\\n![](img)\\n\\n](url)` image wrappers."""
    return re.sub(
        r"\[\s*\n+\s*(!\[[^\]]*\]\([^)]+\))\s*\n+\s*\]\([^)]+\)",
        r"\1",
        text,
    )


def generate_summary(client, content: str) -> dict:
    truncated = content[:28000]
    resp = client.chat.completions.create(
        model="deepseek-chat",
        messages=[
            {"role": "system", "content": PROMPT},
            {"role": "user", "content": truncated},
        ],
        response_format={"type": "json_object"},
        temperature=0.3,
    )
    raw = resp.choices[0].message.content.strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.S)
    data = json.loads(raw)
    if not isinstance(data, dict) or not data.get("summary"):
        raise ValueError(f"Unexpected JSON payload: {raw[:200]}")
    return data


def format_callout(data: dict) -> str:
    lines = [
        MARKER,
        "> [!abstract]+ AI 解读",
        "> **摘要**:",
        f"> {data['summary']}",
        "> ",
        "> **要点总结**:",
    ]
    for i, pt in enumerate(data.get("key_points", []), start=1):
        lines.append(f"> {i}. {pt}")
    bias = data.get("bias_check")
    if bias:
        lines.append("> ")
        lines.append(f"> **客观性检查**: {bias}")
    return "\n".join(lines)


def build_source_header(fm: dict) -> str:
    source = str(fm.get("source") or "").strip()
    if not source:
        return ""
    host = urllib.parse.urlparse(source).netloc or source
    parts = [f"原文：[{host}]({source})"]
    author = fm.get("author")
    if isinstance(author, list):
        author = ", ".join(str(x).strip() for x in author if x)
    if author and str(author).strip():
        parts.append(f"作者：{str(author).strip()}")
    published = fm.get("published")
    if published:
        m = re.match(r"^(\d{4}-\d{2}-\d{2})", str(published).strip())
        if m:
            parts.append(f"发布于 {m.group(1)}")
    return " · ".join(parts)


def split_frontmatter(text: str):
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", text, re.S)
    if not m:
        return None, {}, text
    try:
        fm = yaml.safe_load(m.group(1)) or {}
    except Exception:
        fm = {}
    return m.group(1), fm if isinstance(fm, dict) else {}, m.group(2)


def main():
    active_dirs = [d for d in (CLIPS_DIR, SYNCED_CLIPS_DIR) if d.exists()]
    if not active_dirs:
        print("No clips directory found, skipping.")
        return

    cache = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    client = None
    if api_key:
        from openai import OpenAI
        client = OpenAI(api_key=api_key, base_url="https://api.deepseek.com")

    updated_files = 0
    cache_dirty = False

    md_files = sorted(p for d in active_dirs for p in d.rglob("*.md"))
    for md_path in md_files:
        if md_path.name.lower() == "index.md":
            continue

        is_synced_clip = SYNCED_CLIPS_DIR in md_path.parents
        raw = md_path.read_text(encoding="utf-8", errors="ignore")

        if not is_synced_clip:
            cleaned_raw = unwrap_multiline_image_links(raw)
            if cleaned_raw != raw:
                raw = cleaned_raw
                md_path.write_text(raw, encoding="utf-8")
                updated_files += 1

        fm_raw, fm, body = split_frontmatter(raw)
        if MARKER in body:
            continue

        title = str(fm.get("title") or md_path.stem).strip()
        source = str(fm.get("source") or "").strip()
        cache_key_title = f"title:{title.lower()}"

        callout = None
        if source and source in cache:
            callout = cache[source]
            print(f"[cache hit by url] {md_path}")
        elif cache_key_title in cache:
            callout = cache[cache_key_title]
            print(f"[cache hit by title] {md_path}")
        elif client is not None and len(body.strip()) >= 80:
            try:
                print(f"[deepseek] summarizing {md_path} ...")
                data = generate_summary(client, body)
                callout = format_callout(data)
                if source:
                    cache[source] = callout
                cache[cache_key_title] = callout
                cache_dirty = True
            except Exception as exc:
                print(f"[warn] failed to summarize {md_path}: {exc}")
                continue
        else:
            if client is None:
                print(f"[skip] DEEPSEEK_API_KEY not set, skipping {md_path}")
            continue

        # For Obsidian Quartz Syncer files, keep source untouched in Git to avoid
        # syncer diff conflicts; prepare_build_content.py injects from cache at build time.
        if is_synced_clip:
            continue

        if fm_raw is not None and "date" not in fm and fm.get("created"):
            cm = re.match(r"^(\d{4}-\d{2}-\d{2})", str(fm["created"]).strip())
            if cm:
                fm_raw = fm_raw.rstrip() + f"\ndate: {cm.group(1)}"

        header_parts = []
        src_line = build_source_header(fm)
        if src_line and not body.lstrip().startswith("原文："):
            header_parts.append(src_line)
        header_parts.append(callout)

        new_body = "\n\n".join(header_parts) + "\n\n---\n\n" + body.lstrip("\n")
        if fm_raw is not None:
            new_raw = f"---\n{fm_raw.rstrip()}\n---\n\n{new_body}"
        else:
            new_raw = new_body

        md_path.write_text(new_raw, encoding="utf-8")
        updated_files += 1

    if cache_dirty:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Summary pipeline complete: updated {updated_files} clip(s), cache_dirty={cache_dirty}.")


if __name__ == "__main__":
    main()
