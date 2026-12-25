[windows]
set shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# 列出所有可用任务
default:
    @just --list

# 启动 Astro 开发服务器
dev *args:
    pnpm dev {{ args }}

# 生产静态构建至 dist/
build:
    pnpm build

# 启动本地静态预览服务器
preview *args:
    pnpm preview {{ args }}

# 全套静态检查（格式、lint、类型、架构边界与决策索引）
check:
    pnpm check

# 应用 oxfmt 代码格式化
format:
    pnpm format

# 仅运行 oxlint 检查
lint:
    pnpm lint

# 仅运行 Astro 与 TypeScript 类型检查
typecheck:
    pnpm exec astro check

# 静态检查 src/ 路径分层、构建/浏览器隔离、无环与发包白名单边界
boundaries-check:
    node .agents/scripts/check-boundaries.mjs

# 校验决策记录并重新生成 .agents/decisions/AGENTS.md
decisions-sync:
    node .agents/scripts/decisions-sync.mjs

# 仅校验决策记录与索引是否最新（不写入）
decisions-check:
    node .agents/scripts/decisions-sync.mjs --check

# 检查 justfile 语法、格式与已弃用设置
justfile-check:
    node .agents/scripts/check-justfile.mjs

# 按 just 官方格式整理 justfile
justfile-fmt:
    just --fmt --unstable

# 检查工具配置文件（prek、rumdl、oxfmt、oxlint）的未知键、过时项与 schema 声明
configs-check:
    node .agents/scripts/check-configs.mjs

# 使用 rumdl 检查 Markdown 规范与相对链接
md-check:
    rumdl check --deny-config-warnings .

# 使用 rumdl 自动修复可修复的 Markdown 问题
md-fix:
    rumdl check --fix --deny-config-warnings .

# 使用 tombi 检查 TOML 语法、schema（告警视为错误）与格式
toml-check:
    tombi lint --error-on-warnings
    tombi format --check

# 使用 tombi 格式化 TOML 文件
toml-fmt:
    tombi format

# 运行 .agents/scripts 私有护栏单元测试
agents-test:
    node --test .agents/scripts/*.test.mjs

# 构建站点并运行静态输出与 Markdown 单元测试
test:
    pnpm test

# 使用 Lychee 离线检查 dist/ 站内链接与资源可达性
test-links:
    pnpm test:links

# 运行 Playwright 浏览器交互回归（可透传 spec 路径或参数）
test-browser *args:
    pnpm test:browser {{ args }}

# 运行消费站安装、子路径构建与主题更新分发验收
test-distribution:
    pnpm test:distribution

# 生成客户端包体体积分析报告（.astro/reports/bundle.html）
analyze-bundle:
    node -e "import('node:child_process').then(({ spawnSync }) => { const res = spawnSync(process.platform === 'win32' ? 'cmd.exe' : 'pnpm', process.platform === 'win32' ? ['/d', '/s', '/c', 'pnpm', 'build'] : ['build'], { stdio: 'inherit', env: { ...process.env, ANALYZE_BUNDLE: '1' } }); process.exit(res.status ?? 1) })"

# 按当前 Git 变更自动选择并执行验证（支持 --dry-run / --json / --all / --base <ref>）
verify *args:
    @node .agents/scripts/verify.mjs {{ args }}

# 安装 prek Git hooks（pre-commit 与 pre-push）
hooks-install:
    prek install -t pre-commit -t pre-push

# 手动运行 prek hooks（如 just hooks-run --all-files）
hooks-run *args:
    prek run {{ args }}
