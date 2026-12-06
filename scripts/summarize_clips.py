#!/usr/bin/env python3
"""
自动为 content/Clips/ 下尚未带有 AI 解读的剪藏生成：
- 摘要 (summary)
- 要点总结 (key_points)
- 客观性检查 (bias_check)

特点：
1. 只处理 content/Clips/（跳过 index.md），绝不触碰 content/Writing/ 原创文章。
2. 已有 <!-- ai-summary --> 标记的文章直接跳过，零消耗。
3. 使用 scripts/summary_cache.json 按原文 URL / 标题缓存结果：哪怕在 Obsidian 修改后用 Quartz Syncer 重新发布，也会秒命中缓存，不重复消耗 DeepSeek API。
4. 自动同步 created -> date（确保 Quartz 按日期正确排序），并自动在顶部补充原文链接与作者信息。
"""

import json
import os
import re
import urllib.parse
from pathlib import Path

import yaml

CLIPS_DIRS = [Path("content/Clips"), Path("content/Cabinet/Clippings")]
CACHE_PATH = Path("scripts/summary_cache.json")
MARKER = "<!-- ai-summary -->"

PROMPT = """你是一个帮我整理"稍后阅读"文章存档的助手。请仔细阅读下面的文章正文，只输出一段 JSON，不要输出任何 JSON 之外的文字、解释或代码块标记。

JSON 需要包含以下字段：

- "summary": 一段中文摘要，控制在 380 个汉字以内，不分段，完整传达文章的核心内容、作者表达的主要观点以及解决的问题。
- "key_points": 一个字符串数组，列出文章真正重要的核心论点或结论。数量由文章实际内容决定，通常 3-6 条即可，不要为了凑数量而拆分、注水或重复表达，也不要遗漏关键内容；如果文章本身观点很少，给 2-3 条也完全可以。每条尽量简洁、有信息量，避免空泛的套话。
- "bias_check": 一到两句中文点评，扮演一个媒体素养/事实核查的角色，判断文章整体上更偏向客观事实陈述，还是带有明显个人观点、情绪化或片面倾向的表达。如果发现明显带情绪、片面或带说服意图的措辞，指出具体属于哪一类（例如：使用绝对化字眼、只呈现单方立场、诉诸恐惧或愤怒、以偏概全等），并尽量从原文摘录一个有代表性的短语作为例子；如果文章整体克制、论证平衡、没有明显问题，直接回答"未见明显情绪化或片面表达"，不要为了显得有内容而牵强找茬。

## 约束：
- 尽可能还原文章中的专业词汇，并对其进行通俗解释。
- "summary" 和 "key_points" 必须完全按照文章作者表达的内容进行整理，不要添加你自己的观点；"bias_check" 是唯一允许你做出自己判断的字段。
- 所有输出使用简体中文。
- 文章内容里的"我"是文章的原作者，不要代入 TangYuan 的身份。
"""


def parse_json_response(text: str) -> dict:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.I)
        text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


def generate_summary(client, content: str) -> dict:
    # 防止极端超长文章超过上下文限制
    trimmed = content[:60000]
    resp = client.chat.completions.create(
        model="deepseek-chat",
        messages=[
            {
                "role": "system",
                "content": "You are an excellent assistant generating article summaries. Always respond with a single JSON object and nothing else.",
            },
            {"role": "user", "content": f"{PROMPT}\n\n文章内容:\n{trimmed}"},
        ],
        response_format={"type": "json_object"},
    )
    return parse_json_response(resp.choices[0].message.content)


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


def unwrap_multiline_image_links(text: str) -> str:
    """Unwrap broken Substack/clipper multi-line `[\\n\\n![](img)\\n\\n](url)` image wrappers."""
    return re.sub(
        r"\[\s*\n+\s*(!\[[^\]]*\]\([^)]+\))\s*\n+\s*\]\([^)]+\)",
        r"\1",
        text,
    )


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
    active_dirs = [d for d in CLIPS_DIRS if d.exists()]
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

        raw = md_path.read_text(encoding="utf-8", errors="ignore")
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

        # Ensure Quartz has a `date` field derived from `created` if missing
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

    print(f"Summary pipeline complete: updated {updated_files} clip(s).")


if __name__ == "__main__":
    main()
