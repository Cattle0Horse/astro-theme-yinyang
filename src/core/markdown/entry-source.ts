export interface EntryMarkdownOptions {
  canonical: string
  author?: string
  frontmatter?: boolean
  indexNotice?: boolean | string
  llmsUrl?: string
}

function yamlString(value: string) {
  return (
    "'" +
    value
      .replace(/[\r\n]+/gu, " ")
      .trim()
      .replaceAll("'", "''") +
    "'"
  )
}

function siteIndexNotice(llmsUrl: string, eol: string) {
  return ["> ## Site Index", `> Fetch the complete site index at: ${llmsUrl}`, "> Use this file to discover all available pages before exploring further."].join(eol)
}

function resolveNotice(indexNotice: boolean | string | undefined, llmsUrl: string | undefined, eol: string) {
  if (!indexNotice) return ""
  if (typeof indexNotice === "string") {
    const trimmed = indexNotice.trim()
    if (!trimmed) return ""
    const resolved = llmsUrl ? trimmed.replaceAll("{llmsUrl}", llmsUrl) : trimmed
    return resolved.replace(/\r?\n/gu, eol)
  }
  return llmsUrl ? siteIndexNotice(llmsUrl, eol) : ""
}

export function formatEntryMarkdown(raw: string, { canonical, author, frontmatter = true, indexNotice = true, llmsUrl }: EntryMarkdownOptions) {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n"
  const notice = resolveNotice(indexNotice, llmsUrl, eol)
  if (!frontmatter && !notice) return raw

  const match = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/u.exec(raw)
  if (!match) {
    const trimmed = raw.replace(/^(?:\r?\n)+/u, "")
    return notice ? (trimmed ? `${notice}${eol}${eol}${trimmed}` : `${notice}${eol}`) : raw
  }

  let header = match[0].replace(/\r?\n$/u, "")
  if (frontmatter) {
    const existing = (match[1] ?? "").replace(/\r?\n$/u, "")
    const extra: string[] = []
    if (author?.trim() && !/^authors?\s*:/mu.test(existing)) extra.push(`author: ${yamlString(author)}`)
    if (!/^canonical\s*:/mu.test(existing)) extra.push(`canonical: ${yamlString(canonical)}`)
    if (extra.length) {
      const merged = [existing, ...extra].filter(Boolean).join(eol)
      header = `---${eol}${merged}${eol}---`
    }
  }

  const rest = raw.slice(match[0].length)
  if (!notice) return `${header}${eol}${rest}`
  const body = rest.replace(/^(?:\r?\n)+/u, "")
  return body ? `${header}${eol}${eol}${notice}${eol}${eol}${body}` : `${header}${eol}${eol}${notice}${eol}`
}
