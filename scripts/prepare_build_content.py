#!/usr/bin/env python3
"""
Stage a clean Quartz build directory (`.quartz-content/`) from `content/`.

Why?
Obsidian Quartz Syncer mirrors vault folders verbatim into `content/` (e.g.
`content/Cabinet/Clippings/Foo.md`, `content/Topics/投资/Bar.md`). Moving them
in Git would break Quartz Syncer's remote diff tracking.

Instead, this script runs right before `npx quartz build -d .quartz-content` and:
1. Keeps `index.md`, `Writing/`, `Clips/`, `assets/`, and `System/` (attachments).
2. Maps `Cabinet/Clippings/**/*.md` -> `Clips/<YYYY-MM>/<filename>.md`:
   - Deduplicates against existing `Clips/` by source URL or title
   - Injects cached DeepSeek AI summary callout from `scripts/summary_cache.json`
   - Unwraps broken Substack multi-line image link wrappers
   - Rewrites relative markdown links for the new path depth
3. Maps `Topics/**/*.md` (and `Projects/**/*.md`) -> `Writing/<subpath>/<filename>.md`:
   - Never injects AI summaries into personal writing
   - Rewrites relative markdown links for the new path depth
4. Ensures every staged markdown file has a `date: YYYY-MM-DD` frontmatter key
   so Quartz date sorting is 100% deterministic without relying on `.quartz-content` git history.
"""

import datetime
import json
import os
import posixpath
import re
import shutil
import subprocess
import urllib.parse
from pathlib import Path

import yaml

from summarize_clips import (
    CACHE_PATH,
    MARKER,
    build_source_header,
    split_frontmatter,
    unwrap_multiline_image_links,
)

ROOT = Path(__file__).resolve().parent.parent
SRC_CONTENT = ROOT / "content"
DEST_CONTENT = Path(os.environ.get("QUARTZ_STAGING_DIR", "/tmp/quartz-content"))

MD_LINK_RE = re.compile(r"(!?\[[^\]]*\]\()([^)\s]+)(\))")


def git_first_date(path: Path) -> str | None:
    try:
        out = subprocess.check_output(
            ["git", "log", "--diff-filter=A", "--format=%cs", "-1", "--", str(path)],
            cwd=str(ROOT),
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        if re.match(r"^\d{4}-\d{2}-\d{2}$", out):
            return out
    except Exception:
        pass
    return None


def extract_iso_date(fm: dict, src_path: Path) -> str:
    for key in ("created", "date", "published", "updated"):
        val = fm.get(key)
        if not val:
            continue
        if isinstance(val, (datetime.date, datetime.datetime)):
            return val.strftime("%Y-%m-%d")
        m = re.match(r"^(\d{4}-\d{2}-\d{2})", str(val).strip())
        if m:
            return m.group(1)
    gd = git_first_date(src_path)
    if gd:
        return gd
    return datetime.date.today().strftime("%Y-%m-%d")


def ensure_date_frontmatter(fm_raw: str | None, fm: dict, iso_date: str) -> str:
    if fm_raw is None:
        return f"date: {iso_date}"
    if "date" in fm and fm.get("date"):
        return fm_raw.rstrip()
    return fm_raw.rstrip() + f"\ndate: {iso_date}"


def rewrite_relative_links(body: str, orig_rel: Path, dest_rel: Path) -> str:
    """Rewrite relative markdown links when a file moves from orig_rel to dest_rel."""
    orig_dir = orig_rel.parent.as_posix()
    dest_dir = dest_rel.parent.as_posix()
    if orig_dir == dest_dir:
        return body

    def repl(m: re.Match) -> str:
        prefix, target, suffix = m.group(1), m.group(2), m.group(3)
        if re.match(r"^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|/|#)", target):
            return m.group(0)
        # Split off optional fragment/query
        url_path, sep, tail = target.partition("#")
        if not url_path:
            return m.group(0)
        decoded = urllib.parse.unquote(url_path)
        joined = posixpath.normpath(posixpath.join(orig_dir, decoded))
        if joined.startswith(".."):
            return m.group(0)
        new_rel = posixpath.relpath(joined, dest_dir)
        # Re-encode spaces only if original had encoded spaces
        if "%20" in url_path or " " in new_rel:
            new_rel = urllib.parse.quote(new_rel, safe="/:@!$&'()*+,;=-._~%")
        return f"{prefix}{new_rel}{sep}{tail}{suffix}"

    return MD_LINK_RE.sub(repl, body)


def write_staged_md(dest_path: Path, fm_raw: str | None, body: str) -> None:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if fm_raw is not None:
        content = f"---\n{fm_raw.rstrip()}\n---\n\n{body.lstrip(chr(10))}"
    else:
        content = body
    dest_path.write_text(content, encoding="utf-8")


def main() -> None:
    if DEST_CONTENT.exists():
        shutil.rmtree(DEST_CONTENT)
    DEST_CONTENT.mkdir(parents=True, exist_ok=True)

    cache = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    # 1. Copy static asset/attachment directories verbatim (non-content folders)
    for static_dir_name in ("assets", "System"):
        src_dir = SRC_CONTENT / static_dir_name
        if src_dir.exists():
            shutil.copytree(src_dir, DEST_CONTENT / static_dir_name)

    # Copy root index.md
    root_index = SRC_CONTENT / "index.md"
    if root_index.exists():
        shutil.copy2(root_index, DEST_CONTENT / "index.md")

    # 2. Stage existing Writing/ and Clips/ files verbatim (ensuring `date` frontmatter)
    existing_clip_sources: set[str] = set()
    existing_clip_titles: set[str] = set()

    for base_name in ("Writing", "Clips"):
        base_dir = SRC_CONTENT / base_name
        if not base_dir.exists():
            continue
        for src in sorted(base_dir.rglob("*")):
            rel = src.relative_to(SRC_CONTENT)
            dest = DEST_CONTENT / rel
            if src.is_dir():
                dest.mkdir(parents=True, exist_ok=True)
                continue
            if src.suffix.lower() != ".md":
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dest)
                continue

            raw = src.read_text(encoding="utf-8", errors="ignore")
            if src.name.lower() == "index.md":
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(raw, encoding="utf-8")
                continue

            fm_raw, fm, body = split_frontmatter(raw)
            iso_date = extract_iso_date(fm, src)
            fm_raw = ensure_date_frontmatter(fm_raw, fm, iso_date)
            write_staged_md(dest, fm_raw, body)

            if base_name == "Clips":
                url = str(fm.get("source") or "").strip()
                title = str(fm.get("title") or src.stem).strip().lower()
                if url:
                    existing_clip_sources.add(url)
                if title:
                    existing_clip_titles.add(title)

    # 3. Map synced Cabinet/Clippings/**/*.md -> Clips/<YYYY-MM>/<filename>.md
    synced_clips_dir = SRC_CONTENT / "Cabinet" / "Clippings"
    mapped_clips = 0
    if synced_clips_dir.exists():
        for src in sorted(synced_clips_dir.rglob("*")):
            if src.is_dir():
                continue
            orig_rel = src.relative_to(SRC_CONTENT)
            if src.suffix.lower() != ".md":
                # Keep non-markdown media alongside under System/ or same path
                dest_media = DEST_CONTENT / orig_rel
                dest_media.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dest_media)
                continue
            if src.name.lower() == "index.md":
                continue

            raw = unwrap_multiline_image_links(src.read_text(encoding="utf-8", errors="ignore"))
            fm_raw, fm, body = split_frontmatter(raw)

            source_url = str(fm.get("source") or "").strip()
            title = str(fm.get("title") or src.stem).strip()
            if (source_url and source_url in existing_clip_sources) or (
                title.lower() in existing_clip_titles
            ):
                print(f"[dedupe] skipping already-migrated clip: {orig_rel}")
                continue

            iso_date = extract_iso_date(fm, src)
            ym = iso_date[:7]
            dest_rel = Path("Clips") / ym / src.name
            dest_path = DEST_CONTENT / dest_rel

            fm_raw = ensure_date_frontmatter(fm_raw, fm, iso_date)
            body = rewrite_relative_links(body, orig_rel, dest_rel)

            if MARKER not in body:
                callout = None
                if source_url and source_url in cache:
                    callout = cache[source_url]
                elif f"title:{title.lower()}" in cache:
                    callout = cache[f"title:{title.lower()}"]

                header_parts = []
                src_line = build_source_header(fm)
                if src_line and not body.lstrip().startswith("原文："):
                    header_parts.append(src_line)
                if callout:
                    header_parts.append(callout)
                if header_parts:
                    body = "\n\n".join(header_parts) + "\n\n---\n\n" + body.lstrip("\n")

            write_staged_md(dest_path, fm_raw, body)
            if source_url:
                existing_clip_sources.add(source_url)
            existing_clip_titles.add(title.lower())
            mapped_clips += 1
            print(f"[map clip] {orig_rel} -> {dest_rel}")

    # 4. Map synced Topics/**/*.md (and Projects/**/*.md) -> Writing/<subpath>/<filename>.md
    mapped_writing = 0
    for vault_folder in ("Topics", "Projects"):
        src_dir = SRC_CONTENT / vault_folder
        if not src_dir.exists():
            continue
        for src in sorted(src_dir.rglob("*")):
            if src.is_dir():
                continue
            orig_rel = src.relative_to(SRC_CONTENT)
            sub_rel = src.relative_to(src_dir)
            if src.suffix.lower() != ".md":
                dest_media = DEST_CONTENT / "Writing" / sub_rel
                dest_media.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dest_media)
                continue
            if src.name.lower() == "index.md":
                continue

            raw = src.read_text(encoding="utf-8", errors="ignore")
            fm_raw, fm, body = split_frontmatter(raw)
            iso_date = extract_iso_date(fm, src)
            dest_rel = Path("Writing") / sub_rel
            dest_path = DEST_CONTENT / dest_rel

            fm_raw = ensure_date_frontmatter(fm_raw, fm, iso_date)
            body = rewrite_relative_links(body, orig_rel, dest_rel)
            write_staged_md(dest_path, fm_raw, body)
            mapped_writing += 1
            print(f"[map writing] {orig_rel} -> {dest_rel}")

    print(
        f"Staged {DEST_CONTENT} cleanly (mapped {mapped_clips} synced clip(s), "
        f"{mapped_writing} synced writing note(s))."
    )


if __name__ == "__main__":
    main()
