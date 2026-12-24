import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SUPPORTED_CONFIGS = ["prek.toml", ".rumdl.toml", ".oxfmtrc.json", ".oxlintrc.json"]

function normalizeRelPath(rootDir, inputPath) {
  const full = resolve(rootDir, inputPath)
  return relative(rootDir, full).replaceAll("\\", "/")
}

function resolveSchemaRef(rootSchema, node) {
  if (!node || typeof node !== "object") return node
  if (typeof node.$ref !== "string" || !node.$ref.startsWith("#/")) return node
  let current = rootSchema
  for (const part of node.$ref.slice(2).split("/")) {
    const key = part.replaceAll("~1", "/").replaceAll("~0", "~")
    if (!current || typeof current !== "object" || !(key in current)) return node
    current = current[key]
  }
  return current
}

function collectObjectSchemas(rootSchema, rawNode, seen = new Set()) {
  const node = resolveSchemaRef(rootSchema, rawNode)
  if (!node || typeof node !== "object" || seen.has(node)) return []
  seen.add(node)

  const candidates = []
  if (node.properties && typeof node.properties === "object") candidates.push(node)
  for (const combiner of ["allOf", "anyOf", "oneOf"]) {
    if (Array.isArray(node[combiner])) {
      for (const branch of node[combiner]) {
        candidates.push(...collectObjectSchemas(rootSchema, branch, seen))
      }
    }
  }
  return candidates
}

function isDeprecatedNode(rootSchema, rawNode) {
  const node = resolveSchemaRef(rootSchema, rawNode)
  if (!node || typeof node !== "object") return undefined
  if (node.deprecated === true || typeof node.deprecationMessage === "string") {
    return typeof node.deprecationMessage === "string" ? node.deprecationMessage : "schema 标记为已弃用"
  }
  return undefined
}

export function checkJsonConfigAgainstSchema(config, schema, configLabel) {
  const errors = []

  function validateObject(value, schemaNode, pathPrefix, allowRootSchemaKey) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return
    const candidates = collectObjectSchemas(schema, schemaNode)
    if (!candidates.length) return

    const mergedProperties = new Map()
    let allowsAdditional = false
    for (const candidate of candidates) {
      if (candidate.additionalProperties === true || (candidate.additionalProperties && typeof candidate.additionalProperties === "object")) {
        allowsAdditional = true
      }
      for (const [key, propSchema] of Object.entries(candidate.properties ?? {})) {
        mergedProperties.set(key, propSchema)
      }
    }

    for (const [key, entryValue] of Object.entries(value)) {
      if (allowRootSchemaKey && key === "$schema") continue
      const fieldPath = pathPrefix ? `${pathPrefix}.${key}` : key
      if (!mergedProperties.has(key)) {
        if (!allowsAdditional) {
          errors.push(`${configLabel}: 未知或已移除的配置项 "${fieldPath}"`)
        }
        continue
      }

      const propSchema = mergedProperties.get(key)
      const deprecation = isDeprecatedNode(schema, propSchema)
      if (deprecation) {
        errors.push(`${configLabel}: 已过时的配置项 "${fieldPath}" (${deprecation})`)
      }

      const resolvedProp = resolveSchemaRef(schema, propSchema)
      if (Array.isArray(entryValue) && resolvedProp?.items) {
        entryValue.forEach((item, index) => {
          validateObject(item, resolvedProp.items, `${fieldPath}[${index}]`, false)
        })
      } else if (entryValue && typeof entryValue === "object" && !Array.isArray(entryValue)) {
        validateObject(entryValue, propSchema, fieldPath, false)
      }
    }
  }

  validateObject(config, schema, "", true)
  return errors
}

async function checkJsonConfigFile(rootDir, relativePath) {
  const fullPath = join(rootDir, relativePath)
  if (!existsSync(fullPath)) return { checked: false, errors: [] }

  const errors = []
  let config
  try {
    config = JSON.parse(await readFile(fullPath, "utf8"))
  } catch (error) {
    return { checked: true, errors: [`${relativePath}: JSON 解析失败 (${error instanceof Error ? error.message : String(error)})`] }
  }

  if (typeof config?.$schema !== "string" || !config.$schema) {
    errors.push(`${relativePath}: 缺少 "$schema" 声明，无法校验未知或已过时配置项`)
    return { checked: true, errors }
  }

  if (!config.$schema.startsWith(".")) {
    return { checked: true, errors }
  }

  const schemaPath = resolve(dirname(fullPath), config.$schema)
  if (!existsSync(schemaPath)) {
    errors.push(`${relativePath}: "$schema" 指向的本地文件不存在 (${config.$schema})`)
    return { checked: true, errors }
  }

  const schema = JSON.parse(await readFile(schemaPath, "utf8"))
  errors.push(...checkJsonConfigAgainstSchema(config, schema, relativePath))
  return { checked: true, errors }
}

async function checkPrekConfig(rootDir, relativePath = "prek.toml") {
  const fullPath = join(rootDir, relativePath)
  if (!existsSync(fullPath)) return { checked: false, errors: [] }

  const errors = []
  const content = await readFile(fullPath, "utf8")
  if (!/^#:schema\s+\S+/mu.test(content)) {
    errors.push(`${relativePath}: 缺少顶部 "#:schema" 声明`)
  }

  const result = spawnSync("prek", ["validate-config", "--full", relativePath], { cwd: rootDir, encoding: "utf8", windowsHide: true })
  if (result.error) {
    errors.push(`${relativePath}: 无法执行 prek (${result.error.message})`)
    return { checked: true, errors }
  }

  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim()
  if (result.status !== 0) {
    errors.push(`${relativePath}: prek validate-config 校验失败:\n${combined}`)
    return { checked: true, errors }
  }

  // prek validate-config exits 0 on unexpected/deprecated config warnings; fail fast on any warning line.
  const warningLines = combined
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => /^(?:warning:|warn:)/iu.test(line) || /\bdeprecated\b/iu.test(line))
  for (const warning of warningLines) {
    errors.push(`${relativePath}: 检测到配置告警或已弃用项: ${warning}`)
  }

  return { checked: true, errors }
}

async function checkRumdlConfig(rootDir, relativePath = ".rumdl.toml") {
  const fullPath = join(rootDir, relativePath)
  if (!existsSync(fullPath)) return { checked: false, errors: [] }

  const errors = []
  const content = await readFile(fullPath, "utf8")
  if (!/^#:schema\s+\S+/mu.test(content)) {
    errors.push(`${relativePath}: 缺少顶部 "#:schema" 声明`)
  }
  if (/^\s*extends\s*=\s*["'](?:~|[A-Za-z]:[\\/]|\/)/mu.test(content)) {
    errors.push(`${relativePath}: 禁止通过 extends 依赖本机绝对路径或用户主目录配置，请保持仓库自包含`)
  }

  // Validate only .rumdl.toml via --stdin without scanning repository Markdown files.
  const result = spawnSync("rumdl", ["check", "--deny-config-warnings", "--config", fullPath, "--stdin"], {
    cwd: rootDir,
    input: "# ok\n",
    encoding: "utf8",
    windowsHide: true
  })
  if (result.error) {
    errors.push(`${relativePath}: 无法执行 rumdl (${result.error.message})`)
    return { checked: true, errors }
  }

  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim()
  if (result.status === 2 || /\[config warning\]/iu.test(combined)) {
    errors.push(`${relativePath}: rumdl 检测到未知或已过时配置项:\n${combined}`)
  }

  return { checked: true, errors }
}

async function checkSingleConfig(rootDir, relativePath) {
  if (relativePath === "prek.toml") return checkPrekConfig(rootDir, relativePath)
  if (relativePath === ".rumdl.toml") return checkRumdlConfig(rootDir, relativePath)
  if (relativePath === ".oxfmtrc.json" || relativePath === ".oxlintrc.json") return checkJsonConfigFile(rootDir, relativePath)
  return { checked: false, errors: [] }
}

export async function checkConfigs(rootDir, targetFiles = []) {
  const normalized = [...new Set(targetFiles.map((file) => normalizeRelPath(rootDir, file)))]
  const targets = normalized.length === 0 || normalized.some((file) => file.endsWith("/check-configs.mjs") || file === "check-configs.mjs") ? SUPPORTED_CONFIGS : normalized
  const checked = []
  const errors = []

  for (const target of targets) {
    const outcome = await checkSingleConfig(rootDir, target)
    if (outcome.checked) checked.push(target)
    errors.push(...outcome.errors)
  }

  return { ok: errors.length === 0, errors, checked, checkedCount: checked.length }
}

async function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
  const targets = process.argv.slice(2)
  const result = await checkConfigs(rootDir, targets)
  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR: ${error}`)
    process.exitCode = 1
    return
  }
  console.log(`configs-check: ${result.checkedCount} config file(s) verified (${result.checked.join(", ") || "none"}), 0 warnings/errors`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
