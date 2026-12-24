import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ArrowDown, ArrowUp, Check, CircleAlert, Copy, LoaderCircle, Monitor, Moon, Sun } from "lucide-react"
import { svgToIcon } from "morphicons/adapters"
import type { Plugin } from "rolldown"

const VIRTUAL_ID = "virtual:yinyang-morph-icons"
const RESOLVED_ID = "\0" + VIRTUAL_ID

function compileIcon(icon: typeof Copy) {
  return svgToIcon(renderToStaticMarkup(createElement(icon)))
}

function buildModule() {
  const copyIcons = {
    idle: compileIcon(Copy),
    pending: compileIcon(LoaderCircle),
    success: compileIcon(Check),
    error: compileIcon(CircleAlert)
  }
  const appearanceIcons = {
    light: compileIcon(Sun),
    dark: compileIcon(Moon),
    system: compileIcon(Monitor)
  }
  const scrollIcons = {
    down: compileIcon(ArrowDown),
    up: compileIcon(ArrowUp)
  }
  return [
    `export const copyIcons = ${JSON.stringify(copyIcons)}`,
    `export const appearanceIcons = ${JSON.stringify(appearanceIcons)}`,
    `export const scrollIcons = ${JSON.stringify(scrollIcons)}`
  ].join("\n")
}

export function morphIconsPlugin(): Plugin {
  let cached: string | undefined
  return {
    name: "yinyang:morph-icons",
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
    },
    load(id) {
      if (id !== RESOLVED_ID) return
      return (cached ??= buildModule())
    }
  }
}
