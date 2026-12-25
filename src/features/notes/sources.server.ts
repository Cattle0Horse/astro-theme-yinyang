export interface NoteSource {
  label: string
  url?: string
}

interface HostRule {
  hosts: readonly string[]
  exactHost?: boolean
  prefixes?: readonly string[]
  rootAuthor?: boolean
  reserved?: ReadonlySet<string>
  validate?: (candidate: string, prefix?: string) => boolean
  format?: (candidate: string, prefix?: string) => string
}

const MARKDOWN_LINK = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/u
const AT_HANDLE = /^@[\p{L}\p{N}._-]+(?:@[\p{L}\p{N}.-]+)?$/u
const HAS_ALNUM = /[\p{L}\p{N}]/u
const STATIC_ASSET = /\.(?:html?|php|txt|xml|json|ico|png|jpe?g|svg|webp)$/iu
const STANDARD_HANDLE = /^[A-Za-z0-9_.-]+$/u
const PACKAGE_CDN_HOSTS = new Set(["unpkg.com", "esm.sh", "skypack.dev", "cdn.skypack.dev", "jsr.io"])

function isReadableHandle(value: string) {
  return Boolean(value) && value !== "." && value !== ".." && !/[\p{C}\s/\\]/u.test(value) && !STATIC_ASSET.test(value) && HAS_ALNUM.test(value)
}

function isSlugHandle(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value) && !STATIC_ASSET.test(value)
}

function isGitHubHandle(value: string) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/u.test(value)
}

const HOST_RULES: readonly HostRule[] = [
  {
    hosts: ["x.com", "twitter.com", "fxtwitter.com", "vxtwitter.com", "fixupx.com", "xcancel.com"],
    rootAuthor: true,
    reserved: new Set([
      "about",
      "account",
      "accounts",
      "activity",
      "bookmarks",
      "communities",
      "compose",
      "download",
      "explore",
      "hashtag",
      "help",
      "home",
      "i",
      "intent",
      "jobs",
      "lists",
      "login",
      "logout",
      "messages",
      "notifications",
      "oauth",
      "privacy",
      "search",
      "settings",
      "share",
      "signup",
      "status",
      "tos",
      "who_to_follow"
    ]),
    validate: (handle) => /^[A-Za-z0-9_]{1,30}$/u.test(handle)
  },
  {
    hosts: ["bsky.app"],
    prefixes: ["profile"],
    validate: (handle) => !handle.toLowerCase().startsWith("did:") && STANDARD_HANDLE.test(handle) && HAS_ALNUM.test(handle)
  },
  {
    hosts: ["instagram.com", "instagr.am"],
    prefixes: ["stories"],
    rootAuthor: true,
    reserved: new Set([
      "about",
      "accounts",
      "api",
      "ar",
      "channel",
      "developer",
      "direct",
      "explore",
      "highlights",
      "legal",
      "locations",
      "nametag",
      "p",
      "reel",
      "reels",
      "stories",
      "tags",
      "tv"
    ]),
    validate: (handle, prefix) =>
      !(prefix === "stories" && handle.toLowerCase() === "highlights") &&
      /^[A-Za-z0-9._]{1,30}$/u.test(handle) &&
      HAS_ALNUM.test(handle) &&
      !handle.endsWith(".") &&
      !STATIC_ASSET.test(handle)
  },
  {
    hosts: ["t.me", "telegram.me", "telegram.dog"],
    prefixes: ["s"],
    rootAuthor: true,
    reserved: new Set([
      "addemoji",
      "addlist",
      "addstickers",
      "addtheme",
      "bg",
      "boost",
      "c",
      "confirmphone",
      "contact",
      "giftcode",
      "iv",
      "joinchat",
      "login",
      "nft",
      "proxy",
      "s",
      "setlanguage",
      "share",
      "socks"
    ]),
    validate: (handle) => /^[A-Za-z][A-Za-z0-9_]{3,31}$/u.test(handle)
  },
  {
    hosts: ["github.com"],
    prefixes: ["orgs", "sponsors", "users"],
    rootAuthor: true,
    reserved: new Set([
      "about",
      "account",
      "advisories",
      "apps",
      "blog",
      "codespaces",
      "collections",
      "contact",
      "copilot",
      "customer-stories",
      "enterprise",
      "events",
      "explore",
      "features",
      "gist",
      "issues",
      "join",
      "login",
      "logout",
      "marketplace",
      "new",
      "notifications",
      "orgs",
      "pricing",
      "pulls",
      "readme",
      "resources",
      "search",
      "security",
      "sessions",
      "settings",
      "signup",
      "site",
      "solutions",
      "sponsors",
      "stars",
      "team",
      "topics",
      "trending",
      "users",
      "watching",
      "why-github"
    ]),
    validate: isGitHubHandle
  },
  {
    hosts: ["gist.github.com"],
    exactHost: true,
    rootAuthor: true,
    reserved: new Set(["discover", "forked", "join", "login", "mine", "search", "starred"]),
    validate: isGitHubHandle
  },
  {
    hosts: ["gitlab.com"],
    rootAuthor: true,
    reserved: new Set([
      "-",
      "about",
      "admin",
      "api",
      "assets",
      "dashboard",
      "explore",
      "groups",
      "help",
      "import",
      "oauth",
      "profile",
      "projects",
      "public",
      "search",
      "snippets",
      "users"
    ]),
    validate: isSlugHandle
  },
  {
    hosts: ["codeberg.org"],
    rootAuthor: true,
    reserved: new Set(["api", "assets", "explore", "issues", "login", "milestones", "notifications", "org", "pulls", "repo", "user"]),
    validate: isSlugHandle
  },
  {
    hosts: ["open.substack.com"],
    exactHost: true,
    prefixes: ["pub"],
    validate: (handle) => STANDARD_HANDLE.test(handle) && HAS_ALNUM.test(handle)
  },
  {
    hosts: ["youtube.com"],
    prefixes: ["c", "user"],
    validate: isReadableHandle
  },
  {
    hosts: ["reddit.com", "old.reddit.com", "new.reddit.com", "np.reddit.com"],
    prefixes: ["u", "user", "r"],
    validate: (handle) => /^[A-Za-z0-9_-]+$/u.test(handle),
    format: (handle, prefix) => (prefix === "r" ? `r/${handle}` : `@${handle}`)
  },
  {
    hosts: ["dev.to"],
    rootAuthor: true,
    reserved: new Set([
      "about",
      "advertise",
      "api",
      "code-of-conduct",
      "contact",
      "dashboard",
      "enter",
      "faq",
      "latest",
      "listings",
      "new",
      "notifications",
      "podcasts",
      "privacy",
      "readinglist",
      "search",
      "settings",
      "signout_confirm",
      "sponsors",
      "t",
      "tags",
      "terms",
      "top",
      "videos"
    ]),
    validate: (handle) => /^[A-Za-z0-9_]+$/u.test(handle)
  },
  {
    hosts: ["huggingface.co"],
    prefixes: ["datasets", "spaces"],
    rootAuthor: true,
    reserved: new Set([
      "blog",
      "chat",
      "collections",
      "datasets",
      "docs",
      "enterprise",
      "inference-endpoints",
      "join",
      "learn",
      "login",
      "models",
      "new",
      "organizations",
      "papers",
      "posts",
      "pricing",
      "search",
      "settings",
      "spaces",
      "tasks"
    ]),
    validate: isSlugHandle
  },
  {
    hosts: ["zhihu.com"],
    prefixes: ["people", "org"],
    validate: (handle) => !/^\d+$/u.test(handle) && isReadableHandle(handle)
  },
  {
    hosts: ["weibo.com", "weibo.cn"],
    prefixes: ["n"],
    rootAuthor: true,
    reserved: new Set([
      "a",
      "ajax",
      "at",
      "comment",
      "detail",
      "fav",
      "hot",
      "l",
      "like",
      "login",
      "message",
      "mygroups",
      "n",
      "newlogin",
      "p",
      "signup",
      "status",
      "ttarticle",
      "tv",
      "u"
    ]),
    validate: (handle, prefix) =>
      prefix === "n" ? isReadableHandle(handle) : !/^\d+$/u.test(handle) && STANDARD_HANDLE.test(handle) && HAS_ALNUM.test(handle) && !STATIC_ASSET.test(handle)
  },
  {
    hosts: ["v2ex.com"],
    prefixes: ["member"],
    validate: (handle) => /^[A-Za-z0-9_]+$/u.test(handle)
  },
  {
    hosts: ["linkedin.com", "cn.linkedin.com"],
    prefixes: ["in", "company"],
    validate: isReadableHandle
  },
  {
    hosts: ["twitch.tv"],
    rootAuthor: true,
    reserved: new Set([
      "directory",
      "downloads",
      "drops",
      "embed",
      "inventory",
      "jobs",
      "login",
      "moderator",
      "p",
      "popout",
      "search",
      "settings",
      "signup",
      "subscriptions",
      "turbo",
      "u",
      "videos",
      "wallet"
    ]),
    validate: (handle) => /^[A-Za-z0-9_]{2,25}$/u.test(handle)
  },
  {
    hosts: ["codepen.io"],
    rootAuthor: true,
    reserved: new Set([
      "about",
      "assets",
      "challenges",
      "collection",
      "features",
      "following",
      "login",
      "pen",
      "pro",
      "project",
      "search",
      "signup",
      "spark",
      "support",
      "trending",
      "tv",
      "your-work"
    ]),
    validate: (handle) => /^[A-Za-z0-9_-]+$/u.test(handle)
  },
  {
    hosts: ["douban.com"],
    prefixes: ["people"],
    validate: (handle) => !/^\d+$/u.test(handle) && STANDARD_HANDLE.test(handle) && HAS_ALNUM.test(handle)
  },
  {
    hosts: ["cnblogs.com"],
    rootAuthor: true,
    reserved: new Set(["aggsite", "candidate", "cate", "comment", "following", "legacy", "news", "pick", "sitehome", "tag"]),
    validate: (handle) => STANDARD_HANDLE.test(handle) && HAS_ALNUM.test(handle) && !STATIC_ASSET.test(handle)
  },
  {
    hosts: ["blog.csdn.net"],
    exactHost: true,
    rootAuthor: true,
    reserved: new Set(["article", "column", "nav", "phoenix", "search", "tag"]),
    validate: (handle) => /^[A-Za-z0-9_-]+$/u.test(handle)
  }
]

const exactHostRules = new Map<string, HostRule>()
const canonicalHostRules = new Map<string, HostRule>()

for (const rule of HOST_RULES) {
  const target = rule.exactHost ? exactHostRules : canonicalHostRules
  for (const host of rule.hosts) target.set(host, rule)
}

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function applyHostRule(rule: HostRule, segments: readonly string[]) {
  const first = segments[0]
  if (!first) return undefined

  const firstLower = first.toLowerCase()
  const prefix = rule.prefixes?.find((item) => item === firstLower)
  if (prefix) {
    const candidate = segments[1]?.replace(/^@/u, "")
    if (!candidate) return undefined
    if (rule.validate && !rule.validate(candidate, prefix)) return undefined
    return rule.format ? rule.format(candidate, prefix) : `@${candidate}`
  }

  if (!rule.rootAuthor) return undefined
  const candidate = first.replace(/^@/u, "")
  if (!candidate || rule.reserved?.has(candidate.toLowerCase())) return undefined
  if (rule.validate && !rule.validate(candidate)) return undefined
  return rule.format ? rule.format(candidate) : `@${candidate}`
}

function sourceLabelFromUrl(url: URL) {
  const segments = url.pathname.split("/").filter(Boolean).map(decodeSegment)
  const first = segments[0]
  if (!first) return url.host

  const host = url.hostname.toLowerCase()
  const canonicalHost = host.replace(/^(?:www|m|mobile)\./u, "")
  const rule = exactHostRules.get(host) ?? canonicalHostRules.get(canonicalHost)

  if (rule) {
    const matched = applyHostRule(rule, segments)
    if (matched) return matched
  }

  if (canonicalHost === "npmjs.com" && first.startsWith("~")) {
    const candidate = first.slice(1)
    if (/^[A-Za-z0-9._-]+$/u.test(candidate) && HAS_ALNUM.test(candidate)) return `@${candidate}`
  }

  // Generic `/@handle` convention covers Threads, Mastodon/Fediverse, YouTube, Medium, Substack, TikTok, etc.
  if (!PACKAGE_CDN_HOSTS.has(host) && first.startsWith("@")) {
    const bare = first.slice(1)
    if (!rule?.reserved?.has(bare.toLowerCase()) && AT_HANDLE.test(first) && HAS_ALNUM.test(bare)) return first
  }

  return url.host
}

export function sourcesFor(source?: string | string[]): NoteSource[] {
  return (Array.isArray(source) ? source : source ? [source] : [])
    .map((value) => {
      const entry = value.trim()
      const match = MARKDOWN_LINK.exec(entry)
      const url = match?.[2] ?? entry
      if (/^https?:\/\//u.test(url)) {
        const parsed = URL.parse(url)
        if (parsed) return { label: match?.[1].trim() || sourceLabelFromUrl(parsed), url }
      }
      return { label: entry, url: undefined }
    })
    .filter(({ label }) => label.trim())
}
