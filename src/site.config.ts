export interface NavigationItem {
  label: string
  href: string
  icon?: string
  section?: string
}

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
  postsPerPage?: number
  originalMarkdown?: boolean
  navigation?: readonly NavigationItem[]
  defaultPalette?: PaletteId
  colorScheme?: {
    default?: PaletteId
    available?: readonly PaletteId[]
    allowUserChoice?: boolean
  }
  notFound?: { available?: readonly string[] }
  editPage?: { repository?: string; branch?: string }
}

type PaletteId = (typeof defaults.palettes)[number]["id"]

declare const __YINYANG_OPTIONS__: ThemeOptions | undefined

const options = typeof __YINYANG_OPTIONS__ === "undefined" ? {} : __YINYANG_OPTIONS__
const { postsPerPage = defaults.postsPerPage } = options
const selectedPalettes = [...new Set(options.colorScheme?.available)].flatMap((id) => defaults.palettes.filter((palette) => palette.id === id))
const palettes = selectedPalettes.length ? selectedPalettes : defaults.palettes
const preferredPalette = options.colorScheme?.default ?? options.defaultPalette ?? defaults.defaultPalette
const defaultPalette = palettes.find(({ id }) => id === preferredPalette)?.id ?? palettes[0].id

export const site = {
  ...defaults,
  ...options,
  navigation: options.navigation ?? defaults.navigation,
  palettes,
  defaultPalette,
  allowPaletteChoice: options.colorScheme?.allowUserChoice !== false,
  postsPerPage: Number.isSafeInteger(postsPerPage) && postsPerPage > 0 ? postsPerPage : defaults.postsPerPage,
  editPage: { ...defaults.editPage, ...options.editPage }
}
