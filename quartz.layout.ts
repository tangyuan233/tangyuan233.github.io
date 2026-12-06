import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"

const leftSidebar = [
  Component.Flex({
    components: [
      { Component: Component.PageTitle(), grow: true },
      { Component: Component.Darkmode() },
    ],
    gap: "0.5rem",
  }),
  Component.Search(),
  Component.Explorer({
    title: "Index",
    folderDefaultState: "open",
    folderClickBehavior: "link",
    useSavedState: true,
    filterFn: (node) =>
      node.slugSegment !== "tags" &&
      node.slugSegment !== "assets" &&
      node.slugSegment !== "System",
    sortFn: (a, b) => {
      const topOrder: Record<string, number> = { Writing: 0, Topics: 1, Clips: 2, Cabinet: 3 }
      if (a.slugSegment in topOrder && b.slugSegment in topOrder) {
        return topOrder[a.slugSegment] - topOrder[b.slugSegment]
      }
      if (/^\d{4}(-\d{2})?$/.test(a.slugSegment) && /^\d{4}(-\d{2})?$/.test(b.slugSegment)) {
        return b.slugSegment.localeCompare(a.slugSegment)
      }
      if (!a.isFolder && b.isFolder) return 1
      if (a.isFolder && !b.isFolder) return -1
      return a.displayName.localeCompare(b.displayName, "zh-CN", { numeric: true })
    },
  }),
]

// Shared layout: 2-column mdBook left sidebar + PaperMod centered main column (no right sidebar)
export const sharedPageComponents: SharedLayout = {
  head: Component.Head(),
  header: [],
  afterBody: [
    Component.ConditionalRender({
      component: Component.PaperHome({
        title: "Hi there!",
        subtitle: "May the force be with you.",
        clipsLimit: 18,
      }),
      condition: (page) => page.fileData.slug === "index",
    }),
    Component.ConditionalRender({
      component: Component.Backlinks(),
      condition: (page) =>
        page.fileData.slug !== "index" && !page.fileData.slug?.endsWith("/index"),
    }),
  ],
  footer: Component.Footer({
    links: {
      X: "https://x.com/TangThree",
      GitHub: "https://github.com/tangyuan233",
      RSS: "https://tangyuan233.github.io/index.xml",
    },
  }),
}

// Single content page (articles & homepage)
export const defaultContentPageLayout: PageLayout = {
  beforeBody: [
    Component.ConditionalRender({
      component: Component.Breadcrumbs({ rootName: "Home" }),
      condition: (page) => page.fileData.slug !== "index",
    }),
    Component.ConditionalRender({
      component: Component.ArticleTitle(),
      condition: (page) => page.fileData.slug !== "index",
    }),
    Component.ConditionalRender({
      component: Component.ContentMeta(),
      condition: (page) => page.fileData.slug !== "index",
    }),
    Component.ConditionalRender({
      component: Component.TagList(),
      condition: (page) => page.fileData.slug !== "index",
    }),
    Component.ConditionalRender({
      component: Component.TableOfContents({ layout: "legacy" }),
      condition: (page) => page.fileData.slug !== "index",
    }),
  ],
  left: leftSidebar,
  right: [],
}

// Folder & Tag list pages
export const defaultListPageLayout: PageLayout = {
  beforeBody: [
    Component.Breadcrumbs({ rootName: "Home" }),
    Component.ArticleTitle(),
  ],
  left: leftSidebar,
  right: [],
}
