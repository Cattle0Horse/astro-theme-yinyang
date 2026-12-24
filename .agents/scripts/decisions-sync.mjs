import { readdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const VALID_STATUSES = new Set(["proposed", "accepted", "superseded", "rejected"])

const DECISION_FILE_PATTERN = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/u
const BEGIN_MARKER = "<!-- BEGIN:INDEX -->"
const END_MARKER = "<!-- END:INDEX -->"

const DEFAULT_INDEX_HEADER = `# 架构决策档案

本目录存放跨模块架构权衡、否决方案与重审触发条件。现行规范以 [../spec/](../spec/) 为准；仅在做架构变更、重构或质疑既有约束时查阅本目录。

- \`proposed\`、\`superseded\`、\`rejected\` 均不构成当前约束；
- 未命中某条 \`accepted\` 决策的“重审触发条件”前遵守既有结论；命中后先提出讨论再改动；
- 新增或变更决策遵循 [decision-writing](../skills/decision-writing/SKILL.md)。

${BEGIN_MARKER}
${END_MARKER}
`

function unquote(value) {
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function parseFrontmatter(content) {
  const normalized = content.replace(/\r\n/gu, "\n")
  if (!normalized.startsWith("---\n")) {
    return { error: "缺少 YAML frontmatter 起始分隔符 `---`" }
  }
  const closingIndex = normalized.indexOf("\n---\n", 4)
  const closingAtEnd = closingIndex === -1 && normalized.endsWith("\n---") ? normalized.length - 4 : closingIndex
  if (closingAtEnd === -1) {
    return { error: "缺少 YAML frontmatter 结束分隔符 `---`" }
  }

  const block = normalized.slice(4, closingAtEnd)
  const fields = {}
  let currentListKey = null

  for (const rawLine of block.split("\n")) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith("#")) continue

    if (currentListKey && /^\s+-\s+/u.test(rawLine)) {
      const item = unquote(rawLine.replace(/^\s+-\s+/u, ""))
      if (item) fields[currentListKey].push(item)
      continue
    }

    currentListKey = null
    const match = /^([a-zA-Z0-9_-]+):(?:\s*(.*))?$/u.exec(rawLine)
    if (!match) {
      return { error: `无法解析 frontmatter 行：${rawLine}` }
    }

    const [, key, rawValue = ""] = match
    const value = rawValue.trim()
    if (value === "") {
      fields[key] = []
      currentListKey = key
    } else if (value.startsWith("[") && value.endsWith("]")) {
      const inner = value.slice(1, -1).trim()
      fields[key] = inner
        ? inner
            .split(",")
            .map((part) => unquote(part))
            .filter(Boolean)
        : []
    } else {
      fields[key] = unquote(value)
    }
  }

  return { fields }
}

function toStringList(value) {
  if (value === undefined) return []
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string" && item.trim() !== "")
  if (typeof value === "string" && value.trim() !== "") return [value.trim()]
  return []
}

export function renderDecisionIndexBody(decisions) {
  const accepted = decisions.filter((item) => item.status === "accepted").sort((a, b) => a.scope.localeCompare(b.scope) || a.id.localeCompare(b.id))

  const proposed = decisions.filter((item) => item.status === "proposed").sort((a, b) => a.scope.localeCompare(b.scope) || a.id.localeCompare(b.id))

  const archived = decisions.filter((item) => item.status === "superseded" || item.status === "rejected").sort((a, b) => a.id.localeCompare(b.id))

  const sections = ["索引由 `just decisions-sync` 自动生成，勿手动编辑。"]

  const acceptedLines = ["## 现行决策（accepted）", ""]
  if (accepted.length === 0) {
    acceptedLines.push("- 暂无现行决策。")
  } else {
    for (const item of accepted) {
      acceptedLines.push(`- [${item.scope}](${item.file}): ${item.summary}`)
    }
  }
  sections.push(acceptedLines.join("\n"))

  if (proposed.length > 0) {
    const lines = ["## 提案中（proposed）", ""]
    for (const item of proposed) {
      lines.push(`- [${item.scope}](${item.file}): ${item.summary}`)
    }
    sections.push(lines.join("\n"))
  }

  if (archived.length > 0) {
    const lines = ["## 历史档案（superseded / rejected）", ""]
    for (const item of archived) {
      const badge = item.status === "superseded" ? `superseded -> ${item.supersededBy}` : "rejected"
      lines.push(`- [${item.scope}](${item.file}) \`${badge}\`: ${item.summary}`)
    }
    sections.push(lines.join("\n"))
  }

  return sections.join("\n\n")
}

export function mergeIndexContent(existingContent, renderedBody) {
  const base = (existingContent ?? DEFAULT_INDEX_HEADER).replace(/\r\n/gu, "\n")
  const beginIndex = base.indexOf(BEGIN_MARKER)
  const endIndex = base.indexOf(END_MARKER)
  if (beginIndex === -1 || endIndex === -1 || endIndex < beginIndex) {
    return { error: `AGENTS.md 缺少成对标记 ${BEGIN_MARKER} 与 ${END_MARKER}` }
  }

  const before = base.slice(0, beginIndex + BEGIN_MARKER.length)
  const after = base.slice(endIndex)
  const content = `${before}\n\n${renderedBody}\n\n${after}`.replace(/\n+$/u, "\n")
  return { content }
}

export async function syncDecisions(rootDir, options = {}) {
  const { check = false, failOnChange = false } = options
  const decisionsDir = join(rootDir, ".agents", "decisions")
  const indexPath = join(decisionsDir, "AGENTS.md")

  const errors = []
  let entries
  try {
    entries = await readdir(decisionsDir, { withFileTypes: true })
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { ok: false, changed: false, errors: [`决策目录不存在：${decisionsDir}`], decisions: [] }
    }
    throw error
  }

  const decisionFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "AGENTS.md")
    .map((entry) => entry.name)
    .sort()

  const decisions = []
  const byFile = new Map()
  const byId = new Map()

  for (const file of decisionFiles) {
    const match = DECISION_FILE_PATTERN.exec(file)
    if (!match) {
      errors.push(`${file}: 文件名必须匹配 NNNN-kebab-case.md（例如 0001-static-output-build-time-first.md）`)
      continue
    }

    const id = match[1]
    if (byId.has(id)) {
      errors.push(`${file}: 决策编号 ${id} 与 ${byId.get(id)} 重复`)
    } else {
      byId.set(id, file)
    }

    const raw = await readFile(join(decisionsDir, file), "utf8")
    const parsed = parseFrontmatter(raw)
    if (parsed.error) {
      errors.push(`${file}: ${parsed.error}`)
      continue
    }

    const { fields } = parsed
    const status = typeof fields.status === "string" ? fields.status.trim() : ""
    const scope = typeof fields.scope === "string" ? fields.scope.trim() : ""
    const summary = typeof fields.summary === "string" ? fields.summary.trim() : ""
    const supersededBy = typeof fields.superseded_by === "string" ? fields.superseded_by.trim() : ""
    const supersedes = toStringList(fields.supersedes)

    if (!status || !VALID_STATUSES.has(status)) {
      errors.push(`${file}: status 必须为 ${[...VALID_STATUSES].join(" | ")} 之一`)
    }
    if (!scope) {
      errors.push(`${file}: 缺少必填字段 scope`)
    }
    if (!summary) {
      errors.push(`${file}: 缺少必填字段 summary`)
    }
    if (Array.isArray(fields.superseded_by) && fields.superseded_by.length > 0) {
      errors.push(`${file}: superseded_by 必须为单个文件名字符串`)
    }
    if (status === "superseded" && !supersededBy) {
      errors.push(`${file}: status 为 superseded 时必须指定 superseded_by`)
    }
    if (status && status !== "superseded" && supersededBy) {
      errors.push(`${file}: 仅 status 为 superseded 时才允许填写 superseded_by`)
    }

    const record = { id, file, status, scope, summary, supersededBy, supersedes }
    decisions.push(record)
    byFile.set(file, record)
  }

  for (const decision of decisions) {
    if (decision.supersededBy) {
      if (decision.supersededBy === decision.file) {
        errors.push(`${decision.file}: superseded_by 不能指向自身`)
      } else {
        const replacement = byFile.get(decision.supersededBy)
        if (!replacement) {
          errors.push(`${decision.file}: superseded_by 指向的文件不存在：${decision.supersededBy}`)
        } else {
          if (replacement.status === "rejected") {
            errors.push(`${decision.file}: superseded_by 不能指向 rejected 状态的决策：${replacement.file}`)
          }
          if (!replacement.supersedes.includes(decision.file)) {
            errors.push(`${decision.file}: 与 ${replacement.file} 双向引用不一致（${replacement.file} 缺少 supersedes: ${decision.file}）`)
          }
        }
      }
    }

    for (const targetFile of decision.supersedes) {
      if (targetFile === decision.file) {
        errors.push(`${decision.file}: supersedes 不能指向自身`)
        continue
      }
      const target = byFile.get(targetFile)
      if (!target) {
        errors.push(`${decision.file}: supersedes 指向的文件不存在：${targetFile}`)
        continue
      }
      if (target.status !== "superseded") {
        errors.push(`${decision.file}: supersedes 指向的 ${target.file} 状态应为 superseded（当前为 ${target.status}）`)
      }
      if (target.supersededBy !== decision.file) {
        errors.push(`${decision.file}: 与 ${target.file} 双向引用不一致（${target.file} 应设置 superseded_by: ${decision.file}）`)
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, changed: false, errors, decisions }
  }

  let existingIndex = null
  try {
    existingIndex = await readFile(indexPath, "utf8")
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error
  }

  const renderedBody = renderDecisionIndexBody(decisions)
  const merged = mergeIndexContent(existingIndex, renderedBody)
  if (merged.error) {
    return { ok: false, changed: false, errors: [merged.error], decisions }
  }

  const normalizedExisting = existingIndex === null ? null : existingIndex.replace(/\r\n/gu, "\n")
  const changed = normalizedExisting !== merged.content

  if (check) {
    if (changed) {
      return {
        ok: false,
        changed: true,
        errors: [".agents/decisions/AGENTS.md 已过期，请运行 `just decisions-sync` 更新索引。"],
        decisions
      }
    }
    return { ok: true, changed: false, errors: [], decisions }
  }

  if (changed) {
    await writeFile(indexPath, merged.content, "utf8")
  }

  return {
    ok: !(failOnChange && changed),
    changed,
    errors: failOnChange && changed ? [".agents/decisions/AGENTS.md 已重新生成，请检查并将其加入暂存区后重新提交。"] : [],
    decisions
  }
}

async function main() {
  const args = new Set(process.argv.slice(2))
  for (const arg of args) {
    if (!["--check", "--fail-on-change"].includes(arg)) {
      console.error(`Unknown option: ${arg}`)
      process.exitCode = 1
      return
    }
  }

  const check = args.has("--check")
  const failOnChange = args.has("--fail-on-change")
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
  const result = await syncDecisions(rootDir, { check, failOnChange })

  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR: ${error}`)
    process.exitCode = failOnChange && result.changed ? 2 : 1
    return
  }

  if (check) {
    console.log(`decisions-check: ${result.decisions.length} decisions verified, AGENTS.md up to date`)
  } else if (result.changed) {
    console.log(`decisions-sync: updated .agents/decisions/AGENTS.md (${result.decisions.length} decisions)`)
  } else {
    console.log(`decisions-sync: .agents/decisions/AGENTS.md already up to date (${result.decisions.length} decisions)`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
