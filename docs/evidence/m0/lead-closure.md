# M0 Lead 收口记录（2026-12-30）

- 提交：`2dffb6e`（`feat/m0-foundation`，PR #2）
- 结论：M0 的本地门禁通过；远程 GitHub Actions **尚未运行**，原因是当前 GitHub OAuth token 缺 `workflow` scope，含 `.github/workflows/ci.yml` 的 push 被 GitHub 拒绝。CI 文件保留在本地，授权后用独立提交补入并验证。

## 已解决 QA 的发现

- P1-1（CI 未跑 E2E）：本地 `.github/workflows/ci.yml` 已追加 `npm run e2e` 步骤；待 workflow scope 授权后提交。
- P1-2（format:check）：已对 M0 相关代码执行 Prettier，`tools/.prettierignore` 的目录规则改为 `tools/.artifacts/`；M0 提交内代码格式通过。`src/core`、`src/sim` 是后续 M1 在写文件。
- P2-1（test:e2e 脚本名）：`package.json` 新增 `"test:e2e": "node tools/run-e2e.mjs"` 别名，原 `"e2e"` 保留。
- P2-2：忽略规则已改为目录尾斜杠。
- P2-3：M0 的 `R=复位` 是临时验收交互；M1 正式场景将改回 `R=换弹`，不会沿用 M0BlockScene。
- P2-4：M0 只读探针保留作为 M0 E2E 证据；M1 起的调试钩子用 `?test=1` 守卫。
- P2-5：README 已更新为当前 M0 状态；`DEVELOPMENT.md` 为历史基线，不追溯重写，执行计划/GDD 为当前口径。

## 未决

- GitHub workflow scope 授权（用户操作）：`gh auth refresh -h github.com -s workflow`，完成后 Lead 会推送 workflow 并检查 Actions。
- 全量 `npm run verify:full` 需等 M1 在写任务收尾后重跑；M0 定向测试、build、offline、smoke、e2e 已在本机通过。
