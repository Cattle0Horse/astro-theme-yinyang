import type { Element, Properties } from "hast"
import { visit } from "unist-util-visit"
import { codeFoldThreshold } from "./code-block.ts"
import { readingIconIds } from "./reading-icons.ts"

function svgUse(id: string, className?: string): Element {
  return {
    type: "element",
    tagName: "svg",
    properties: {
      ...(className ? { className: [className] } : {}),
      viewBox: "0 0 24 24",
      ariaHidden: "true"
    },
    children: [
      {
        type: "element",
        tagName: "use",
        properties: { href: "#" + id },
        children: []
      }
    ]
  }
}

function iconButton(label: string, attributes: Properties, children: Element[]): Element {
  return {
    type: "element",
    tagName: "button",
    properties: {
      type: "button",
      ariaLabel: label,
      dataTooltip: label,
      className: ["icon-button"],
      ...attributes
    },
    children
  }
}

function actionButton(label: string, action: "copy" | "lines" | "wrap", icon: Element): Element {
  return iconButton(
    label,
    {
      dataReadingAction: action,
      ...(action !== "copy" ? { ariaPressed: "false" } : {})
    },
    [icon]
  )
}

function copyFeedback(): Element {
  return {
    type: "element",
    tagName: "span",
    properties: { className: ["copy-feedback"], ariaHidden: "true" },
    children: [
      svgUse(readingIconIds.copy, "copy-idle"),
      svgUse(readingIconIds.loaderCircle, "copy-pending"),
      svgUse(readingIconIds.check, "copy-success"),
      svgUse(readingIconIds.circleAlert, "copy-error")
    ]
  }
}

function copyControl(label: string): Element {
  return {
    type: "element",
    tagName: "span",
    properties: { className: ["inline-flex", "items-center"] },
    children: [
      actionButton(label, "copy", copyFeedback()),
      {
        type: "element",
        tagName: "span",
        properties: { role: "status", className: ["sr-only"] },
        children: []
      }
    ]
  }
}

function codeLanguage(pre: Element) {
  if (typeof pre.properties.dataLanguage === "string") return pre.properties.dataLanguage
  const code = pre.children.find((node): node is Element => node.type === "element" && node.tagName === "code")
  const classes = code?.properties.className
  return Array.isArray(classes)
    ? classes
        .find((value) => typeof value === "string" && value.startsWith("language-"))
        ?.toString()
        .slice(9)
    : undefined
}

function mathSource(display: Element) {
  let source = ""
  visit(display, "element", (node) => {
    if (node.tagName !== "annotation" || node.properties.encoding !== "application/x-tex") return
    visit(node, "text", ({ value }) => {
      source += value
    })
    return "skip"
  })
  return source
}

export function addMathControls(display: Element) {
  if (display.properties.dataMathControls !== undefined) return false
  const formula = display.children.find((child): child is Element => child.type === "element" && Array.isArray(child.properties.className) && child.properties.className.includes("katex"))
  if (!formula) return false
  if (!mathSource(formula)) return false
  display.properties.dataMathBlock = ""
  formula.children.push({
    type: "element",
    tagName: "span",
    properties: { className: ["math-actions"], dataEnhancement: "" },
    children: [copyControl("复制公式")]
  })
  display.properties.dataMathControls = ""
  return true
}

export function addCodeControls(block: Element, pre: Element, index: number) {
  pre.properties.tabIndex ??= 0
  const language = codeLanguage(pre)
  let code = ""
  visit(pre, "text", ({ value }) => {
    code += value
  })
  const lines = code.trimEnd().split("\n").length
  const toolbar: Element = {
    type: "element",
    tagName: "div",
    properties: { className: language ? ["code-actions", "code-toolbar"] : ["code-actions"], dataCodeActions: "" },
    children: [
      ...(language ? [{ type: "element" as const, tagName: "span", properties: { className: ["code-language"] }, children: [{ type: "text" as const, value: language }] }] : []),
      {
        type: "element",
        tagName: "div",
        properties: { dataCodeControls: "" },
        children: [actionButton("显示行号", "lines", svgUse(readingIconIds.listOrdered)), actionButton("开启自动换行", "wrap", svgUse(readingIconIds.wrapText)), copyControl("复制代码")]
      }
    ]
  }
  block.children.unshift(toolbar)
  if (lines <= codeFoldThreshold) return false
  pre.properties.dataCollapsed = ""
  pre.properties.dataCodeIndex = index
  block.children.push({
    type: "element",
    tagName: "div",
    properties: { className: ["code-fold"], dataCodeFold: "" },
    children: [
      {
        type: "element",
        tagName: "button",
        properties: {
          type: "button",
          className: ["code-fold-button", "icon-button"],
          dataCodeLines: lines,
          ariaExpanded: "false"
        },
        children: [svgUse(readingIconIds.chevronDown), { type: "element", tagName: "span", properties: {}, children: [{ type: "text", value: "展开全部 (" + lines + " 行)" }] }]
      }
    ]
  })
  return true
}

export function tableControls(table: Element): Element[] {
  if (typeof table.properties.dataTableMarkdown !== "string") {
    const rows: Element[] = []
    visit(table, "element", (node) => {
      if (node !== table && node.tagName === "table") return "skip"
      if (node.tagName === "tr") rows.push(node)
    })
    const width = Math.max(0, ...rows.map((row) => row.children.filter((cell) => cell.type === "element").length))
    if (!width) return []
    const cells = (row: Element) => row.children.filter((cell): cell is Element => cell.type === "element" && (cell.tagName === "td" || cell.tagName === "th"))
    const format = (values: string[]) => "| " + values.join(" | ") + " |"
    const data = rows.map((row) => {
      const values = cells(row)
      return format(
        Array.from({ length: width }, (_, index) => {
          let value = ""
          if (values[index])
            visit(values[index], "text", (text) => {
              value += text.value
            })
          return value
            .replaceAll("|", "\\|")
            .replace(/\s*\r?\n\s*/gu, " ")
            .trim()
        })
      )
    })
    const heading = cells(rows[0])
    data.splice(
      1,
      0,
      format(
        Array.from({ length: width }, (_, index) => {
          const properties = heading[index]?.properties
          const alignment = typeof properties?.style === "string" ? /(?:^|;)\s*text-align:\s*(left|center|right)\b/u.exec(properties.style)?.[1] : undefined
          const value = alignment ?? properties?.align
          return value === "center" ? ":---:" : value === "right" ? "---:" : value === "left" ? ":---" : "---"
        })
      )
    )
    table.properties.dataTableMarkdown = data.join("\n")
  }
  return [
    {
      type: "element",
      tagName: "div",
      properties: { className: ["table-actions"], dataEnhancement: "" },
      children: [copyControl("复制 Markdown 表格")]
    }
  ]
}
