# SJZ v1.0.0 发布验证报告

- 日期：2026-12-30（Asia/Shanghai）
- 版本：`1.0.0`（package.json / package-lock / 游戏内版本 chip / `GAME_VERSION`）
- 基线：`main` 的 M0+M1 合并提交 `fd272f1`；发布工作分支 `release/v1.0.0`
- 发布产物：`dist/game.html`（GitHub Release 附件；本地产物，不提交仓库）
- Tag / Release：`v1.0.0`

## 1. 结论

**可玩版本达成，发布候选中无未决 P0/P1；有两项发布门禁受环境/权限限制，明确留作残余。**
`npm run verify:full` 在最终树上 exit 0：类型、lint、格式、245 条测试、构建、静态离线检查、3 条 E2E、Chrome `file://` smoke 全绿。
WebKit（Safari 引擎）也跑通了「基地→行动→移动→背包暂停→8s 撤离→结算→刷新存档」整条短环。Firefox 因本机 macOS/Playwright 的 profile 权限问题在浏览器启动阶段就失败，**未验证**；GitHub Actions 因 OAuth 缺 `workflow` scope **未跑**。

## 2. 最终门禁（本目录 `verify-full.log`）

| 门 | 结果 |
|---|---|
| `npm run typecheck` | ✅ 0 error（TypeScript 7.0.2） |
| `npm run lint` | ✅ 0 warnings / 0 errors（oxlint 95 files） |
| `npm run format:check` | ✅ |
| `npm test` | ✅ **22 files / 245 tests passed** |
| `npm run build` | ✅ `dist/game.html` 1,636,371 B，gzip 436.27 kB，单 inline script/style |
| `npm run check:offline` | ✅ no external tag/import references |
| `npm run e2e` | ✅ 3/3（23.2s） |
| `npm run smoke` | ✅ base→raid→HUD→移动→Tab 暂停/恢复；0 console.error / pageerror / failed request / 外链 |
| 产物 sha256 | `0228b300503d0fa1c4cbd6b16c7219fb89dcab4e99468207fed1709d26ae92a7` |
| 产物大小 | `1,636,371` bytes |

E2E 3 条：① 离线启动、开始行动、HUD、D 移动、Tab 暂停/恢复；② 木箱搜刮→拿取→8 秒撤离→结算→回基地→reload 后仓库/统计仍在；③ 商店购买/补给、装备步枪→Esc 暂停→继续→暂停→**真实「放弃行动（按阵亡结算）」**→死亡结果→装备损失。E2E 同时断言 0 外链、0 console error、0 pageerror。

## 3. 覆盖率（`npm run coverage`，`coverage.log` / `coverage-summary.md`）

| 范围 | lines | statements |
|---|---:|---:|
| `src/core` | 97.0% | 94.1% |
| `src/data` | 89.9% | 88.6% |
| `src/sim` | 78.1% | 72.7% |
| `src/audio` | 95.3% | 94.0% |
| `src/gfx` | 97.5% | 96.1% |
| **核心逻辑（core+data+sim+audio）** | **87.0%** | **83.3%** |
| 全仓 src（含 UI/场景/渲染） | 70.1% | 68.2% |

口径：计划的“核心模块覆盖率 ≥80%”按纯逻辑/数据/模拟/音频计，达 **87.0% lines**；UI/Phaser 渲染由 E2E/smoke 实测而非 Node 覆盖。`src/sim` 单看 78.1%，未单独设阈值；剩余为渲染辅助/边界分支。

## 4. 性能采样（`npm run perf`，headless Chrome，`perf.json`）

本地 Chrome channel，1440×1000，`?test=1` 起始、按住 D 移动 + 鼠标左键射击 + 换向 A，连续 3 次、每次 8s：

| run | frames | fps mean | mean ms | p50 | p95 | p99 | max | >50ms |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 448 | 56.0 | 17.89 | 16.7 | 16.8 | 83.4 | 183.3 | 6 |
| 2 | 420 | 52.5 | 19.07 | 16.7 | 16.8 | 83.4 | 416.6 | 8 |
| 3 | 450 | 56.3 | 17.79 | 16.7 | 16.7 | 83.3 | 166.6 | 6 |

- p95 中位数 **16.8 ms**；以 60Hz 一帧 16.7ms 计基本持平，但**没有严格全部 ≤16.7**（2/3 run 为 16.8）。
- 每次有 6–8 个 >50ms 的长帧，p99 83.3–83.4ms；无头环境下未做渲染进程 profiling，不能排除 headless 调度/GC 抖动。未宣称满足严格 16.7ms；作为残余性能风险记录。
- 这是 1440×1000 单机无头样本，不是独显/集成显卡/真实显示器的 p95 审计；互动/真人试玩结论仍待补。

## 5. 跨浏览器（`cross-browser.json`、`browser-webkit-*.png`）

| 引擎 | 结果 | 说明 |
|---|---|---|
| Chrome（本机 channel） | ✅ 通过 | E2E 3/3 + smoke + perf 3 次 + 人工探针；0 错误 |
| WebKit（Playwright `webkit-2388`） | ✅ 通过 | 完整短环：base→raid→D 移动→Tab 暂停→8s 撤离→result→回基地→reload 后 extracts 仍在；0 console/page error，仅 file 请求 |
| Firefox 159（Playwright `firefox-1572`） | ⛔ 未验证 | 下载/安装成功，但 `firefox.launch()` 在页面打开前失败：`Could not find profile folder.`（macOS 26.6.1 + Playwright 的 profile/app-data 权限问题）。这是环境阻塞，不是游戏报错；未记作通过。参考上游 [microsoft/playwright#42768](https://github.com/microsoft/playwright/issues/42768)。 |

- 未在真实 Safari.app 中做手工冒烟（只有 WebKit 引擎自动化）；计划里的“三浏览器手动”未完全达到，属残余门禁。
- 复跑命令：`PLAYWRIGHT_BROWSERS_PATH=/tmp/sjz-playwright node tools/smoke-cross-browser.mjs`（Firefox 失败会 exit 1；WebKit 结果为 PASS）。

## 6. 功能验收对照

| 要求 | 状态 | 证据 |
|---|---|---|
| WASD/鼠标瞄准/射击/换弹/切枪/冲刺/体力/碰撞 | ✅ | sim 单测、E2E、smoke、perf 输入 |
| 6×4 背包 + 2×1 安全箱 + 旋转/堆叠/拖拽/转移 | ✅ | core inventory 46 tests、sim、浏览器拖拽探针、安全箱死亡保留探针 |
| 三终局：撤离成功 / 阵亡 / 超时 | ✅ | E2E 成功；真实精英击杀/暂停放弃阵亡；Playwright clock 600s 超时；`deaths/timeouts` 统计 |
| 三区 72×48 地图、18 容器、12 敌人、4 候选撤离点 | ✅ | world-map 19 tests + fullmap 30s 稳定测试 |
| 敌人 FSM、视锥、LOS、听觉、枪声、尸体掉落 | ✅ | fsm/navigation/sim 单测 + 浏览器击杀探针 |
| 全物品、医疗、投掷物可达 | ✅ | `item-acquisition.test.ts`：全部 `ITEM_DEFS` 有真实来源；grenade 掉落 + 本局「装入手雷栏」+ 投掷测试 |
| 医疗/护甲/弹药守恒/安全箱损失 | ✅ | core damage / sim gameplay / E2E + 手工探针 |
| 基地/仓库/整备/商店/保底/存档损坏恢复 | ✅ | economy 30 tests、save 7 tests、E2E #3 + reload |
| 3 步教学、暂停/说明/静音、Esc 放弃 | ✅ | HUD 状态、E2E #3、mute reload 探针 |
| 原创方块美术 + Web Audio 音效，无外链 | ✅ | 90 纹理 + 5 别名、原声 13 tests、offline guard、E2E 请求监听 |
| 单文件离线打开即玩 | ✅ | `file://` Chrome/WebKit，0 外链/0 console error |
| CI 绿 | ⛔ 阻塞 | token 缺 `workflow` scope，`.github/workflows/ci.yml` 未能推；受控副本 `docs/ops/ci-workflow.yml` |
| 第二地图/特殊撤离点/Boss | 不做 | M6 optional，明确不进 v1.0.0 |

## 7. 未完成 / 残余风险（不计为通过）

1. **GitHub Actions 未实跑**：OAuth 缺 `workflow` scope。需要用户执行 `gh auth refresh -h github.com -s workflow` 后，将 `docs/ops/ci-workflow.yml` 复制为 `.github/workflows/ci.yml`，提交 push 并看 CI。
2. **Firefox 未验证**：阻塞在浏览器启动，真实 Safari 也仅为 WebKit 引擎自动化；跨浏览器门禁未完全达。
3. **性能**：p95 16.7–16.8ms 勉强贴近目标，p99 有 >50ms 长帧；未做 GPU/真实显示器审计。
4. **R1–R3 真人试玩/听感验收未做**：数值、难度、掉落节奏、音效听感只有自动化与代理探针。
5. **M6 不做**：第二张地图、特殊撤离点、完整 Boss。
6. **可访问性**：颜色/形状双编码、focus-visible 已做，但未做完整 WCAG/对比度/屏幕阅读器审查。
7. 清晰小限制：护甲耐久为单局状态（GDD 已写明）；游荡者低血量“可能撤离”为可选行为，本轮未实现。
8. 旧 M0 文件（M0BlockScene/M0 tests）保留作历史基线，不参与正式启动；对包体无影响。

## 8. 交付物

- 可玩文件：`dist/game.html`（本地）；GitHub Release `v1.0.0` 附件同名。
- 仓库：`main` 已含 M0+M1；本报告随 `release/v1.0.0` 分支合入后打 `v1.0.0` tag。
- 文档：[README](../../../README.md)、[CHANGELOG](../../../CHANGELOG.md)、[CREDITS](../../../CREDITS.md)、[原创性](../../originality.md)。
- 证据：本目录、`docs/evidence/m1/`、`docs/evidence/reviews/m1.md`、`docs/ai-log.md`、`docs/ops/README.md`。
