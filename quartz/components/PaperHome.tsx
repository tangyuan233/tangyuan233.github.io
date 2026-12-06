import readingTime from "reading-time"
import { FullSlug, resolveRelative } from "../util/path"
import { QuartzPluginData } from "../plugins/vfile"
import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { getDate } from "./Date"
import { byDateAndAlphabetical } from "./PageList"

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function formatExcerpt(page: QuartzPluginData, maxLen = 130): string {
  const fmDesc =
    typeof page.frontmatter?.description === "string" ? page.frontmatter.description.trim() : ""
  if (fmDesc) {
    return fmDesc.length > maxLen ? fmDesc.slice(0, maxLen).trimEnd() + "…" : fmDesc
  }

  const source = page.text || page.description || ""
  if (!source) return ""

  const summaryMatch = source.match(/摘要\s*[:：]\s*\n?([\s\S]+?)(?:\n\s*(?:要点总结|客观性检查)|$)/)
  let cleaned = summaryMatch ? summaryMatch[1] : source

  cleaned = cleaned
    .replace(/^原文\s*[:：][^\n]*$/gm, "")
    .replace(/\[!abstract\]\+?/gi, "")
    .replace(/AI\s*解读/g, "")
    .replace(/摘要\s*[:：]\s*/g, "")
    .replace(/\s+/g, " ")
    .trim()

  if (cleaned.length > maxLen) {
    cleaned = cleaned.slice(0, maxLen).trimEnd() + "…"
  }
  return cleaned
}

interface Options {
  title?: string
  subtitle?: string
  clipsLimit?: number
}

export default ((opts?: Options) => {
  const heroTitle = opts?.title ?? "Hi there!"
  const heroSubtitle = opts?.subtitle ?? "May the force be with you."
  const clipsLimit = opts?.clipsLimit ?? 12

  const PaperHome: QuartzComponent = ({ allFiles, fileData, cfg }: QuartzComponentProps) => {
    const sorter = byDateAndAlphabetical(cfg)

    const isArticle = (f: QuartzPluginData) =>
      Boolean(f.slug) && f.slug !== "index" && !f.slug!.endsWith("/index")

    const writingPages = allFiles
      .filter(
        (f) =>
          isArticle(f) && (f.slug!.startsWith("Writing/") || f.slug!.startsWith("Topics/")),
      )
      .sort(sorter)

    const clipPages = allFiles
      .filter(
        (f) =>
          isArticle(f) &&
          (f.slug!.startsWith("Clips/") || f.slug!.startsWith("Cabinet/Clippings/")),
      )
      .sort(sorter)

    return (
      <div class="paper-home">
        <section class="home-info">
          <header class="home-info-header">
            <h1>{heroTitle}</h1>
          </header>
          <div class="home-info-content">
            <p>{heroSubtitle}</p>
          </div>
          <footer class="home-info-footer">
            <div class="social-icons">
              <a
                href="https://x.com/TangThree"
                target="_blank"
                rel="noopener noreferrer me"
                title="X (Twitter)"
                aria-label="X (Twitter)"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
                  <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
                </svg>
              </a>
              <a
                href="https://github.com/tangyuan233"
                target="_blank"
                rel="noopener noreferrer me"
                title="GitHub"
                aria-label="GitHub"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />
                </svg>
              </a>
              <a
                href={resolveRelative(fileData.slug!, "index.xml" as FullSlug)}
                title="RSS"
                aria-label="RSS"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M4 11a9 9 0 0 1 9 9" />
                  <path d="M4 4a16 16 0 0 1 16 16" />
                  <circle cx="5" cy="19" r="1" />
                </svg>
              </a>
            </div>
          </footer>
        </section>

        {writingPages.length > 0 && (
          <section class="paper-section">
            <div class="paper-section-head">
              <span class="paper-section-label">Writing</span>
              <a
                href={resolveRelative(fileData.slug!, "Writing/index" as FullSlug)}
                class="internal paper-section-more"
              >
                All ({writingPages.length}) →
              </a>
            </div>
            <div class="post-entries">
              {writingPages.slice(0, 5).map((page) => {
                const title = page.frontmatter?.title ?? page.slug
                const excerpt = formatExcerpt(page, 130)
                const minutes = page.text
                  ? Math.max(1, Math.ceil(readingTime(page.text).minutes))
                  : null
                const href = resolveRelative(fileData.slug!, page.slug!)
                const d = page.dates ? getDate(cfg, page) : null

                return (
                  <article class="post-entry">
                    <header class="entry-header">
                      <h2>{title}</h2>
                    </header>
                    {excerpt && (
                      <div class="entry-content">
                        <p>{excerpt}</p>
                      </div>
                    )}
                    <footer class="entry-footer">
                      {d && <span>{formatIsoDate(d)}</span>}
                      {minutes && <span>{minutes} min</span>}
                    </footer>
                    <a class="entry-link internal" aria-label={title} href={href}></a>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {clipPages.length > 0 && (
          <section class="paper-section">
            <div class="paper-section-head">
              <span class="paper-section-label">Clips</span>
              <a
                href={resolveRelative(fileData.slug!, "Clips/index" as FullSlug)}
                class="internal paper-section-more"
              >
                All ({clipPages.length}) →
              </a>
            </div>
            <ul class="clip-list">
              {clipPages.slice(0, clipsLimit).map((page) => {
                const title = page.frontmatter?.title ?? page.slug
                const d = page.dates ? getDate(cfg, page) : null
                const href = resolveRelative(fileData.slug!, page.slug!)
                return (
                  <li class="clip-list-item">
                    {d && <time class="clip-date">{formatIsoDate(d)}</time>}
                    <a href={href} class="internal clip-link">
                      {title}
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    )
  }

  return PaperHome
}) satisfies QuartzComponentConstructor
