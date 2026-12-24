import { spawnSync } from "node:child_process"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export function checkJustfile(justfilePath) {
  const errors = []

  const dump = spawnSync("just", ["--justfile", justfilePath, "--dump", "--dump-format", "json"], {
    encoding: "utf8",
    windowsHide: true
  })
  if (dump.error) {
    return { ok: false, errors: [`无法执行 just：${dump.error.message}`] }
  }
  if (dump.status !== 0) {
    errors.push(`justfile 解析失败：${(dump.stderr || dump.stdout).trim()}`)
    return { ok: false, errors }
  }

  const stderrText = dump.stderr.trim()
  if (stderrText) {
    errors.push(`just 输出告警：${stderrText}`)
  }

  const parsed = JSON.parse(dump.stdout)
  if (Array.isArray(parsed.warnings) && parsed.warnings.length > 0) {
    for (const warning of parsed.warnings) {
      errors.push(`just 告警：${typeof warning === "string" ? warning : JSON.stringify(warning)}`)
    }
  }

  if (parsed.settings?.windows_shell) {
    errors.push("`set windows-shell` 已弃用，请改用 `[windows]` 属性配合 `set shell := [...]`")
  }
  if (parsed.settings?.windows_powershell) {
    errors.push("`set windows-powershell` 已弃用，请改用 `[windows]` 属性配合 `set shell := [...]`")
  }

  const fmt = spawnSync("just", ["--justfile", justfilePath, "--fmt", "--check", "--unstable"], {
    encoding: "utf8",
    windowsHide: true
  })
  if (fmt.status !== 0) {
    errors.push(`justfile 格式不符合 just 规范，请运行 \`just justfile-fmt\`：\n${(fmt.stderr || fmt.stdout).trim()}`)
  }

  return { ok: errors.length === 0, errors }
}

function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
  const target = process.argv[2] ? resolve(process.argv[2]) : resolve(rootDir, "justfile")
  const result = checkJustfile(target)
  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR: ${error}`)
    process.exitCode = 1
    return
  }
  console.log(`justfile-check: ${target} verified`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
