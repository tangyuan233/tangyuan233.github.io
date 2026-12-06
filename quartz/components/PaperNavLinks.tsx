import { FullSlug, resolveRelative } from "../util/path"
import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"

interface NavItem {
  label: string
  slug: FullSlug
  matchPrefix: string
}

interface Options {
  items?: NavItem[]
}

const defaultItems: NavItem[] = [
  { label: "Writing", slug: "Writing/index" as FullSlug, matchPrefix: "Writing" },
  { label: "Clips", slug: "Clips/index" as FullSlug, matchPrefix: "Clips" },
  { label: "Tags", slug: "tags/index" as FullSlug, matchPrefix: "tags" },
]

export default ((opts?: Options) => {
  const items = opts?.items ?? defaultItems

  const PaperNavLinks: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
    const currentSlug = fileData.slug ?? ""
    return (
      <nav class="paper-nav-links" aria-label="Main navigation">
        {items.map((item) => {
          const isActive =
            currentSlug === item.matchPrefix || currentSlug.startsWith(`${item.matchPrefix}/`)
          return (
            <a
              href={resolveRelative(fileData.slug!, item.slug)}
              class={`internal paper-nav-link${isActive ? " active" : ""}`}
            >
              {item.label}
            </a>
          )
        })}
      </nav>
    )
  }

  return PaperNavLinks
}) satisfies QuartzComponentConstructor
