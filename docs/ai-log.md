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

---

### 2026-12-30 ｜ v1.1 内容扩展：降难度、五图随机、配件枪匠、门禁探索、收藏

- 使用工具/模型：DeepSeek Harness Lead + 子智能体（设计：design-content/design-maps/design-ux；实现：impl-content 完成内容核心、impl-maps/impl-sim 落盘主体、sim-v3 复跑并补齐 26 条 v1.1 模拟测试）；并发上限 4（Lead + 3）。
- 用户需求：在 v1.0.0 上设计并更新 v1.1 —— 降低当前难度（仇恨/伤害/护甲/数量、新手保护）；至少 5 张不同主题/难度/出生点/敌分布/撤离/随机性的地图，同图不背板；扩展武器、护甲、医疗、纯卖品、收藏品；枪械配件与改装数值；门卡/门禁/撬锁/锁箱/军械箱；保持 2D 俯视角、原创 32px 方块风、单文件离线零外链。
- AI 产出：
  - **设计**：`docs/design/v1.1/{content-economy,maps-encounters,ux-flow}.md` + `README.md`（13 武器/6 甲/5 医疗/11 配件/6 收藏/2 门卡；5 图规格与 R0/Rall、keycache 规则；枪匠/图鉴/提示/testid）。
  - **内容核心**（impl-content）：`src/core/{types,save,economy,attachments}.ts`、`src/data/{items,weapons,lootTables}.ts`；69 物品定义（+50）、20 新掉落表、19 项商店、旧档 `version:1` 兼容、`loadout.tools`、校验/复制、附件纯函数与售价保护；191 条 content/core/data 测试。
  - **敌人/美术**（impl-maps 前期）：`src/data/enemies.ts` 新拾荒者/哨兵 + 旧敌降数值；`src/gfx/art/enemies.ts|containers.ts` 新增 20 张纹理（2 敌人×8 帧、2 尸体、门开/关），catalog 115 key，contact sheet 再生；world-map 测试 EnemyKind 枚举补齐。
  - **地图**（多次 503/被停后 Lead 接手落盘）：`src/data/raidMaps.ts`（约 1,300 行）：`MAP_CATALOG`、`buildRaidMap`、`validateRaidMap`、5 图静态骨架（营地围栏/断桥公路+站房+哨卡/旧城 MAIN_MAP/泵站九房间金属回廊/天穹外环+五舱门）；按 `(mapId, seed)` 选出生点、门/锁、keycache、容器、敌人及巡逻、撤离候选；`tests/world-raid-maps.test.ts` 6 tests（5 图/确定性/随机性/R0/锁型/D1 友好/30+ 种子）。
  - **模拟**（impl-sim 部分 + sim-v3 收尾）：`src/sim/RaidSimulation.ts`（约 3,280 行）、types、constants：门/锁箱/撬锁 channel、keycard 不消耗、`lockpick` 由 tools/背包/安全箱消耗并写回、门阻挡移动/弹道/LOS/寻路/手雷、地图 mapId/snapshot、玩家/敌人 grace、pellets、有效弹匣、医疗五类门控、护甲速度/冲刺、collection 结算、失败移除配件、`settle` 幂等；`tests/sim/locks.test.ts` 20 + `tests/sim/v11-content.test.ts` 26（sim 共 62 tests）。
  - **UI/接线**（Lead）：`src/ui/GunsmithModal.ts`、`CollectionModal.ts`（新）；BaseScreen 地图卡/图鉴入口/枪匠入口/配件标签/出售禁用/携带工具；HUD 地图名/统一交互提示/新医疗/解锁提示；Inventory 锁定与物品标签；Result 新收藏/地图名；RaidScene 动态门+新尸体；App 选图持久化/启动地图/枪匠事务安装（替换）/图鉴/工具携带/收集 diff；debug 增 `selectMap/getMaps/getDoors/setAiEnabled/giveBackpackItem`；`e2e/v11-expansion.spec.ts` 4 条（选图持久化/枪匠/门卡+撬锁箱/收藏带出与图鉴）。
  - **版本/文档/证据**：版本号 1.0.0→1.1.0；README/CHANGELOG/GDD §10/AI log；`docs/evidence/v1.1/{report.md,logs,screens}`；`.prettierignore` 排除用户环境临时 pelican 草稿（不纳入提交）。
- 人工修改/Lead 关键修正：
  - 完成 `raidMaps.ts` 后修复 4 处 TS 错误（App 的 MapId、未使用 helper、probe difficulty、EnemyKind 测试计数）；修 `App.enterRaid` 未读取持久化 `selectedMapId` 导致点开始仍进默认图（E2E 抓到）。
  - 修地图生成器 filler 容器与门重叠问题（从 Rall 池排除门格）；`ContainerDef.label` 可选并让 sim 用 keycache/军械箱标签；限制 `autoPrepare/supply` 只把 `lockpick` 放入 tools（避免门卡被吞）。
  - 修 `aria-pressed` 布尔被 `el()` 转空串问题（地图卡/枪匠武器改为 `'true'|'false'`）；枪匠英文 class/mod 文案本地化；E2E 门锁流程加 `setAiEnabled(false)` 以隔离巡逻打断（真实受击中断属设计）。
  - 503 事故：impl-maps/impl-sim 首轮失败；换模型（workbuddy→deepseek-account/deepseek-flash）后 maps-v3/sim-v3 启动，但 maps-v3 5 分钟未落盘被停、sim-v3 完成；用户要求停掉全部子智能体；Lead 改单线程落盘地图并收尾。旧任务板 task-17/18 归属及清理见 task 记录。
- 验证方式（全部真实执行，最终树）：
  - `npm run verify:full` exit 0：typecheck 0；oxlint 0；Prettier ✅；**27 files / 336 tests passed**；build `dist/game.html` **1,718,763 B**（gzip 459.68 kB，sha256 `b3d69d87…01d993`）；offline guard PASS（inline script 1、无外链）；Playwright E2E **7/7**（42.5s）；Chrome file:// smoke 全 PASS（0 外链 / 0 console.error / 0 pageerror）。
  - Coverage：all statements 70.25% / lines 72.24%；core lines 96.65%、data 92.54%、sim 88.28%。
  - 手工 5 图启动探针：camp_mist/relay_road/old_town/pump_station/sky_hub 在真实 dist 均进入 raid、0 pageerror；截 5 张图 + 基地/枪匠/门锁/收藏共 10 张入 evidence。
  - 随机性探针（30 种子/图）：出生点 7–8 种、每图 30 种敌人+容器布局组合；验证 0 错误。
- 已知偏差/限制：新武器等复用既有 pickup 图标（新增纹理集中于敌人/尸体/门）；锁型组合固定、落点随机；4 新图为程序化静态骨架（非手写大 ASCII）；D1 无门卡仅撬锁；跨浏览器/性能未对 v1.1 重测；Actions 仍因 token `workflow` scope 未交/未跑。
- 相关提交：`feat(v1.1)` 实现提交与 `release(v1.1.0)` 发布提交（分支 `feat/v1.1-content-expansion`；tag / GitHub Release 见仓库页面）。

---
