import { spawnSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const CONFIG_CHECK_FILES = new Set(["prek.toml", ".rumdl.toml", ".oxfmtrc.json", ".oxlintrc.json"])
const ASTRO_CHECK_TRIGGERS = new Set(["tsconfig.json", "astro.config.ts", "package.json", "pnpm-lock.yaml"])
const DISTRIBUTION_TRIGGERS = new Set([
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "src/integration.ts",
  "src/collections.ts",
  "src/site.config.ts",
  "src/layouts/SiteLayout.astro",
  "tests/distribution.ts"
])
const OXFMT_EXTENSIONS = /\.(?:astro|ts|tsx|mts|cts|js|mjs|cjs|css|json|yml|yaml)$/u
const OXLINT_EXTENSIONS = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/u
const TS_OR_ASTRO_EXTENSIONS = /\.(?:astro|ts|tsx)$/u

function normalizePath(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//u, "")
}

function isOxfmtIgnored(file) {
  return (
    file === "pnpm-lock.yaml" ||
    file === "skills-lock.json" ||
    file.startsWith("dist/") ||
    file.startsWith(".astro/") ||
    file.startsWith("starter/") ||
    file.startsWith("src/content/") ||
    file.startsWith(".agents/skills/modern-web-guidance/")
  )
}

function isOxfmtTarget(file) {
  return OXFMT_EXTENSIONS.test(file) && !isOxfmtIgnored(file)
}

function isOxlintTarget(file) {
  if (!OXLINT_EXTENSIONS.test(file)) return false
  return file.startsWith("src/") || file.startsWith("tests/") || file.startsWith(".agents/scripts/") || file === "astro.config.ts" || file === "playwright.config.ts"
}

function isMarkdownTarget(file) {
  if (!file.endsWith(".md")) return false
  if (file.startsWith("src/content/") || file.startsWith(".agents/skills/modern-web-guidance/")) return false
  return true
}

function selectAgentTestsForFile(file) {
  if (file === "prek.toml") return [".agents/scripts/pre-commit.test.mjs"]
  if (!file.startsWith(".agents/scripts/")) return []
  if (file.endsWith(".test.mjs")) return [file]
  const base = file.slice(".agents/scripts/".length).replace(/\.mjs$/u, "")
  const tests = []
  if (["check-boundaries", "check-configs", "check-justfile", "decisions-sync", "verify"].includes(base)) {
    tests.push(`.agents/scripts/${base}.test.mjs`)
  }
  if (["check-boundaries", "check-configs", "check-justfile", "decisions-sync"].includes(base)) {
    tests.push(".agents/scripts/pre-commit.test.mjs")
  }
  return tests
}

function selectBrowserSpecsForFile(file) {
  if (file.startsWith("tests/browser/")) {
    if (file.endsWith(".spec.ts")) return [file]
    return null
  }
  if (file.startsWith("src/features/not-found/") || file === "src/routes/404.astro" || file === "src/routes/404-articles.json.ts") {
    return ["tests/browser/not-found.spec.ts"]
  }
  if (file.startsWith("src/features/notes/") || file === "src/layouts/NoteTimeline.astro" || file === "src/layouts/NoteTagPage.astro" || file.startsWith("src/routes/notes/")) {
    return ["tests/browser/pagination.spec.ts", "tests/browser/entry-transition.spec.ts"]
  }
  if (file === "src/layouts/entry-transition.ts" || file === "src/layouts/entry-motion.ts") {
    return ["tests/browser/entry-transition.spec.ts"]
  }
  if (
    file.startsWith("src/features/reading/") ||
    file.startsWith("src/features/appearance/") ||
    file.startsWith("src/features/header/") ||
    file.startsWith("src/core/runtime/") ||
    file.startsWith("src/core/ui/") ||
    file === "src/layouts/reading-loader.ts" ||
    file === "src/styles/reading.css" ||
    file === "src/styles/reader.css" ||
    file === "src/styles/prose.css"
  ) {
    return ["tests/browser/reading.spec.ts"]
  }
  return null
}

export function planVerification(changedFiles, options = {}) {
  const { all = false } = options
  const normalized = [...new Set(changedFiles.map(normalizePath).filter(Boolean))].sort()
  const reasons = new Map()
  const taskFiles = new Map()
  const fullScopeTasks = new Set()

  const add = (taskId, reason, targetFile, fullScope = false) => {
    const list = reasons.get(taskId) ?? []
    if (!list.includes(reason)) list.push(reason)
    reasons.set(taskId, list)
    if (fullScope) {
      fullScopeTasks.add(taskId)
      return
    }
    if (targetFile) {
      const files = taskFiles.get(taskId) ?? []
      if (!files.includes(targetFile)) files.push(targetFile)
      taskFiles.set(taskId, files)
    }
  }

  const orderedIds = [
    "decisions-check",
    "boundaries-check",
    "justfile-check",
    "configs-check",
    "md-check",
    "toml-lint",
    "toml-format-check",
    "oxfmt-check",
    "oxlint",
    "astro-check",
    "agents-test",
    "test",
    "test:links",
    "test:browser",
    "test:distribution"
  ]

  if (all) {
    for (const id of orderedIds) {
      add(id, "--all", undefined, true)
    }
  } else {
    for (const file of normalized) {
      if (file.startsWith(".agents/decisions/")) {
        add("decisions-check", file)
      }
      if ((file.startsWith("src/") && !file.startsWith("src/content/")) || file === "package.json" || file === ".agents/scripts/check-boundaries.mjs") {
        add("boundaries-check", file)
      }
      if (file === "justfile" || file.endsWith(".just") || file === ".agents/scripts/check-justfile.mjs") {
        add("justfile-check", file)
      }
      if (CONFIG_CHECK_FILES.has(file)) {
        add("configs-check", file, file)
      } else if (file === ".agents/scripts/check-configs.mjs") {
        add("configs-check", file, undefined, true)
      }

      if (file === ".rumdl.toml") {
        add("md-check", file, undefined, true)
      } else if (isMarkdownTarget(file)) {
        add("md-check", file, file)
      }

      if (file.endsWith(".toml")) {
        add("toml-lint", file, file)
        add("toml-format-check", file, file)
      }

      if (file === ".oxfmtrc.json") {
        add("oxfmt-check", file, undefined, true)
      } else if (isOxfmtTarget(file)) {
        add("oxfmt-check", file, file)
      }

      if (file === ".oxlintrc.json") {
        add("oxlint", file, undefined, true)
      } else if (isOxlintTarget(file)) {
        add("oxlint", file, file)
      }

      if ((TS_OR_ASTRO_EXTENSIONS.test(file) && (file.startsWith("src/") || file.startsWith("tests/"))) || ASTRO_CHECK_TRIGGERS.has(file)) {
        add("astro-check", file)
      }

      for (const testFile of selectAgentTestsForFile(file)) {
        add("agents-test", file, testFile)
      }

      if (file.startsWith("src/") || file === "astro.config.ts" || file === "tests/static.test.ts" || file === "package.json" || file === "pnpm-lock.yaml") {
        add("test", file)
        add("test:links", file)
      } else if (file === "lychee.toml") {
        add("test:links", file)
      }

      if (
        (file.startsWith("src/") && !file.startsWith("src/content/") && !file.startsWith("src/core/publishing/og-image.ts")) ||
        file.startsWith("tests/browser/") ||
        file === "playwright.config.ts" ||
        file === "astro.config.ts" ||
        file === "package.json"
      ) {
        const specs = selectBrowserSpecsForFile(file)
        if (specs) {
          for (const spec of specs) add("test:browser", file, spec)
        } else {
          add("test:browser", file, undefined, true)
        }
      }

      if (file.startsWith("starter/") || DISTRIBUTION_TRIGGERS.has(file)) {
        add("test:distribution", file)
      }
    }
  }

  return orderedIds
    .filter((id) => reasons.has(id))
    .map((id) => ({
      id,
      reasons: reasons.get(id),
      files: fullScopeTasks.has(id) ? undefined : taskFiles.get(id)
    }))
}

function runGit(rootDir, args) {
  const result = spawnSync("git", args, { cwd: rootDir, encoding: "utf8", windowsHide: true })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`)
  }
  return result.stdout
}

export function parseStatusPorcelainZ(output) {
  const tokens = output.split("\0")
  const files = []
  for (let index = 0; index < tokens.length; index++) {
    const entry = tokens[index]
    if (!entry) continue
    const status = entry.slice(0, 2)
    const path = entry.slice(3)
    if (path) files.push(path)
    // Renamed or copied porcelain -z entries emit a second NUL-terminated original path.
    if (status.includes("R") || status.includes("C")) {
      const original = tokens[++index]
      if (original) files.push(original)
    }
  }
  return files
}

export function resolvePushBase(rootDir, env = process.env) {
  const fromEnv = env.PREK_FROM_REF || env.PRE_COMMIT_FROM_REF
  if (fromEnv && !/^0+$/u.test(fromEnv)) return fromEnv
  for (const candidate of ["@{upstream}", "origin/main", "origin/master"]) {
    const check = spawnSync("git", ["rev-parse", "--verify", "--quiet", candidate], { cwd: rootDir, encoding: "utf8", windowsHide: true })
    if (check.status === 0) return candidate
  }
  return null
}

function collectChangedFiles(rootDir, baseRef, pushMode = false) {
  if (pushMode) {
    const pushBase = baseRef ?? resolvePushBase(rootDir)
    if (!pushBase) return null
    const diffOut = runGit(rootDir, ["diff", "--name-only", "-z", `${pushBase}...HEAD`])
    return diffOut.split("\0").filter(Boolean)
  }
  if (baseRef) {
    const diffOut = runGit(rootDir, ["diff", "--name-only", "-z", baseRef])
    const untrackedOut = runGit(rootDir, ["ls-files", "--others", "--exclude-standard", "-z"])
    return [...diffOut.split("\0"), ...untrackedOut.split("\0")].filter(Boolean)
  }
  const statusOut = runGit(rootDir, ["status", "--porcelain=v1", "-z", "-uall"])
  return parseStatusPorcelainZ(statusOut)
}

function filterExistingFiles(rootDir, files) {
  if (!files) return undefined
  return files.filter((file) => existsSync(join(rootDir, file)))
}

function buildCommand(rootDir, task) {
  const pnpm = (args) =>
    process.platform === "win32"
      ? { command: "cmd.exe", args: ["/d", "/s", "/c", "pnpm", ...args], display: `pnpm ${args.join(" ")}` }
      : { command: "pnpm", args, display: `pnpm ${args.join(" ")}` }

  const existingFiles = filterExistingFiles(rootDir, task.files)

  switch (task.id) {
    case "decisions-check":
      return {
        command: process.execPath,
        args: [".agents/scripts/decisions-sync.mjs", "--check"],
        display: "node .agents/scripts/decisions-sync.mjs --check"
      }
    case "boundaries-check":
      return {
        command: process.execPath,
        args: [".agents/scripts/check-boundaries.mjs"],
        display: "node .agents/scripts/check-boundaries.mjs"
      }
    case "justfile-check":
      return {
        command: process.execPath,
        args: [".agents/scripts/check-justfile.mjs"],
        display: "node .agents/scripts/check-justfile.mjs"
      }
    case "configs-check": {
      if (existingFiles && existingFiles.length === 0) return null
      const args = [".agents/scripts/check-configs.mjs", ...(existingFiles ?? [])]
      return { command: process.execPath, args, display: `node ${args.join(" ")}` }
    }
    case "md-check": {
      if (existingFiles && existingFiles.length === 0) return null
      const targets = existingFiles ?? ["."]
      const args = ["check", "--deny-config-warnings", ...targets]
      return { command: "rumdl", args, display: `rumdl ${args.join(" ")}` }
    }
    case "toml-lint": {
      if (existingFiles && existingFiles.length === 0) return null
      const args = ["lint", "--error-on-warnings", ...(existingFiles ?? [])]
      return { command: "tombi", args, display: `tombi ${args.join(" ")}` }
    }
    case "toml-format-check": {
      if (existingFiles && existingFiles.length === 0) return null
      const args = ["format", "--check", ...(existingFiles ?? [])]
      return { command: "tombi", args, display: `tombi ${args.join(" ")}` }
    }
    case "oxfmt-check": {
      if (existingFiles && existingFiles.length === 0) return null
      if (!existingFiles) return pnpm(["format:check"])
      return pnpm(["exec", "oxfmt", "--check", "--threads", "1", ...existingFiles])
    }
    case "oxlint": {
      if (existingFiles && existingFiles.length === 0) return null
      if (!existingFiles) return pnpm(["lint"])
      return pnpm(["exec", "oxlint", "--threads", "1", ...existingFiles])
    }
    case "astro-check":
      return pnpm(["exec", "astro", "check"])
    case "agents-test": {
      const scriptsDir = join(rootDir, ".agents", "scripts")
      const tests =
        existingFiles ??
        readdirSync(scriptsDir)
          .filter((name) => name.endsWith(".test.mjs"))
          .sort()
          .map((name) => `.agents/scripts/${name}`)
      if (tests.length === 0) return null
      return {
        command: process.execPath,
        args: ["--test", ...tests],
        display: `node --test ${tests.join(" ")}`
      }
    }
    case "test":
      return pnpm(["test"])
    case "test:links":
      return pnpm(["test:links"])
    case "test:browser": {
      if (existingFiles && existingFiles.length === 0) return null
      const args = ["test:browser", ...(existingFiles ? ["--", ...existingFiles] : [])]
      return pnpm(args)
    }
    case "test:distribution":
      return pnpm(["test:distribution"])
    default:
      throw new Error(`Unknown verification task: ${task.id}`)
  }
}

function parseCliArgs(argv) {
  let dryRun = false
  let json = false
  let all = false
  let push = false
  let baseRef = null

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === "--dry-run") dryRun = true
    else if (arg === "--json") json = true
    else if (arg === "--all") all = true
    else if (arg === "--push") push = true
    else if (arg === "--base") {
      baseRef = argv[++index]
      if (!baseRef) throw new Error("--base requires a git ref argument")
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node .agents/scripts/verify.mjs [--dry-run] [--json] [--all] [--push] [--base <git-ref>]")
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return { dryRun, json, all, push, baseRef }
}

function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
  const options = parseCliArgs(process.argv.slice(2))
  const changed = options.all ? [] : collectChangedFiles(rootDir, options.baseRef, options.push)
  const runAll = options.all || changed === null
  const plan = planVerification(changed ?? [], { all: runAll })
  const tasks = plan
    .map((item) => {
      const cmd = buildCommand(rootDir, item)
      return cmd ? { ...item, ...cmd } : null
    })
    .filter(Boolean)

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          changedFiles: (changed ?? []).map(normalizePath),
          all: runAll,
          tasks: tasks.map(({ id, display, reasons, files }) => ({ id, command: display, reasons, files }))
        },
        null,
        2
      )
    )
    return
  }

  if (tasks.length === 0) {
    console.log("verify: no matching changed files; nothing to run (use --all to force full verification)")
    return
  }

  if (options.dryRun) {
    console.log("verify (--dry-run) planned tasks:")
    for (const task of tasks) {
      const preview = task.reasons.slice(0, 3).join(", ") + (task.reasons.length > 3 ? ` (+${task.reasons.length - 3} more)` : "")
      console.log(`  - ${task.id}: ${task.display}  [${preview}]`)
    }
    return
  }

  for (const task of tasks) {
    console.log(`\n==> [${task.id}] ${task.display}`)
    const result = spawnSync(task.command, task.args, { cwd: rootDir, stdio: "inherit", windowsHide: true })
    if (result.error) {
      console.error(`verify: failed to spawn ${task.command}: ${result.error.message}`)
      process.exitCode = 1
      return
    }
    if (result.status !== 0) {
      console.error(`verify: task "${task.id}" failed with exit code ${result.status}`)
      process.exitCode = result.status ?? 1
      return
    }
  }

  console.log(`\nverify: ${tasks.length} task(s) passed`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
