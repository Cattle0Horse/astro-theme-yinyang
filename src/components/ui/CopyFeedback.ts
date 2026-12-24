import { createElement } from "react"
import { readingIconIds } from "../../lib/server/reading-icons"

function iconUse(id: string, className: string) {
  return createElement("svg", { className, viewBox: "0 0 24 24", "aria-hidden": true }, createElement("use", { href: "#" + id }))
}

export function CopyFeedback() {
  return createElement(
    "span",
    { className: "copy-feedback", "aria-hidden": true },
    iconUse(readingIconIds.copy, "copy-idle"),
    iconUse(readingIconIds.loaderCircle, "copy-pending"),
    iconUse(readingIconIds.check, "copy-success"),
    iconUse(readingIconIds.circleAlert, "copy-error")
  )
}
