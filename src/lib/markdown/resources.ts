import parseSrcset from "@prettier/parse-srcset"

export const resourceAttributes = ["href", "src", "poster", "xLinkHref"] as const

export function resolveResourceUrl(value: string, canonical: URL, base: string) {
  const prefix = base.replace(/\/$/u, "")
  const path = value.split(/[?#]/u, 1)[0]
  const siteRelative = path.startsWith("/") && !path.startsWith("//") && path !== prefix && !path.startsWith(prefix + "/")
  return new URL(siteRelative ? prefix + value : value, canonical)
}

export function isRelativeResource(value: unknown): value is string {
  return typeof value === "string" && !/^(?:#|\?|\/|[a-z][a-z+\d.-]*:)/iu.test(value)
}

export function imageCandidates(value: string) {
  try {
    return parseSrcset(value)
  } catch {
    return []
  }
}
