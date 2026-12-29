# M1 核心可玩闭环验收报告

- 日期：2026-12-30
- 分支：`feat/m1-core-gameplay`
- 范围：M1 核心（基地→局内→搜刮→撤离→结算→存档）及随模拟层一起落地的 M2–M4 规则
- 环境：macOS arm64、Node v24.24.0、npm 10.9.7、tsc 7.0.2、Playwright 1.65.2、本机 Google Chrome（headless，`channel:'chrome'`）
- 原始完整日志：`docs/evidence/m1/logs/verify-full.log`（`npm run verify:full`，exit 0）

## 1. 验收结果（全部真实执行）

| 门 | 命令 | 结果 |
|---|---|---|
| 类型 | `npm run typecheck` | ✅ 0 error（TS 7.0.2） |
| Lint | `npm run lint` | ✅ 0 warnings / 0 errors（oxlint，95 文件） |
| 格式 | `npm run format:check` | ✅ all matched files use Prettier code style |
| 单元/集成测试 | `npm test` | ✅ **22 files / 245 tests passed**（core 148、sim 16、gfx 27、render 10、audio 13、world 19、item-acquisition 4、M0 config 8） |
| 构建 | `npm run build` | ✅ `dist/game.html` **1,636,371 bytes**（gzip 436.27 kB），1 个 inline script + 1 个 inline style |
| 静态离线检查 | `npm run check:offline` | ✅ 0 external tag/import references；仅挂载点存在 |
| Playwright E2E | `npm run e2e` | ✅ **3 passed**（25.0s）：离线启动/移动/HUD/背包暂停；搜刮→撤离→结算→刷新存档；商店/整备/真实 Esc→放弃→死亡结算 |
| Chrome file:// smoke | `npm run smoke` | ✅ base→raid→HUD→D 移动→Tab 暂停→关闭；0 外链、0 console.error、0 pageerror、0 failed request |
| 产物 hash | `sha256sum dist/game.html` | `85197c1f77395bae7c05e4ba79543e0db54798134f7891fd76b386c59204a7d3` |

E2E 的真实本地 storage 断言：完成一次成功撤离后回到基地，`stats.extracts=1`、`stats.raids=1`、仓库包含拿到的物品；`page.reload()` 后仍为 `base` 且 stats、物品保持。`file://` 下 localStorage 在 Chrome 可用。

## 2. 已验证功能

- **基地**：默认存档金钱 ¥0、starter-pistol-1 在 12×8 仓库，loadout 引用同一 uid；弹药/医疗在 loadout。开始行动按钮可点击；`一键整备`/保底逻辑存在；测试经 UI 买入 9mm 弹（¥1000→¥997）、`补给` 后 loadout 弹药 24→25、`装备为主武器` 后 loadout 主武器=山岩步枪。
- **局内**：默认手枪 12 发上膛 + 12 备弹（总 24）；WASD 移速/碰撞；鼠标瞄准与左键射击（实测 12→10）；R 换弹消耗 reserve；Shift 体力；1/2 切枪；3 医疗读条/移动或受击打断；4 手雷（loadout / 掉落→背包→装入手雷栏 / 投掷爆炸 单测）；E 搜刮读条；Tab 背包暂停。
- **搜刮/背包**：实际在 c_w_1 木箱按住 E 完成读条，掉落随机落到 4×4 容器网格；Tab 打开后可见 2 件物品；点击选中→“拿取”后容器物品减少、背包物品增加、背包估值从 0 到 44；双击/按钮/HTML5 drag 实现由 UI 提供，核心 `moveStack`/rotate/secure 有单测。
- **战斗与 AI**：0 外链的同时真实渲染 72×48 主图、12 敌人、18 容器、4 候选撤离点（本局开放 2 个）；模拟测试证明静止敌人被手枪 4 发击杀并生成尸体容器；AI 在视锥/LOS 内会打死低血量玩家并结算丢失初始装备。
- **撤离/结算**：真实 8 秒通道结束 → `data-sjz-screen=result`，标题“撤离成功”，带出价值 ¥44 与 lootValue 一致；返回基地后入库；`settle` 幂等由单测覆盖；阵亡/超时只剩安全箱及初始装备丢失由单测/UI abandon 路径覆盖。
- **地图**：`tests/world-map.test.ts` 19 项全过：72×48、三区、18 容器、12 敌点、4 撤离点、BFS 可达、出生安全、区域/点位/巡逻点可行走；`fullmap.test.ts` 全图运行 30 秒无 NaN/性能 <2s。
- **声音**：`tests/audio.test.ts` 13/13；App 对 shot/hit/reload/pickup/extract 等事件调用 SoundFX；静音状态写入 settings；无外部音频。

## 3. 截图证据

- [base.png](./base.png) — 基地（E2E 首次进入）
- [raid-hud.png](./raid-hud.png) — 初始局内 HUD + 视野锥/战争迷雾
- [inventory.png](./inventory.png) — 空背包/安全箱与 Modal（Tab 暂停）
- [inventory-loot-taken.png](./inventory-loot-taken.png) — 从容器拿取物品后背包详情
- [result-extracted.png](./result-extracted.png) — 真实 8 秒撤离后的结算
- smoke 版本：`smoke-base.png`、`smoke-raid.png`、`smoke-inventory.png`

## 4. 本次由 Lead 修复的集成问题

- `RaidSimulation.ts` 三处 TypeScript 报错（未用 `EnemyKind`/`RaidInput`、`speed` 字面量推断 170 导致 240 不可赋值）→ 修正，typecheck 通过。
- oxlint `no-this-alias`：玩家 getter 闭包改为箭头 reader 函数读取模拟状态，0 lint。
- 旧 M0 smoke/E2E 不再适用（入口已换为真实游戏）→ 更新 `tools/smoke-offline.mjs`、替换 E2E 为 `e2e/game-flow.spec.ts`；M0 验收证据保留在 `docs/evidence/m0/`。
- `tools/.prettierignore` 目录/路径规则不可靠 → 改用根 `.prettierignore` 自动发现；`format:check` 通过。
- 测试首次手写断言与设计不符（24 发中 12 已装填、`activeExtracts` 为含 active 标志的 4 候选）→ 按实际 API 修测试；不是产品 bug。
- GDD 保底弹药数值改为与 `balance.ts`/`save.ts` 统一的 **24 发**；BaseScreen 保底说明从 12 发改为 24 发。
- 独立审查本轮发现并已修：① `grenade` 原先无任何真实来源 → 加入 cabinet/safe/corpse_guard/corpse_elite 掉落并加全物品可达守卫测试；② 拾取新枪时直接送满弹匣可刷无限弹 → 换装不再生成弹药，旧弹匣退回 reserve，新枪只装实际备弹（新增换枪守恒测试）；③ 无甲受击反复弹「护甲破损」且死亡结果残留 toast → 仅当真实护甲从有到 0 才提示，结算清 toast；④ 暂停面板缺返回基地 → 增加「放弃行动（按阵亡结算）」，E2E 走真实路径；⑤ 局内拾到的破片罐不能当次使用 → 背包详情加「装入手雷栏」并接通模拟 quick slot。
- 独立审查（docs/evidence/reviews/m1.md）：无未决 P0/P1；审查中手测真实精英击杀、600s 超时、安全箱死亡保留、静音持久、基地拖拽、护甲装备后 80/80 等均通过。

## 5. 尚未完成/残余风险（不得误报为已完成）

- GitHub Actions：本地 `.github/workflows/ci.yml` 已加 E2E 步骤，但 OAuth token 仍缺 `workflow` scope，尚未推送；Actions 未实跑。待用户执行 `gh auth refresh -h github.com -s workflow` 后补交并观察。
- 浏览器兼容矩阵：本机只实测 Chrome（chromium 内核）；Safari / Firefox 尚未手动测；无 WebGL 降级提示未实测。
- 数值/体验：未进行 R1–R3 真人试玩；难度、掉落分布、音效平衡待试玩；移动端不承诺。
- M5/M6：第二张地图、特殊撤离点、完整 Boss（核心已有 elite 敌人）、正式命名、CREDITS/演示视频最终稿未完成。
- 旧 M0 文件（M0BlockScene、M0 config helpers、M0 tests）仍在源码/测试中保留，未纳入正式启动场景；不影响运行与单文件大小，后续可归档清理。
- 调研文档引用的 HUD 稳定性/性能验证目前为冒烟级，不等于完整 p95 帧时审计；尚未采集 1080p 集成显卡性能样本。
