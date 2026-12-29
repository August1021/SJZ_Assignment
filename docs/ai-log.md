# AI Agent 开发记录

> 作业要求"通过 AI Agent 编写游戏"，本文件是过程证据。每次用 AI Agent 完成一项工作，就追加一条记录。
> 建议同时保留：关键对话截图或导出、人工修改的 diff。

## 记录模板

```
### YYYY-MM-DD ｜ 标题

- 使用工具/模型：
- 需求（输入 AI 的原话）：
- AI 产出：
- 人工修改：无 / 说明改了什么、为什么
- 验证方式：单元测试 / 浏览器试玩 / 截图
- 相关提交：
```

---

### 2026-12-02 ｜ 项目立项与技术选型

- 使用工具/模型：Claude Code（Claude Opus 5.5，multi-agent workflow：4 个并行研究员 + 1 个评审）
- 需求：为一个 2D 俯视角"搜打撤"课程作业游戏确定技术实现路径与游戏规则，产出起始开发文档。
- AI 产出：
  - `docs/DEVELOPMENT.md` v0.1：技术栈（Phaser 4.2.1 + TypeScript + Vite + Vitest + GitHub Pages）、目录结构、核心循环、操作表、局内规则、里程碑 M0–M6。
  - 并行调研：技术版本兼容性核查、系统数值设计、手感与素材管线、13 周排期与协作流程。
- 人工修改：小组确认截止日期约 2027-03-02，明确"打磨优先"，据此把里程碑从 6 个细化为按周排期。
- 验证方式：`npm view` 核实依赖版本；文档评审。
- 相关提交：`docs: 添加起始开发文档与 AI 开发日志`

---

### 2026-12-30 ｜ 开发执行计划与并行协作方案

- 使用工具/模型：DeepSeek Harness AI Agent（Lead；规划阶段，尚未启用子智能体）
- 需求（用户原话）：之后所有操作必须可追踪、可提交 GitHub；游戏采用 Minecraft 方块风格，无需任何外部依赖打开即玩，按全部文档开发；先拟定开发计划，再用子智能体集群开发，并告知需要开通的并发数。
- AI 产出：
  - `docs/plans/2026-12-30-development-plan.md` v1.0：执行口径、M0–M5 + 发布门、并发与角色槽位、追踪/提交规范、测试和风险。
  - `README.md`：增加开发执行计划入口与新一轮硬约束说明。
- 人工修改：无；新增的方块风格、离线单文件、可追踪交付约束来自用户。
- 验证方式：结合前序全量文档阅读交叉检查；`git diff` 与链接/路径核对；本阶段不改代码、不运行游戏测试。
- 相关提交：`docs: 添加开发执行计划与协作规范`（本次提交，见 `git log`）。

---

### 2026-12-30 ｜ M0 工程、方块美术与离线验收

- 使用工具/模型：DeepSeek Harness 子智能体集群（platform、art/art2、qa2、api-notes/Lead；core-rules、core-inventory、world、audio 同步启动的 M1 任务不包含在本 M0 提交中）
- 需求：按执行计划完成 M0：精确锁定工具链、建立 Vite+TS+Phaser 工程、单文件离线交付、方块风格程序化美术、E2E/离线验收与独立审查。
- AI 产出：
  - `platform`：package/lock、TS 严格配置、Vite singlefile、M0 方块场景、smoke；因超时由 Lead 中断，Lead 补齐 `tools/{lint,check-offline,clean}.mjs`、tests、CI 和收口。
  - `art` → `art2`：`src/gfx/**` 90 张程序化方块纹理 + 5 别名、`src/gfx/createBlockTextures.ts`、预览生成器与样张、`docs/art-direction.md`、`tests/gfx/**`（27 tests）；art 被 503 中断后由 art2 续完。
  - `qa2`：`playwright.config.ts`、`e2e/m0-offline.spec.ts`（2 条）、`tools/run-e2e.mjs`、`docs/evidence/m0/report.md`、`docs/evidence/reviews/m0.md` 与 logs/截图；qa 原实例被 503 中断后重启。
  - Lead：`docs/GDD.md`、`docs/notes/phaser4-api-notes.md`、CI workflow 草稿（保留本地，待 workflow scope）、README 更新与提交。
- 人工修改/Lead 修正：将 platform 未落盘的 lint/test 工具补齐；修复 check-offline 对 Phaser 运行时 canvas 的错误静态假设为检查挂载点；统一 Prettier；QA 的 P1-1/P1-2 修复（CI 加 E2E、prettier ignore 目录写法）已做在本地 workflow/tools 中。
- 验证方式：
  - `npm run typecheck` ✅；`npm run lint` ✅（0 warning/0 error）
  - M0 定向单测 35/35 ✅（m0-config 8 + gfx 27）
  - `npm run build` ✅ → `dist/game.html` 1,387,227 bytes
  - `npm run check:offline`、`npm run smoke`、`npm run e2e`（2 passed）✅
  - 后续 M1 core/map 引入后全量 `npm test` 213/213 通过（此数值属于后续任务状态，不在 M0 提交内）
- 屏障/例外：GitHub OAuth token 没有 `workflow` scope，推送含 CI workflow 的提交被 GitHub 拒绝；已从 M0 提交撤回 workflow 并推送其余 76 个文件到 `feat/m0-foundation`，CI 文件留在本地待授权后补交。
- 相关提交：`2dffb6e feat(m0): 建立离线单文件工程与方块美术基线`（分支 `feat/m0-foundation`，PR #2）。

---

---

### 2026-12-30 ｜ M1：基地—局内—搜刮—撤离可玩闭环

- 使用工具/模型：DeepSeek Harness 子智能体集群（core-inventory、core-rules、world、audio、simulation；scene2/frontend2 在 503 中断前落盘主体，Lead 接手联调；reviewer1 独立审查）。并发口径：总并发 8（含 Lead）。
- 需求（用户原话）："我现在并发上限是8，所以只开了8，开始开发吧"；按已确认执行计划、GDD 与文档，用子智能体集群开发，所有操作可追踪并提交 GitHub。
- AI 产出：
  - 纯逻辑：`src/core/{rng,inventory,loot,economy,damage,extraction,save,navigation,ai/fsm}.ts`，148 core tests；`tests/item-acquisition.test.ts` 4 tests。
  - 世界与数据：`src/data/map.ts` 72×48 手工主图（18 容器、12 敌人、4 撤离点）+ `tests/world-map.test.ts` 19 tests；`src/core/types.ts`、`src/data/{balance,items,weapons,enemies,lootTables}.ts`。
  - 模拟：`src/sim/RaidSimulation.ts`（~2400 行）与 `types.ts`；移动/碰撞/射击/换弹/切枪/护甲/医疗/手雷/搜刮/背包/安全箱/FSM/战争迷雾/撤离/结算；`tests/sim/**` 16 tests。
  - 音频：`src/audio/SoundFX.ts` Web Audio 合成；13 tests。
  - 画面与界面：`src/render/**`（地图烘焙、容器纹理解析、战争迷雾）、`src/scenes/{Boot,Base,Raid}Scene.ts`、`src/ui/**`（BaseScreen/Hud/InventoryModal/ResultScreen/Overlays/Toasts/gridView/styles）、`src/app/{App,debug,types}.ts`、`index.html`、`src/main.ts`。
  - 验收/证据：`e2e/game-flow.spec.ts` 3 条（替换 M0-only spec）、更新 `tools/smoke-offline.mjs`、`docs/evidence/m1/report.md`、截图、`logs/verify-full.log`、`docs/evidence/reviews/m1.md`。
- 人工修改/Lead 修正：
  - 终止超时 platform 后由 Lead 补 `tools/*`、测试与 CI；统一 Prettier ignore 到根 `.prettierignore`。
  - 修 `RaidSimulation.ts` 三处 TS 报错与 `no-this-alias` lint；写模拟集成测试时修正断言（24 发 = 12 弹匣 + 12 备弹；4 候选撤离点含 active 标志）。
  - 按独立审查修：`grenade` 加入可搜刮掉落（此前零来源）；换装不再凭空造弹（旧弹匣退回 reserve、新枪只装实际备弹）；无甲受击误报「护甲破损」+ 结果页残留 toast；暂停面板加「放弃行动（按阵亡结算）」；局内拾到的破甲罐可「装入手雷栏」；Base 保底说明 12→24；GDD 明确护甲耐久为单局口径。
  - 503 事故：simulation、frontend/scene 及后续重试曾同时掉线；已落盘代码保留，Lead 补完并跑通验证；reviewer1 完整完成独立审查。
- 验证方式（全部真实执行，`docs/evidence/m1/logs/verify-full.log`）：
  - `npm run verify:full` ✅：typecheck、oxlint 0、Prettier ✅、22 test files / **245 tests passed**、build ✅ `dist/game.html` 1,636,371 B（gzip 436.27 kB，sha256 `85197c1f…604a7d3`）、offline guard ✅、Playwright E2E 3/3（25.0s）✅、Chrome `file://` smoke 全 PASS（0 外链/0 console.error/0 pageerror）。
  - 手工 Playwright 探针：真实精英击杀→「行动失败」；600s 超时→「行动超时」；安全箱物品阵亡保留、初始装备丢失；Esc 暂停/恢复/放弃；静音持久；基地拖拽；护甲装备 80/80；破片罐装入手雷栏本局可用；均 0 console error。
- 相关提交：`fa95c77`（core/map/audio/sim）、`e2c0c27`（sim tests）、`4eed647`（M1 可玩闭环 + 前端/场景/证据）；本轮审查后修复见紧随其后的 `fix(m1)` 提交。

---

---

### 2026-12-30 ｜ v1.0.0 发布收敛（R）

- 需求：用户“继续”；把已验证的可玩版本推进为可交付 v1.0.0（发布资料、覆盖率/性能/跨浏览器证据、tag、GitHub Release）。
- 执行：Lead 从已合入 main（`fd272f1`，含 M0+M1、245 tests、E2E 3）创建 `release/v1.0.0`；版本号同步 package/package-lock/`GAME_VERSION`/index chip 为 `1.0.0`；新增 `CHANGELOG.md`、`CREDITS.md`、`docs/originality.md`、`npm run perf`、`tools/perf-sample.mjs`、`tools/smoke-cross-browser.mjs`；生成本报告/覆盖率/性能/跨浏览器证据。
- 发布门禁（最终树，`docs/evidence/release/verify-full.log`）：`npm run verify:full` exit 0；22 files / 245 tests；E2E 3/3；Chrome smoke PASS；typecheck/lint/format/offline 全通过；产物 `dist/game.html` 1,636,371 B、sha256 `0228b300…26ae92a7`。
- 覆盖率：核心逻辑（core+data+sim+audio）lines **87.0%** / statements 83.3%；全仓 src 70.1%（UI/场景未计入阈值，由 E2E 覆盖）。
- 性能：3 次 8s 主动输入采样，p50 16.7ms、p95 16.7–16.8ms（中位 16.8）、p99 83.3–83.4ms；无头环境偶发长帧，未宣称严格满足 16.7ms 或真实 GPU 指标。
- 跨浏览器：WebKit 完整短环（base→raid→移动→Tab暂停→8s撤离→结算→reload 持久化）PASS，0 console/page error；Chrome 全门禁 PASS。Firefox 159 安装成功但 Playwright launch 在页面打开前报 `Could not find profile folder.`（环境/权限，不是游戏错误）→ 记未验证，不记通过。
- 已知阻塞：GitHub OAuth 仍缺 `workflow` scope（Actions 未跑）；`.github/workflows/ci.yml` 未跟踪，受控副本 `docs/ops/ci-workflow.yml` 已入库。真实 Safari 手工、Firefox、R1–R3 真人试玩/听感、M6 optional 未做。
- 相关提交：`release/v1.0.0` 的 docs/release 提交与 `v1.0.0` annotated tag、GitHub Release 附件 `dist/game.html`（发布后以 GitHub 页面为准）。

---
