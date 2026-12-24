import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmod, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, resolve } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")

async function withPrekRepo(callback) {
  const root = await mkdtemp(join(tmpdir(), "yinyang-prek-"))
  const binDir = join(root, ".fake-bin")
  const pnpmLog = join(root, ".fake-pnpm.log")

  try {
    await mkdir(binDir, { recursive: true })
    await mkdir(join(root, ".agents", "scripts"), { recursive: true })
    await mkdir(join(root, ".agents", "decisions"), { recursive: true })
    await mkdir(join(root, ".agents", "spec"), { recursive: true })
    await mkdir(join(root, ".agents", "skills", "decision-writing"), { recursive: true })
    await mkdir(join(root, "src", "lib", "client"), { recursive: true })

    await cp(join(REPO_ROOT, "prek.toml"), join(root, "prek.toml"))
    await cp(join(REPO_ROOT, ".rumdl.toml"), join(root, ".rumdl.toml"))
    await cp(join(REPO_ROOT, ".agents", "scripts", "decisions-sync.mjs"), join(root, ".agents", "scripts", "decisions-sync.mjs"))
    await cp(join(REPO_ROOT, ".agents", "scripts", "check-boundaries.mjs"), join(root, ".agents", "scripts", "check-boundaries.mjs"))
    await cp(join(REPO_ROOT, ".agents", "scripts", "check-justfile.mjs"), join(root, ".agents", "scripts", "check-justfile.mjs"))
    await cp(join(REPO_ROOT, ".agents", "scripts", "check-configs.mjs"), join(root, ".agents", "scripts", "check-configs.mjs"))
    await writeFile(join(root, ".agents", "skills", "decision-writing", "SKILL.md"), "# Skill\n", "utf8")
    await symlink(join(REPO_ROOT, "node_modules"), join(root, "node_modules"), "junction")

    // Provide both POSIX and Windows shims so prek system hooks resolve fake pnpm deterministically.
    const fakePnpmSh = join(binDir, "pnpm")
    await writeFile(fakePnpmSh, `#!/bin/sh\necho "$*" >> "${pnpmLog.replaceAll("\\", "/")}"\nif [ "\${FAKE_PNPM_FAIL:-0}" = "1" ]; then exit 1; fi\n`, "utf8")
    await chmod(fakePnpmSh, 0o755)
    await writeFile(join(binDir, "pnpm.cmd"), `@echo off\r\necho %*>> "${pnpmLog}"\r\nif "%FAKE_PNPM_FAIL%"=="1" exit /b 1\r\n`, "utf8")

    const env = { ...process.env, PATH: `${binDir}${delimiter}${process.env.PATH ?? ""}` }
    const run = (command, args, extraEnv = {}) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: "pipe", windowsHide: true, env: { ...env, ...extraEnv } })
    const git = (args, extraEnv = {}) => run("git", args, extraEnv)

    git(["init"])
    git(["config", "user.name", "Test"])
    git(["config", "user.email", "test@example.com"])
    run("prek", ["install"])

    await callback({ root, git, pnpmLog })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function readPnpmLog(logPath) {
  try {
    return (await readFile(logPath, "utf8"))
      .trim()
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean)
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return []
    throw error
  }
}

describe("prek pre-commit hooks", () => {
  test("按暂存路径拦截过期决策索引、分层/运行时越界、弃用 justfile、断链 Markdown、未格式化 TOML 与未知配置键", async () => {
    await withPrekRepo(async ({ root, git, pnpmLog }) => {
      // 1. 决策变更未同步 AGENTS.md：阻断提交并重写索引
      await writeFile(join(root, ".agents", "decisions", "0001-init.md"), "---\nstatus: accepted\nscope: architecture\nsummary: 初始决策\n---\n\n# 0001: 初始决策\n", "utf8")
      git(["add", ".agents/decisions/0001-init.md"])
      assert.throws(() => git(["commit", "-m", "test: stale index"]))
      const generated = await readFile(join(root, ".agents", "decisions", "AGENTS.md"), "utf8")
      assert.ok(generated.includes("0001-init.md"))

      // 2. 暂存 AGENTS.md 后放行；仅检查 Markdown，不触发 oxfmt、oxlint 或 astro check
      git(["add", ".agents/decisions/AGENTS.md"])
      git(["commit", "-m", "test: synced index"])
      assert.equal((await readPnpmLog(pnpmLog)).length, 0)

      // 3. src/lib/client/ 导入 node:fs 被 boundaries-check 阻断，修复后放行并触发增量 oxfmt/oxlint/astro check
      await mkdir(join(root, "src", "lib", "client", "reading"), { recursive: true })
      await writeFile(join(root, "src", "lib", "client", "reading", "bad.ts"), 'import { readFile } from "node:fs/promises"\nexport const x = readFile\n', "utf8")
      git(["add", "src/lib/client/reading/bad.ts"])
      assert.throws(() => git(["commit", "-m", "test: boundary violation"]), /浏览器端模块禁止导入 Node/)

      await writeFile(join(root, "src", "lib", "client", "reading", "bad.ts"), "export const x = 2\n", "utf8")
      git(["add", "src/lib/client/reading/bad.ts"])
      git(["commit", "-m", "test: boundary fixed"])
      const logsAfterTs = await readPnpmLog(pnpmLog)
      assert.ok(logsAfterTs.some((line) => line.includes("exec oxfmt --check --threads 1") && line.includes("src/lib/client/reading/bad.ts")))
      assert.ok(logsAfterTs.some((line) => line.includes("exec oxlint --threads 1") && line.includes("src/lib/client/reading/bad.ts")))
      assert.ok(logsAfterTs.some((line) => line.includes("exec astro check")))
      const countAfterTs = logsAfterTs.length

      // 4. justfile 弃用写法被 justfile-check 阻断，修正后放行
      await writeFile(join(root, "justfile"), 'set windows-shell := ["powershell.exe", "-Command"]\n\nhello:\n    @echo ok\n', "utf8")
      git(["add", "justfile"])
      assert.throws(() => git(["commit", "-m", "test: deprecated justfile"]), /windows-shell/)

      await writeFile(join(root, "justfile"), '[windows]\nset shell := ["powershell.exe", "-Command"]\n\nhello:\n    @echo ok\n', "utf8")
      git(["add", "justfile"])
      git(["commit", "-m", "test: valid justfile"])

      // 5. Markdown 断链被 rumdl-check 阻断，修正后放行
      await writeFile(join(root, "README.md"), "# Test\n\n[broken](missing.md)\n", "utf8")
      git(["add", "README.md"])
      assert.throws(() => git(["commit", "-m", "test: broken link"]), /MD057/)

      await writeFile(join(root, "README.md"), "# Test\n\nOK.\n", "utf8")
      git(["add", "README.md"])
      git(["commit", "-m", "test: valid markdown"])

      // 6. 未格式化的 TOML 被 tombi-format-check 阻断，修正后放行
      await writeFile(join(root, "sample.toml"), "a=1\n", "utf8")
      git(["add", "sample.toml"])
      assert.throws(() => git(["commit", "-m", "test: unformatted toml"]), /not formatted/)

      await writeFile(join(root, "sample.toml"), "a = 1\n", "utf8")
      git(["add", "sample.toml"])
      git(["commit", "-m", "test: valid toml"])

      // 7. .oxfmtrc.json 出现未知键被 configs-check 阻断，修正后放行
      await writeFile(join(root, ".oxfmtrc.json"), '{"$schema": "./node_modules/oxfmt/configuration_schema.json", "unknownLegacy": true}\n', "utf8")
      git(["add", ".oxfmtrc.json"])
      assert.throws(() => git(["commit", "-m", "test: unknown oxfmt key"]), /unknownLegacy/)

      await writeFile(join(root, ".oxfmtrc.json"), '{"$schema": "./node_modules/oxfmt/configuration_schema.json", "semi": false}\n', "utf8")
      git(["add", ".oxfmtrc.json"])
      git(["commit", "-m", "test: valid oxfmt config"])
      const countAfterConfig = (await readPnpmLog(pnpmLog)).length
      assert.ok(countAfterConfig > countAfterTs)

      // 8. 不命中的普通文本不触发 pnpm 钩子
      await writeFile(join(root, "note.txt"), "hello\n", "utf8")
      git(["add", "note.txt"])
      git(["commit", "-m", "test: unrelated file"])
      assert.equal((await readPnpmLog(pnpmLog)).length, countAfterConfig)
    })
  })
})
