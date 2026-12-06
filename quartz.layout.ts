import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"

// Shared top navbar + footer across all pages (PaperMod single-column layout)
export const sharedPageComponents: SharedLayout = {
  head: Component.Head(),
  header: [
    Component.Flex({
      components: [
        { Component: Component.PageTitle() },
        { Component: Component.Darkmode() },
      ],
      gap: "0.55rem",
    }),
    Component.Flex({
      components: [
        { Component: Component.PaperNavLinks() },
        { Component: Component.Search() },
      ],
      gap: "1rem",
    }),
  ],
  afterBody: [
    Component.ConditionalRender({
      component: Component.PaperHome({
        title: "Hi there!",
        subtitle: "May the force be with you.",
        clipsLimit: 10,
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
      component: Component.Breadcrumbs({ rootName: "首页" }),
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
  left: [],
  right: [],
}

// Folder & Tag list pages
export const defaultListPageLayout: PageLayout = {
  beforeBody: [
    Component.Breadcrumbs({ rootName: "首页" }),
    Component.ArticleTitle(),
  ],
  left: [],
  right: [],
}
