# 运维暂存

- `ci-workflow.yml` 是 `.github/workflows/ci.yml` 的受控副本：当前 GitHub OAuth token 缺 `workflow` scope，直接推送 workflow 文件会被 GitHub 拒绝，因此先把同内容副本纳入 Git 追踪。
- 授权恢复后：`gh auth refresh -h github.com -s workflow`，将 `docs/ops/ci-workflow.yml` 复制为 `.github/workflows/ci.yml`，提交并 push，观察 Actions。
- 本地已经实跑的等价门禁：`npm run verify:full`（typecheck、lint、format、tests、build、offline、E2E、smoke）。
