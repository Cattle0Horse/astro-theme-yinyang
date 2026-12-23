const snapshotKey = Symbol.for("yinyang.note-month-html")

export function saveMonthSnapshot(group: HTMLElement, html = group.outerHTML) {
  Reflect.set(group, snapshotKey, html)
}

export function takeMonthSnapshot(group: HTMLElement) {
  const html = Reflect.get(group, snapshotKey)
  Reflect.deleteProperty(group, snapshotKey)
  return typeof html === "string" ? html : undefined
}
