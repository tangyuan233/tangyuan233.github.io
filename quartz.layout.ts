import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"

const explorerConfig = Component.Explorer({
  title: "目录",
  folderDefaultState: "open",
  folderClickBehavior: "link",
  useSavedState: true,
  filterFn: (node) =>
    node.slugSegment !== "tags" &&
    node.slugSegment !== "assets" &&
    node.slugSegment !== "System",
  sortFn: (a, b) => {
    // Top-level: Writing before Clips
    const topOrder: Record<string, number> = { Writing: 0, Topics: 1, Clips: 2, Cabinet: 3 }
    if (a.slugSegment in topOrder && b.slugSegment in topOrder) {
      return topOrder[a.slugSegment] - topOrder[b.slugSegment]
    }
    // Year folders newest first (e.g. 2026 before 2025)
    if (/^\d{4}$/.test(a.slugSegment) && /^\d{4}$/.test(b.slugSegment)) {
      return b.slugSegment.localeCompare(a.slugSegment)
    }
    // Folders before files
    if (!a.isFolder && b.isFolder) return 1
    if (a.isFolder && !b.isFolder) return -1
    return a.displayName.localeCompare(b.displayName, "zh-CN", { numeric: true })
  },
})

// components shared across all pages
export const sharedPageComponents: SharedLayout = {
  head: Component.Head(),
  header: [],
  afterBody: [
    Component.ConditionalRender({
      component: Component.RecentNotes({
        title: "最近更新",
        limit: 12,
        showTags: false,
        filter: (f) => f.slug !== "index" && !f.slug?.endsWith("/index"),
      }),
      condition: (page) => page.fileData.slug === "index",
    }),
  ],
  footer: Component.Footer({
    links: {
      GitHub: "https://github.com/tangyuan233",
      RSS: "https://tangyuan233.github.io/index.xml",
    },
  }),
}

// components for pages that display a single page (e.g. a single note)
export const defaultContentPageLayout: PageLayout = {
  beforeBody: [
    Component.ConditionalRender({
      component: Component.Breadcrumbs(),
      condition: (page) => page.fileData.slug !== "index",
    }),
    Component.ArticleTitle(),
    Component.ContentMeta(),
    Component.TagList(),
  ],
  left: [
    Component.PageTitle(),
    Component.MobileOnly(Component.Spacer()),
    Component.Flex({
      components: [
        {
          Component: Component.Search(),
          grow: true,
        },
        { Component: Component.Darkmode() },
        { Component: Component.ReaderMode() },
      ],
    }),
    explorerConfig,
  ],
  right: [
    Component.DesktopOnly(Component.TableOfContents()),
    Component.Backlinks(),
  ],
}

// components for pages that display lists of pages (e.g. tags or folders)
export const defaultListPageLayout: PageLayout = {
  beforeBody: [Component.Breadcrumbs(), Component.ArticleTitle(), Component.ContentMeta()],
  left: [
    Component.PageTitle(),
    Component.MobileOnly(Component.Spacer()),
    Component.Flex({
      components: [
        {
          Component: Component.Search(),
          grow: true,
        },
        { Component: Component.Darkmode() },
      ],
    }),
    explorerConfig,
  ],
  right: [],
}
