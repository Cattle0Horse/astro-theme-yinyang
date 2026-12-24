import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { basename, dirname, extname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".astro"])
const BANNED_NAMES = new Set(["util", "utils", "helper", "helpers", "common", "shared", "manager"])
const NODE_AND_HOST_PACKAGES = new Set([
  "fs",
  "path",
  "url",
  "crypto",
  "os",
  "module",
  "child_process",
  "sharp",
  "satori",
  "@resvg/resvg-js",
  "subset-font",
  "budoux",
  "rolldown",
  "astro:content",
  "astro/loaders",
  "@astrojs/rss"
])
const BROWSER_FORBIDDEN_PACKAGES = new Set([...NODE_AND_HOST_PACKAGES, "@astrojs/markdown-remark"])
const FORBIDDEN_THEME_PACKAGES = new Set(["react", "react-dom", "react-dom/server", "@astrojs/react", "lucide-react"])
const FORBIDDEN_PACKAGE_FILES = new Set([".agents", "justfile", "prek.toml", ".rumdl.toml", "tests", "starter", "src/content", "src/content.config.ts"])
const SSR_COMPONENT_TS = new Set(["src/components/header/navigation.ts"])
const ALLOWED_ROOT_SRC_FILES = new Set(["src/integration.ts", "src/collections.ts", "src/content.config.ts", "src/site.config.ts", "src/inline-reading.d.ts"])
const PROTOCOL_MODULE = "src/lib/client/runtime/protocol.ts"

function toPosix(path) {
  return path.replaceAll("\\", "/")
}

function lineNumberAt(text, offset) {
  let line = 1
  for (let index = 0; index < offset && index < text.length; index++) {
    if (text[index] === "\n") line++
  }
  return line
}

function extractImportsFromScript(filePath, scriptText, lineOffset = 0) {
  const kind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : filePath.endsWith(".ts") || filePath.endsWith(".mts") || filePath.endsWith(".cts") || filePath.endsWith(".astro")
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS
  const sourceFile = ts.createSourceFile(filePath, scriptText, ts.ScriptTarget.ES2022, true, kind)
  const imports = []

  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push({
        specifier: node.moduleSpecifier.text,
        line: lineOffset + sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        sideEffectOnly: ts.isImportDeclaration(node) && !node.importClause
      })
      return
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
      imports.push({
        specifier: node.arguments[0].text,
        line: lineOffset + sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        sideEffectOnly: false
      })
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return imports
}

export function extractImports(filePath, content) {
  if (!filePath.endsWith(".astro")) {
    return extractImportsFromScript(filePath, content, 0)
  }

  const normalized = content.replace(/\r\n/gu, "\n")
  const imports = []

  if (normalized.startsWith("---\n")) {
    const closeIndex = normalized.indexOf("\n---", 4)
    if (closeIndex !== -1) {
      const frontmatter = normalized.slice(4, closeIndex)
      imports.push(...extractImportsFromScript(filePath, frontmatter, 1))
    }
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/giu
  for (const match of normalized.matchAll(scriptRegex)) {
    const attrs = match[1] ?? ""
    if (/\bis:inline\b/u.test(attrs) || /\btype=["']application\/ld\+json["']/u.test(attrs)) continue
    const body = match[2] ?? ""
    const bodyStart = (match.index ?? 0) + match[0].indexOf(body)
    const offset = lineNumberAt(normalized, bodyStart) - 1
    imports.push(...extractImportsFromScript(filePath, body, offset))
  }

  return imports
}

async function listSrcFiles(rootDir) {
  const srcDir = join(rootDir, "src")
  if (!existsSync(srcDir)) return { files: [], directories: [] }

  const files = []
  const directories = []

  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = join(directory, entry.name)
      const rel = toPosix(relative(rootDir, fullPath))
      if (rel === "src/content" || rel.startsWith("src/content/")) continue
      if (entry.isDirectory()) {
        directories.push(rel)
        await walk(fullPath)
      } else if (entry.isFile() && CODE_EXTENSIONS.has(extname(entry.name))) {
        files.push(fullPath)
      }
    }
  }

  await walk(srcDir)
  return { files: files.sort(), directories: directories.sort() }
}

function classifyLayer(rel) {
  if (rel === "src/integration.ts") return "integration"
  if (rel === "src/collections.ts") return "collections"
  if (rel === "src/content.config.ts") return "content-config"
  if (rel === "src/site.config.ts") return "config"
  if (rel === "src/inline-reading.d.ts") return "ambient"
  if (rel.startsWith("src/routes/")) return "routes"
  if (rel.startsWith("src/layouts/")) return "layouts"
  if (rel.startsWith("src/components/")) return "components"
  if (rel.startsWith("src/lib/server/")) return "lib-server"
  if (rel.startsWith("src/lib/markdown/")) return "lib-markdown"
  if (rel.startsWith("src/lib/client/")) {
    return rel.slice("src/lib/client/".length).includes("/") ? "lib-client" : "lib-client-root-invalid"
  }
  if (rel.startsWith("src/lib/")) return "lib-root-invalid"
  if (rel.startsWith("src/styles/")) return "styles"
  if (rel.startsWith("src/assets/")) return "assets"
  return "src-root-invalid"
}

const ALLOWED_LOCAL_TARGETS = {
  routes: new Set(["routes", "layouts", "components", "lib-server", "lib-markdown", "lib-client", "config", "assets", "styles"]),
  layouts: new Set(["layouts", "components", "lib-server", "lib-markdown", "lib-client", "config", "styles"]),
  components: new Set(["components", "lib-server", "lib-markdown", "lib-client", "config", "styles"]),
  "lib-server": new Set(["lib-server", "lib-markdown", "config", "assets"]),
  "lib-markdown": new Set(["lib-markdown"]),
  "lib-client": new Set(["lib-client"]),
  integration: new Set(["lib-server", "lib-markdown", "config"]),
  collections: new Set(["collections"]),
  "content-config": new Set(["collections"]),
  config: new Set(["config"]),
  ambient: new Set(["ambient"])
}

function isBrowserScript(rel) {
  if (rel.startsWith("src/lib/client/")) return true
  if (rel.startsWith("src/layouts/") && rel.endsWith(".ts")) return true
  if (rel.startsWith("src/components/") && (rel.endsWith(".ts") || rel.endsWith(".tsx"))) {
    return !SSR_COMPONENT_TS.has(rel)
  }
  return false
}

function isForbiddenPackage(specifier, forbiddenSet) {
  if (specifier.startsWith("node:")) return true
  const base = specifier.split("?", 1)[0]
  return forbiddenSet.has(base)
}

function resolveRelativeTarget(rootDir, fromFile, rawSpecifier) {
  const clean = rawSpecifier.split("?", 1)[0]
  const raw = resolve(dirname(fromFile), clean)
  const candidates = [raw, `${raw}.ts`, `${raw}.tsx`, `${raw}.astro`, `${raw}.mjs`, `${raw}.js`, join(raw, "index.ts"), join(raw, "index.tsx")]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return toPosix(relative(rootDir, candidate))
  }
  return toPosix(relative(rootDir, raw))
}

function findCycles(adjacency) {
  const visited = new Set()
  const active = new Set()
  const cycles = []

  function dfs(node, stack) {
    visited.add(node)
    active.add(node)
    for (const next of adjacency.get(node) ?? []) {
      if (active.has(next)) {
        const start = stack.indexOf(next)
        cycles.push([...stack.slice(start), next])
      } else if (!visited.has(next)) {
        dfs(next, [...stack, next])
      }
    }
    active.delete(node)
  }

  for (const node of [...adjacency.keys()].sort()) {
    if (!visited.has(node)) dfs(node, [node])
  }
  return cycles
}

async function checkPackageFilesManifest(rootDir, errors) {
  const pkgPath = join(rootDir, "package.json")
  if (!existsSync(pkgPath)) return
  let manifest
  try {
    manifest = JSON.parse(await readFile(pkgPath, "utf8"))
  } catch (error) {
    errors.push(`package.json: JSON 解析失败 (${error instanceof Error ? error.message : String(error)})`)
    return
  }
  if (!Array.isArray(manifest.files)) return
  for (const entry of manifest.files) {
    if (typeof entry !== "string") continue
    const normalized = entry.replace(/\/+$/u, "")
    for (const forbidden of FORBIDDEN_PACKAGE_FILES) {
      if (normalized === forbidden || normalized.startsWith(`${forbidden}/`)) {
        errors.push(`package.json: files 白名单禁止包含开发/私有路径 (${entry})`)
      }
    }
  }
}

export async function checkBoundaries(rootDir) {
  const errors = []
  await checkPackageFilesManifest(rootDir, errors)

  const { files, directories } = await listSrcFiles(rootDir)

  for (const dir of directories) {
    const name = basename(dir).toLowerCase()
    if (BANNED_NAMES.has(name)) {
      errors.push(`${dir}: 禁止使用空泛目录名 "${name}"`)
    }
  }

  const adjacency = new Map()
  const codeFileSet = new Set(files.map((file) => toPosix(relative(rootDir, file))))

  for (const file of files) {
    const rel = toPosix(relative(rootDir, file))
    const layer = classifyLayer(rel)

    const stem = basename(rel, extname(rel))
      .replace(/\.inline$/u, "")
      .toLowerCase()
    if (BANNED_NAMES.has(stem)) {
      errors.push(`${rel}: 禁止使用空泛模块名 "${stem}"`)
    }

    if (layer === "lib-root-invalid") {
      errors.push(`${rel}: src/lib/ 根目录禁止散落模块，请归入 src/lib/server/、src/lib/markdown/ 或 src/lib/client/`)
    } else if (layer === "lib-client-root-invalid") {
      errors.push(`${rel}: src/lib/client/ 根目录禁止散落模块，请归入领域子目录（如 runtime/、appearance/、reading/、sidenotes/、images/、annotations/）`)
    } else if (layer === "src-root-invalid" && !ALLOWED_ROOT_SRC_FILES.has(rel)) {
      errors.push(`${rel}: src/ 根目录仅允许保留主题入口文件`)
    }

    const content = await readFile(file, "utf8")
    if (isBrowserScript(rel) && rel !== PROTOCOL_MODULE) {
      if (/\bnew\s+CustomEvent\b/u.test(content)) {
        errors.push(`${rel}: 禁止直接构造 CustomEvent，请通过 ${PROTOCOL_MODULE} 的 emitAppEvent 派发强类型事件`)
      }
      if (/\bSymbol\.for\s*\(/u.test(content)) {
        errors.push(`${rel}: 禁止直接使用 Symbol.for，请通过 ${PROTOCOL_MODULE} 的注册表 API 管理跨模块状态`)
      }
    }
    const imports = extractImports(file, content)
    const edges = new Set()

    for (const { specifier, line, sideEffectOnly } of imports) {
      if (!specifier.startsWith(".")) {
        const pkgBase = specifier.split("?", 1)[0]
        if (FORBIDDEN_THEME_PACKAGES.has(pkgBase)) {
          errors.push(`${rel}:${line}: 主题源码禁止引入 React 运行时或绑定依赖 "${specifier}"`)
        }
        if (isBrowserScript(rel) && isForbiddenPackage(specifier, BROWSER_FORBIDDEN_PACKAGES)) {
          errors.push(`${rel}:${line}: 浏览器端模块禁止导入 Node 或构建专用依赖 "${specifier}"`)
        }
        if (layer === "lib-markdown" && isForbiddenPackage(specifier, NODE_AND_HOST_PACKAGES)) {
          errors.push(`${rel}:${line}: src/lib/markdown/ 禁止导入 Node 或 Astro 宿主依赖 "${specifier}"`)
        }
        continue
      }

      const target = resolveRelativeTarget(rootDir, file, specifier)
      if (!target.startsWith("src/")) {
        errors.push(`${rel}:${line}: src/ 模块禁止导入 src/ 之外的本地路径 (${target})`)
        continue
      }

      if (specifier.endsWith("?inline-reading") && !target.endsWith(".inline.ts")) {
        errors.push(`${rel}:${line}: ?inline-reading 内联脚本必须以 .inline.ts 结尾 (${target})`)
      }

      if (sideEffectOnly && !target.endsWith(".css")) {
        errors.push(`${rel}:${line}: 禁止无绑定本地副作用导入，请显式调用导出的 install*() 函数 (${target})`)
      }

      if (codeFileSet.has(target)) {
        edges.add(target)
      }

      const targetLayer = classifyLayer(target)
      const allowed = ALLOWED_LOCAL_TARGETS[layer]
      if (allowed && !allowed.has(targetLayer)) {
        errors.push(`${rel}:${line}: 分层越界 ${layer} -> ${targetLayer} (${target})`)
      }

      if (isBrowserScript(rel) && targetLayer === "lib-server") {
        errors.push(`${rel}:${line}: 浏览器端脚本禁止导入构建期模块 (${target})`)
      }
    }

    adjacency.set(rel, [...edges].sort())
  }

  for (const cycle of findCycles(adjacency)) {
    errors.push(`循环依赖：${cycle.join(" -> ")}`)
  }

  return { ok: errors.length === 0, errors, checkedFiles: files.length }
}

async function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
  const result = await checkBoundaries(rootDir)
  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR: ${error}`)
    process.exitCode = 1
    return
  }
  console.log(`boundaries-check: ${result.checkedFiles} files verified, 0 violations`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
