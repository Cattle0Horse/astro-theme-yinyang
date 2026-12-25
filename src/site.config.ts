export interface NavigationItem {
  label: string
  href: string
  icon?: string
  section?: string
}

export type SchemaType = "WebSite" | "Blog" | "WebPage" | "BlogPosting" | "CollectionPage"

export interface RobotsOptions {
  disallow?: readonly string[]
  extra?: string
}

export interface OriginalMarkdownOptions {
  frontmatter?: boolean
  indexNotice?: boolean | string
}

export interface SeoOptions {
  homeSchemaType?: Exclude<SchemaType, "BlogPosting">
  ogImage?: boolean | string
  verification?: Readonly<Record<string, string>>
}

const THEME_COLOR_LIGHT = "#fcf8f0"
const THEME_COLOR_DARK = "#1b1a1d"

const defaults = {
  title: "YinYang",
  description: "在日常里阅读、思考和记录。",
  author: "YinYang",
  language: "zh-CN",
  timeZone: "Asia/Shanghai",
  favicon: "logo.png",
  postsPerPage: 30,
  originalMarkdown: true,
  navigation: [
    { label: "Blog", href: "/", icon: "home", section: "/posts/" },
    { label: "Notes", href: "/notes/", icon: "notes", section: "/notes/" },
    { label: "Tags", href: "/tags/", icon: "tags", section: "/tags/" },
    { label: "RSS", href: "/index.xml", icon: "rss" }
  ] satisfies readonly NavigationItem[],
  editPage: {
    repository: process.env.SITE_EDIT_REPOSITORY || process.env.GITHUB_REPOSITORY,
    branch: process.env.SITE_EDIT_BRANCH || "main"
  },
  defaultPalette: "indigo",
  palettes: [
    { id: "indigo", name: "靛蓝" },
    { id: "violet", name: "紫罗兰" },
    { id: "teal", name: "青绿" },
    { id: "amber", name: "琥珀" },
    { id: "rose", name: "玫瑰" },
    { id: "graphite", name: "石墨" }
  ]
} as const

export interface ThemeOptions {
  title?: string
  description?: string
  author?: string
  language?: string
  timeZone?: string
  favicon?: string
  appleTouchIcon?: string
  postsPerPage?: number
  originalMarkdown?: boolean | OriginalMarkdownOptions
  navigation?: readonly NavigationItem[]
  defaultPalette?: PaletteId
  colorScheme?: {
    default?: PaletteId
    available?: readonly PaletteId[]
    allowUserChoice?: boolean
  }
  notFound?: { available?: readonly string[] }
  editPage?: { repository?: string; branch?: string }
  robots?: boolean | RobotsOptions
  sitemap?: boolean
  llms?: boolean
  manifest?: boolean
  seo?: SeoOptions
}

type PaletteId = (typeof defaults.palettes)[number]["id"]

const paletteColors: Record<PaletteId, string> = {
  indigo: "#3559d8",
  violet: "#7c3aed",
  teal: "#0f766e",
  amber: "#b45309",
  rose: "#be185d",
  graphite: "#525963"
}

declare const __YINYANG_OPTIONS__: ThemeOptions | undefined

const options = typeof __YINYANG_OPTIONS__ === "undefined" ? {} : __YINYANG_OPTIONS__
const { postsPerPage = defaults.postsPerPage } = options
const selectedPalettes = [...new Set(options.colorScheme?.available)].flatMap((id) => defaults.palettes.filter((palette) => palette.id === id))
const palettes = selectedPalettes.length ? selectedPalettes : defaults.palettes
const preferredPalette = options.colorScheme?.default ?? options.defaultPalette ?? defaults.defaultPalette
const defaultPalette = palettes.find(({ id }) => id === preferredPalette)?.id ?? palettes[0].id
const favicon = options.favicon ?? defaults.favicon
const appleTouchIcon = options.appleTouchIcon ?? (favicon.toLowerCase().endsWith(".png") ? favicon : undefined)
const robots: RobotsOptions | false = options.robots === false ? false : typeof options.robots === "object" ? options.robots : {}
const originalMarkdown: { frontmatter: boolean; indexNotice: boolean | string } | false =
  options.originalMarkdown === false
    ? false
    : typeof options.originalMarkdown === "object"
      ? {
          frontmatter: options.originalMarkdown.frontmatter !== false,
          indexNotice: typeof options.originalMarkdown.indexNotice === "string" ? options.originalMarkdown.indexNotice.trim() || false : options.originalMarkdown.indexNotice !== false
        }
      : { frontmatter: true, indexNotice: true }
const verification: Record<string, string> = Object.fromEntries(
  Object.entries(options.seo?.verification ?? {}).flatMap(([name, content]) => {
    const key = name.trim()
    const value = content.trim()
    return key && value ? [[key, value]] : []
  })
)

export const site = {
  ...defaults,
  ...options,
  favicon,
  customFavicon: Boolean(options.favicon),
  appleTouchIcon,
  navigation: options.navigation ?? defaults.navigation,
  palettes,
  defaultPalette,
  defaultPaletteColor: paletteColors[defaultPalette],
  themeColor: { light: THEME_COLOR_LIGHT, dark: THEME_COLOR_DARK },
  allowPaletteChoice: options.colorScheme?.allowUserChoice !== false,
  postsPerPage: Number.isSafeInteger(postsPerPage) && postsPerPage > 0 ? postsPerPage : defaults.postsPerPage,
  originalMarkdown,
  editPage: { ...defaults.editPage, ...options.editPage },
  robots,
  sitemap: options.sitemap !== false,
  llms: options.llms !== false,
  manifest: options.manifest !== false,
  seo: {
    homeSchemaType: options.seo?.homeSchemaType ?? "Blog",
    ogImage: options.seo?.ogImage ?? true,
    verification
  }
}
