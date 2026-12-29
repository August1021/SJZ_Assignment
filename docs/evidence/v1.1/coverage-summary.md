# v1.1 coverage summary

Command: `npm run coverage`（Vitest 5 / v8；`tests/**` 为 node 单测环境，UI/render 由 E2E + 截图覆盖，不设阈值门）。

- 27 test files / 336 tests passed
- Total (src 全部被统计文件): statements **70.25%** · branches **59.02%** · functions **61.87%** · lines **72.24%**
- `src/core`: statements 93.56% · branches 87.32% · functions 99.24% · lines **96.65%**
- `src/data`: statements 89.04% · branches 81.05% · functions 96.49% · lines **92.54%**
- `src/sim`: statements 82.97% · branches 74.52% · functions 90.50% · lines **88.28%**
- `src/audio`: lines 95.32%；`src/gfx`: lines 93.16%；`src/ui` / `src/app` / `src/render` 不在单测覆盖内（E2E 7 条 + 手工截图）。

完整输出：`docs/evidence/v1.1/logs/coverage.log`；JSON：本地 `coverage/coverage-summary.json`（构建产物目录不入库）。
