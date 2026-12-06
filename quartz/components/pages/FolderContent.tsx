import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "../types"

import style from "../styles/listPage.scss"
import { PageList, SortFn } from "../PageList"
import { Root } from "hast"
import { htmlToJsx } from "../../util/jsx"
import { i18n } from "../../i18n"
import { QuartzPluginData } from "../../plugins/vfile"
import { ComponentChildren } from "preact"
import { concatenateResources } from "../../util/resources"
import { trieFromAllFiles } from "../../util/ctx"

interface FolderContentOptions {
  /**
   * Whether to display number of folders
   */
  showFolderCount: boolean
  showSubfolders: boolean
  sort?: SortFn
}

const defaultOptions: FolderContentOptions = {
  showFolderCount: true,
  showSubfolders: true,
}

export default ((opts?: Partial<FolderContentOptions>) => {
  const options: FolderContentOptions = { ...defaultOptions, ...opts }

  const FolderContent: QuartzComponent = (props: QuartzComponentProps) => {
    const { tree, fileData, allFiles, cfg } = props

    const trie = (props.ctx.trie ??= trieFromAllFiles(allFiles))
    const folder = trie.findNode(fileData.slug!.split("/"))
    if (!folder) {
      return null
    }

    const collectNestedPages = (node: typeof folder): QuartzPluginData[] => {
      const results: QuartzPluginData[] = []
      for (const child of node.children) {
        if (child.data && !child.isFolder) {
          results.push(child.data)
        } else if (child.isFolder) {
          results.push(...collectNestedPages(child))
        }
      }
      return results
    }

    const subfolderEntries: QuartzPluginData[] = options.showSubfolders
      ? folder.children
          .filter((node) => node.isFolder)
          .map((node) => {
            if (node.data) {
              return node.data
            }
            return {
              slug: node.slug,
              frontmatter: {
                title: node.displayName,
                tags: [],
              },
            }
          })
      : []

    const directArticles: QuartzPluginData[] = folder.children
      .filter((node) => !node.isFolder && node.data)
      .map((node) => node.data!)

    const nestedArticles = directArticles.length > 0 ? directArticles : collectNestedPages(folder)
    const allPagesInFolder: QuartzPluginData[] = [...subfolderEntries, ...nestedArticles]
    const articleCount = nestedArticles.length
    const cssClasses: string[] = fileData.frontmatter?.cssclasses ?? []
    const classes = cssClasses.join(" ")
    const listProps = {
      ...props,
      sort: options.sort,
      allFiles: allPagesInFolder,
    }

    const content = (
      (tree as Root).children.length === 0
        ? fileData.description
        : htmlToJsx(fileData.filePath!, tree)
    ) as ComponentChildren

    return (
      <div class="popover-hint">
        <article class={classes}>{content}</article>
        <div class="page-listing">
          {options.showFolderCount && (
            <p class="folder-count">
              共 {articleCount} 篇文章
            </p>
          )}
          <div>
            <PageList {...listProps} />
          </div>
        </div>
      </div>
    )
  }

  FolderContent.css = concatenateResources(style, PageList.css)
  return FolderContent
}) satisfies QuartzComponentConstructor
