import readingTime from "reading-time"
import { isFolderPath, resolveRelative } from "../util/path"
import { QuartzPluginData } from "../plugins/vfile"
import { getDate } from "./Date"
import { QuartzComponent, QuartzComponentProps } from "./types"
import { GlobalConfiguration } from "../cfg"
import { formatExcerpt, formatIsoDate } from "./PaperHome"

export type SortFn = (f1: QuartzPluginData, f2: QuartzPluginData) => number

export function byDateAndAlphabetical(cfg: GlobalConfiguration): SortFn {
  return (f1, f2) => {
    if (f1.dates && f2.dates) {
      return getDate(cfg, f2)!.getTime() - getDate(cfg, f1)!.getTime()
    } else if (f1.dates && !f2.dates) {
      return -1
    } else if (!f1.dates && f2.dates) {
      return 1
    }
    const f1Title = f1.frontmatter?.title.toLowerCase() ?? ""
    const f2Title = f2.frontmatter?.title.toLowerCase() ?? ""
    return f1Title.localeCompare(f2Title)
  }
}

export function byDateAndAlphabeticalFolderFirst(cfg: GlobalConfiguration): SortFn {
  return (f1, f2) => {
    const f1IsFolder = isFolderPath(f1.slug ?? "")
    const f2IsFolder = isFolderPath(f2.slug ?? "")
    if (f1IsFolder && !f2IsFolder) return -1
    if (!f1IsFolder && f2IsFolder) return 1

    if (f1.dates && f2.dates) {
      return getDate(cfg, f2)!.getTime() - getDate(cfg, f1)!.getTime()
    } else if (f1.dates && !f2.dates) {
      return -1
    } else if (!f1.dates && f2.dates) {
      return 1
    }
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
      if (/^\d{4}(-\d{2})?$/.test(aTitle) && /^\d{4}(-\d{2})?$/.test(bTitle)) {
        return bTitle.localeCompare(aTitle)
      }
      return aTitle.localeCompare(bTitle, "zh-CN", { numeric: true })
    })
  const articles = list.filter((page) => !isFolderPath(page.slug ?? ""))

  const currentSlug = fileData.slug ?? ""
  const isClipsList =
    currentSlug.startsWith("Clips") || currentSlug.startsWith("Cabinet/Clippings")

  return (
    <div class="paper-list-wrap">
      {folders.length > 0 && (
        <div class="folder-chips">
          {folders.map((folder) => (
            <a href={resolveRelative(fileData.slug!, folder.slug!)} class="internal folder-chip">
              <span>{folder.frontmatter?.title ?? folder.slug}</span>
            </a>
          ))}
        </div>
      )}

      {articles.length > 0 && isClipsList && (
        <ul class="clip-list">
          {articles.map((page) => {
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
      )}

      {articles.length > 0 && !isClipsList && (
        <div class="post-entries">
          {articles.map((page) => {
            const title = page.frontmatter?.title ?? page.slug
            const tags = page.frontmatter?.tags ?? []
            const excerpt = formatExcerpt(page, 130)
            const minutes = page.text
              ? Math.max(1, Math.ceil(readingTime(page.text).minutes))
              : null
            const href = resolveRelative(fileData.slug!, page.slug!)
            const d = page.dates ? getDate(cfg, page) : null

            return (
              <article class="post-entry">
                <div class="entry-header">
                  <h2>{title}</h2>
                </div>
                {excerpt && (
                  <div class="entry-content">
                    <p>{excerpt}</p>
                  </div>
                )}
                <div class="entry-footer">
                  {d && <span>{formatIsoDate(d)}</span>}
                  {minutes && <span>{minutes} min</span>}
                  {tags.length > 0 && (
                    <span class="entry-tags">
                      {tags.slice(0, 3).map((tag) => (
                        <span class="entry-tag">#{tag}</span>
                      ))}
                    </span>
                  )}
                </div>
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
