# v1.0.0 覆盖率摘要

- 命令：`npm run coverage`（v8 provider，`coverage/coverage-summary.json`）
- 原始输出：`docs/evidence/release/coverage.log`
- 环境：Node 24.24.0，Vitest 5.1.2；测试 245 条（22 files）

| 范围 | lines 覆盖 | statements 覆盖 |
|---|---:|---:|
| src/core | 672/693 = 97.0% | 786/835 = 94.1% |
| src/data | 312/347 = 89.9% | 335/378 = 88.6% |
| src/sim | 875/1120 = 78.1% | 948/1304 = 72.7% |
| src/audio | 224/235 = 95.3% | 236/251 = 94.0% |
| src/gfx | 1758/1804 = 97.5% | 1868/1943 = 96.1% |
| src/render | 82/197 = 41.6% | 102/246 = 41.5% |
| **核心逻辑（core+data+sim+audio）** | **2083/2395 = 87.0%** | **2305/2768 = 83.3%** |
| 全仓 src（含 UI/场景/渲染） | 4269/6089 = 70.1% | 4678/6857 = 68.2% |

口径：执行计划的“核心模块覆盖率 ≥80%”按纯逻辑/数据/模拟/音频计算，达成 **87.0%** lines；DOM/Phaser 渲染与 UI 由 E2E/smoke 覆盖，不纳入该阈值。
`src/app` / `src/ui` / `src/scenes` 在 Node 单测外（UI 由 E2E 实测），未列入上表分项。
