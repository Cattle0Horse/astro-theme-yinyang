import type { Blockquote, Emphasis, Html, InlineCode, Paragraph, Parent, Root, RootContent, Text } from "mdast"
import { directiveFromMarkdown, type ContainerDirective } from "mdast-util-directive"
import type { Extension as MarkdownExtension } from "mdast-util-from-markdown"
import { directive } from "micromark-extension-directive"
import { codes } from "micromark-util-symbol"
import type { Construct, Extension, State } from "micromark-util-types"
import type { Plugin, Processor } from "unified"
import { SKIP, visit } from "unist-util-visit"
import GithubSlugger from "github-slugger"

const key = String.raw`[\p{L}\p{N}]+`
const validKey = new RegExp("^" + key + "$", "u")
const markerPattern = String.raw`^<!--[ \t]*(\/?)sidenote:(${key})[ \t]*-->`
const marker = new RegExp(markerPattern + "$", "u")
const markerBeforeText = new RegExp(markerPattern + ".", "u")
const paragraphPrefix = "\uE001"

interface SidenoteParts {
  opens: Html[]
  closes: Html[]
  definitions: ContainerDirective[]
}

const sidenoteOpening: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    const opening = ":::sidenote"
    let matched = 0
    const match: State = (code) => {
      if (matched === opening.length) {
        // Leave validation of the rest of the opening line to the directive tokenizer.
        if (code !== null && code > 0 && !/[[{\s]/u.test(String.fromCharCode(code))) return nok(code)
        effects.exit("data")
        return ok(code)
      }
      if (matched !== 3 || code !== codes.colon) {
        if (code !== opening.charCodeAt(matched)) return nok(code)
        matched++
      }
      effects.consume(code)
      return match
    }
    return (code) => {
      effects.enter("data")
      return match(code)
    }
  }
}

function enableSidenoteBlocks(processor: Processor) {
  // Enable only the sidenote container. Other colon syntax stays ordinary Markdown.
  const flow = directive().flow?.[codes.colon]
  const container = Array.isArray(flow) ? flow.find((construct) => construct.concrete) : undefined
  if (!container) throw new Error("Markdown directive container tokenizer is unavailable")
  const data = processor.data() as { micromarkExtensions?: Extension[]; fromMarkdownExtensions?: MarkdownExtension[] }
  data.micromarkExtensions ??= []
  data.micromarkExtensions.push({
    flow: {
      [codes.colon]: {
        ...container,
        tokenize(effects, ok, nok) {
          return effects.check(sidenoteOpening, effects.attempt(container, ok, nok), nok)
        }
      }
    }
  })
  data.fromMarkdownExtensions ??= []
  data.fromMarkdownExtensions.push(directiveFromMarkdown({ verbose: true }))
}

function markSelection(node: Text | InlineCode, active: Set<string>): Emphasis {
  return { type: "emphasis", children: [node], data: { hName: "span", hProperties: { dataSidenoteRefs: [...active].join(" ") } } }
}

function disclosure(id: string, body: ContainerDirective): Blockquote {
  const summary: Paragraph & { data: { hName: string } } = {
    type: "paragraph",
    children: [{ type: "text", value: "旁注 " + id }],
    data: { hName: "summary" }
  }
  return {
    type: "blockquote",
    children: [summary, ...body.children],
    data: { hName: "details", hProperties: { dataSidenote: id } }
  }
}

function scopeHeadings(note: ContainerDirective, id: string) {
  const slugger = new GithubSlugger()
  const headings = new Map<string, string>()
  visit(note, "heading", (heading) => {
    const parts: string[] = []
    visit(heading, (node) => {
      if ("value" in node && typeof node.value === "string") parts.push(node.value)
    })
    const slug = slugger.slug(parts.join(""))
    const target = "sidenote-" + id + "-" + slug
    headings.set("#" + slug, "#" + target)
    heading.data = { ...heading.data, hProperties: { id: target } }
  })
  visit(note, "link", (link) => {
    link.url = headings.get(link.url) ?? link.url
  })
}

function renderSidenotes(tree: Root, definitions: ReadonlyMap<string, ContainerDirective>) {
  const active = new Set<string>()
  const pending: Blockquote[] = []

  function walk(parent: Parent, flow: boolean) {
    const output: RootContent[] = []
    for (const node of parent.children) {
      if (node.type === "containerDirective") {
        if (!definitions.has(node.attributes?.id ?? "")) output.push(...node.children)
        continue
      }
      const range = node.type === "html" ? marker.exec(node.value) : null
      if (range) {
        const [, closing, id] = range
        const definition = definitions.get(id)
        if (definition) {
          if (closing) active.delete(id)
          else {
            active.add(id)
            pending.push(disclosure(id, definition))
          }
        }
      } else if (node.type === "text") {
        if (node.value) output.push(active.size ? markSelection(node, active) : node)
        continue
      } else if (node.type === "inlineCode" && active.size) {
        output.push(markSelection(node, active))
        continue
      } else {
        if ("children" in node) walk(node, node.type === "blockquote" || node.type === "listItem")
        output.push(node)
      }
      if (flow && pending.length) output.push(...pending.splice(0))
    }
    parent.children = output
  }

  walk(tree, true)
}

function resolveSharedFootnotes(tree: Root, source: string, bodies: Map<string, ContainerDirective>, parse: (source: string, prelude: string) => Root) {
  const labels = new Set<string>()
  for (const definition of bodies.values()) {
    visit(definition, "footnoteDefinition", ({ position }) => {
      const offset = position?.start.offset
      if (offset === undefined) return
      const label = /^\[\^(?:\\.|[^\r\n\\\]])+\]:/u.exec(source.slice(offset))?.[0]
      if (label) labels.add(label)
    })
  }
  if (!labels.size) return

  // GFM resolves body references before definitions inside directive containers are available.
  const definitions = [...labels].map((label) => label + " reference").join("\n\n") + "\n\n<!-- -->\n\n"
  const parsed = parse(source, definitions)
  tree.children = parsed.children.filter((node) => (node.position?.start.offset ?? 0) >= definitions.length)
  visit(tree, "containerDirective", (node) => {
    const id = node.attributes?.id ?? ""
    if (bodies.has(id)) bodies.set(id, node)
    return SKIP
  })
}

export const remarkSidenotes: Plugin<[], Root> = function () {
  enableSidenoteBlocks(this)
  return (tree, file) => {
    // CommonMark consumes the entire line as HTML when a range marker starts it.
    const lineStarts: number[] = []
    visit(tree, ["html", "containerDirective"] as const, (node) => {
      if (node.type === "containerDirective") return SKIP
      if (markerBeforeText.test(node.value) && node.position?.start.offset !== undefined) {
        lineStarts.push(node.position.start.offset)
      }
    })
    let source = file.toString()
    const prefixEnds = new Set<number>()
    const parse = (input: string, prelude = "") => {
      const parsed = this.parse(prelude + input) as Root
      if (prefixEnds.size) {
        visit(parsed, "text", (node) => {
          const end = node.position?.end.offset
          // The HTML marker starts the next node, so the inserted prefix ends this text node.
          if (end !== undefined && prefixEnds.has(end - prelude.length) && node.value.endsWith(paragraphPrefix)) {
            node.value = node.value.slice(0, -paragraphPrefix.length)
          }
        })
      }
      return parsed
    }
    if (lineStarts.length) {
      for (const start of lineStarts.sort((a, b) => a - b)) {
        const offset = start + prefixEnds.size * paragraphPrefix.length
        source = source.slice(0, offset) + paragraphPrefix + source.slice(offset)
        prefixEnds.add(offset + paragraphPrefix.length)
      }
      tree.children = parse(source).children
    }

    const partsByKey = new Map<string, SidenoteParts>()
    const getParts = (id: string) => {
      const existing = partsByKey.get(id)
      if (existing) return existing
      const parts: SidenoteParts = { opens: [], closes: [], definitions: [] }
      partsByKey.set(id, parts)
      return parts
    }
    visit(tree, ["html", "containerDirective"] as const, (node) => {
      if (node.type === "containerDirective") {
        const id = node.attributes?.id
        if (id && validKey.test(id)) getParts(id).definitions.push(node)
        else file.message("旁注键须由字母或数字组成，例如 {#字节序}。", node)
        return SKIP
      }
      const range = marker.exec(node.value)
      if (range) getParts(range[2])[range[1] ? "closes" : "opens"].push(node)
    })
    const bodies = new Map<string, ContainerDirective>()
    for (const [id, { opens, closes, definitions }] of partsByKey) {
      const [opening] = opens
      const [closing] = closes
      const [definition] = definitions
      if (definition && !definition.data?.position?.closing) {
        file.message("旁注 " + id + " 需要结束围栏。", definition)
        continue
      }
      if (
        opens.length !== 1 ||
        closes.length !== 1 ||
        definitions.length !== 1 ||
        !definition.children.length ||
        (opening.position?.start.offset ?? 0) >= (closing.position?.start.offset ?? 0)
      ) {
        file.message("旁注 " + id + " 需要一组起止标记和一份非空定义。", opening ?? closing ?? definition)
        continue
      }
      bodies.set(id, definition)
    }

    resolveSharedFootnotes(tree, source, bodies, parse)
    for (const [id, body] of bodies) scopeHeadings(body, id)

    renderSidenotes(tree, bodies)
  }
}
