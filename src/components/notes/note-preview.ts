import { loadNotePlace } from "./note-place"

export interface PreviewLine {
  paragraph: HTMLParagraphElement
  excerpt?: HTMLElement
}

const leadSelector = ":scope > :is(p, h1, h2, h3, h4, h5, h6), :scope > blockquote > p"

// A brief shows the first paragraph, even if the full note starts with a heading.
function paragraphOf(body: Element) {
  return body.querySelector("p")
}

export interface NoteItem {
  entry: HTMLElement
  body: HTMLElement
  key: string
  button: HTMLButtonElement
  line?: PreviewLine
}

export function prepareItem(entry: HTMLElement): NoteItem {
  const body = entry.querySelector<HTMLElement>(".reading")!
  const button = entry.querySelector<HTMLButtonElement>(".entry-toggle")!
  const item: NoteItem = { entry, body, button, key: entry.dataset.entryPreview! }
  const excerpt = entry.querySelector<HTMLElement>(":scope > .brief-excerpt")
  if (excerpt || entry.hasAttribute("data-wrap-check")) {
    const paragraph = paragraphOf(body)
    if (paragraph) item.line = { paragraph, excerpt: excerpt ?? undefined }
  }
  button.disabled = false
  return item
}

function showingBrief(preview: Element) {
  // During a collapse the full layout stays mounted until the last frame.
  return !!preview.querySelector(':scope > header > .entry-toggle[aria-expanded="false"]')
}

export function matchNoteText(preview: HTMLElement, detail: HTMLElement, title: HTMLElement, returning: boolean) {
  const body = preview.querySelector<HTMLElement>(".reading")
  if (!body) return
  const first = preview.closest(".note-stream")?.querySelector<HTMLElement>(".note-month")
  const brief = returning ? loadNotePlace(first)?.brief.includes(preview.dataset.entryPreview!) : showingBrief(preview)
  const leadOf = (root: Element) => (brief ? paragraphOf(root) : root.querySelector<HTMLElement>(leadSelector))
  const lead = leadOf(body)
  const text = lead?.textContent?.trim()
  if (!lead || !text || lead.closest("[data-footnotes], [hidden]:not(.reading)") || lead.querySelector("img, video, iframe, svg, .katex")) return

  // On return, the excerpt only exists after the timeline has mounted.
  const visible = () => (showingBrief(preview) ? (preview.querySelector<HTMLElement>(":scope > .brief-excerpt") ?? body) : lead)
  if (title.textContent?.trim() === text) return { name: "entry-title", visible, detail: title }
  const content = detail.querySelector(".reading")
  const match = content && leadOf(content)
  if (match?.textContent?.trim() === text) return { name: "entry-text", visible, detail: match }
}
