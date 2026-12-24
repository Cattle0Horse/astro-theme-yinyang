import { takeRegistry, writeRegistry } from "../../lib/client/runtime/protocol"

export function saveMonthSnapshot(group: HTMLElement, html = group.outerHTML) {
  writeRegistry(group, "note-month-html", html)
}

export function takeMonthSnapshot(group: HTMLElement) {
  const html = takeRegistry<string>(group, "note-month-html")
  return typeof html === "string" ? html : undefined
}
