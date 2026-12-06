import readingTime from "reading-time"
import { isFolderPath, resolveRelative } from "../util/path"
import { QuartzPluginData } from "../plugins/vfile"
import { Date, getDate } from "./Date"
import { QuartzComponent, QuartzComponentProps } from "./types"
import { GlobalConfiguration } from "../cfg"
import { formatExcerpt } from "./PaperHome"

export type SortFn = (f1: QuartzPluginData, f2: QuartzPluginData) => number

export function byDateAndAlphabetical(cfg: GlobalConfiguration): SortFn {
  return (f1, f2) => {
    // Sort by date/alphabetical
    if (f1.dates && f2.dates) {
      // sort descending
      return getDate(cfg, f2)!.getTime() - getDate(cfg, f1)!.getTime()
    } else if (f1.dates && !f2.dates) {
      // prioritize files with dates
      return -1
    } else if (!f1.dates && f2.dates) {
      return 1
    }

    // otherwise, sort lexographically by title
    const f1Title = f1.frontmatter?.title.toLowerCase() ?? ""
    const f2Title = f2.frontmatter?.title.toLowerCase() ?? ""
    return f1Title.localeCompare(f2Title)
  }
}

export function byDateAndAlphabeticalFolderFirst(cfg: GlobalConfiguration): SortFn {
  return (f1, f2) => {
    // Sort folders first
    const f1IsFolder = isFolderPath(f1.slug ?? "")
    const f2IsFolder = isFolderPath(f2.slug ?? "")
    if (f1IsFolder && !f2IsFolder) return -1
    if (!f1IsFolder && f2IsFolder) return 1

    // If both are folders or both are files, sort by date/alphabetical
    if (f1.dates && f2.dates) {
      // sort descending
      return getDate(cfg, f2)!.getTime() - getDate(cfg, f1)!.getTime()
    } else if (f1.dates && !f2.dates) {
      // prioritize files with dates
      return -1
    } else if (!f1.dates && f2.dates) {
      return 1
    }

    // otherwise, sort lexographically by title
    const f1Title = f1.frontmatter?.title.toLowerCase() ?? ""
    const f2Title = f2.frontmatter?.title.toLowerCase() ?? ""
    return f1Title.localeCompare(f2Title)
  }
}

type Props = {
  limit?: number
  sort?: SortFn
} & QuartzComponentProps

export const PageList: QuartzComponent = ({ cfg, fileData, allFiles, limit, sort }: Props) => {
  const sorter = sort ?? byDateAndAlphabeticalFolderFirst(cfg)
  let list = allFiles.sort(sorter)
  if (limit) {
    list = list.slice(0, limit)
  }

  const folders = list
    .filter((page) => isFolderPath(page.slug ?? ""))
    .sort((a, b) => {
      const aTitle = a.frontmatter?.title ?? a.slug ?? ""
      const bTitle = b.frontmatter?.title ?? b.slug ?? ""
      if (/^\d{4}$/.test(aTitle) && /^\d{4}$/.test(bTitle)) {
        return bTitle.localeCompare(aTitle)
      }
      return aTitle.localeCompare(bTitle, "zh-CN", { numeric: true })
    })
  const articles = list.filter((page) => !isFolderPath(page.slug ?? ""))

  return (
    <div class="paper-list-wrap">
      {folders.length > 0 && (
        <div class="folder-chips">
          {folders.map((folder) => (
            <a
              href={resolveRelative(fileData.slug!, folder.slug!)}
              class="internal folder-chip"
            >
              <span>{folder.frontmatter?.title ?? folder.slug}</span>
              <span class="folder-chip-arrow">→</span>
            </a>
          ))}
        </div>
      )}
      {articles.length > 0 && (
        <div class="post-entries">
          {articles.map((page) => {
            const title = page.frontmatter?.title ?? page.slug
            const tags = page.frontmatter?.tags ?? []
            const excerpt = formatExcerpt(page, 145)
            const author =
              typeof page.frontmatter?.author === "string" ? page.frontmatter.author.trim() : ""
            const minutes = page.text
              ? Math.max(1, Math.ceil(readingTime(page.text).minutes))
              : null
            const href = resolveRelative(fileData.slug!, page.slug!)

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
                  {page.dates && (
                    <span>
                      <Date date={getDate(cfg, page)!} locale={cfg.locale} />
                    </span>
                  )}
                  {minutes && <span>{minutes} 分钟阅读</span>}
                  {author && author !== "L.Tang" && <span>{author}</span>}
                  {tags.length > 0 && (
                    <span class="entry-tags">
                      {tags.slice(0, 3).map((tag) => (
                        <span class="entry-tag">#{tag}</span>
                      ))}
                    </span>
                  )}
                </footer>
                <a class="entry-link internal" aria-label={title} href={href}></a>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

PageList.css = ``
