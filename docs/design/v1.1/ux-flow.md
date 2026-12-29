# SJZ v1.1 UX 流程：地图选择 · 枪匠 · 门禁 HUD · 收藏图鉴

> 仅设计，不改代码。基线 v1.0.0 `6e10c9e`。已读 `src/ui/{BaseScreen,Hud,InventoryModal,Overlays,ResultScreen}.ts`、`styles.css`、`src/app/App.ts`、`src/scenes/RaidScene.ts`、`index.html`、`docs/GDD.md` 与 `docs/evidence/m1/*.png`。数据契约以同目录 `content-economy.md`、`maps-encounters.md` 为准；本文定落位、状态、文案与验收。

## 0. 约束（实现前先读）

- 960×640 逻辑舞台（`.ui-root` 整体 `scale()`）；基地 = `base-head` + `base-body`（列 400/280/247，高约 535）+ `base-foot`。**不新增顶层导航**；新流程只用按钮 + 键盘即可完成，拖拽不是前提。
- 保留 `start-raid`、`hud-*`、`inv-*`、`pause-*`、`result-*` 与 `__SJZ_DEBUG__` 现有方法/签名，只做 additive；`?test=1` 以外不得挂 debug。
- 存档 `version:1` 不升版：新增 `weaponMods`、`collection`（content 契约）与 `settings.selectedMapId?`（本文）；`validateSave/migrateSave` 给旧档补默认。`App` 开新局必须显式传 `mapId`；`RaidSimulation` 不传 `mapId/map` 仍走旧 `MAIN_MAP`（旧测不变）。
- HUD 只读 `SimSnapshot`、只写变化值；提示复用 `.hud-center-bottom`（`bottom:92px`，宽 360）的 `hud-prompt`/`hud-channel`，不新建中央大面板；准星保持最上层。正文 ≥12px、重要提示 ≥13px，只用现有色板/token（`--cyan/--gold/--heal/--danger/--muted`）。

## 1. 基地 · 行动地图（5 图单选）

**落位**：`BaseScreen.renderHead` 与 `renderBody` 之间加 `renderMissions(model)`。`.mission-strip` 全宽约 76px：左侧 76px 标签（`行动地图` + 小字 `每局随机`），右侧 5 张卡（≈167×48 横排）+ 下一行 `.map-detail`（≈22px 通栏）；`.base-body` 约 535→455，三栏列宽不变。960 下必须一屏放下；若整备栏顶到按钮，只收紧 `.panel` gap/地图条行高，不缩正文。卡片只读地图目录单一数据源（maps 文档的 `MAP_CATALOG`/实际摘要导出；**禁止 UI 手抄第二份**），顺序 `camp_mist → relay_road → old_town → pump_station → sky_hub`。

| 卡位 | 展示 | 来源 |
|---|---|---|
| 行 1 | `名称` + `★☆☆☆☆` + `难度 1/5` | `name/difficulty`；星数 + 数字 + `aria-label="难度 n / 5"` |
| 行 2 | 敌人类型（`拾荒者 · 游荡者`）+ 风险词 `低/中/高` | `enemyKinds` → `ENEMY_DEFS` 中文名；`risk` |
| 行 3 | `T1 · 基础物资`（品质/类别，不写概率） | `lootHint` |
| 选中详情条 | `推荐：… ｜ 掉落：… ｜ 每局随机：出生点/敌人/物资/撤离点/门锁 ｜ 当前：主武器 — / 无护甲` | `recommendText/lootHint`；当前武装现读 loadout |

- 卡片不塞推荐装备/长掉落表（167px 不够）；它们只在选中详情条出现。详情条固定单行，超长省略 + `title`，不换行挤下方三栏。
- 单选 `<button type="button" aria-pressed>`；选中 = `aria-pressed=true` + `.selected`（2px 青内框 + 左 3px 青条，沿用 `.gitem.selected`）+ `data-selected`。点击即 `save.settings.selectedMapId = id` → `saveNow()` → 刷新；重渲染后按 `data-map-id` 恢复焦点。
- 默认：`save.settings.selectedMapId`，无/未知回落 `camp_mist`。**5 图全开放，无锁定/解锁进度、无玩家等级**；`难度 1–5` 即唯一等级语义。推荐装备只提示，不阻止开始（仍只有原 `ready` = 有主/手枪才禁用 `start-raid`）。难度 ≥3 且无主武器时，详情条尾加 `map-warning`：`建议携带主武器与护甲（仍可进入）`。
- 仍只有一个主按钮 `start-raid`（位置不变）：文案 `开始行动 · {当前图名}` + `data-map-id` + 完整 `aria-label`。`App.startRaid()` 把当前 `mapId` 传给 `new RaidSimulation({seed, save, mapId})`；`result-again` 同图新种子；回基地可改选。`?test=1`：`startRaid(seed?, mapId?)`（第二参仅本次生效，不写存档）、`selectMap(mapId)`、`getMaps()`、`getState().selectedMapId`；快照含 `mapId/mapName/difficulty`。旧 `startRaid('e2e-loot-seed')` 继续用当前选中图（默认 `camp_mist`）。
- **不预览种子/地图**：入前只写“每局随机”，不显示种子输入、不画缩略图/布局（保留探索、降低负担）。进入后暂停页、结算页在现有 `行动种子` 前补 `{地图名} ·`（不加行）；可复现种子只开放给 `?test=1`。
- 5 图速查（maps 定稿，全开放）：`雾林营地 1★ 拾荒者/游荡者 T1`、`断桥补给站 2★ 拾荒者/游荡者/守卫 T2`、`旧城封锁区 3★ 游荡者/守卫/精英 T3`、`地下泵站 4★ 游荡者/守卫/哨兵/精英 T4`、`天穹枢纽 5★ 游荡者/守卫/哨兵/精英 T5`。

## 2. 枪匠：配件整备与数值预览

**独立模态 `GunsmithModal`（是；不新增导航）**：基地三栏已满，新面板 908×580，沿用 `.modal-backdrop` + `.inventory-panel` 的边框/底色/网格纹（z45）；标题 `枪匠 · 配件整备`，kicker `WORKBENCH // 改配件，不改基础武器`。不做护甲升级页签（本期无此数据；装备修改 = 枪械配件）。

**入口 2 个**：① 整备栏头右侧 `枪匠 · 配件`（`gunsmith-open`；默认选当前装备的 primary → sidearm → 仓库第一把武器）；② 仓库选中武器时详情操作区新增 `改装配件`（`action-gunsmith`，带该 uid，打开即选中）。无武器空态 `gunsmith-empty`：`仓库没有可改装武器：去商人购买，或先领取基础装备`。

- 左 220px `选择武器`：仓库所有 `category='weapon'` 的按钮 `gunsmith-weapon`（`data-item-id/data-uid/data-selected`）：名称 + 主武器/手枪 + 已装备 + `配件 n/5`。
- 中 280px `槽位 n/5`：固定 5 行 `sight 瞄具 / muzzle 枪口 / magazine 弹匣 / grip 握把 / stock 枪托`（`gunsmith-slot-${slot}`、`data-occupied`）。已装：图标 + 名称 + 品质字 + `卸下`（`gunsmith-detach-${slot}`）；空：`未安装`。空槽也显示，教育槽位存在。
- 右 `配件库`（列内 `overflow-y:auto`，`overscroll-behavior:contain`）：只列**仓库拥有 + `fits` 含当前武器 class** 的配件，按槽分组。每行 `gunsmith-install-${itemId}`：图标 + 名 + 品质 chip + 一句修正（`散布 −0.4°`）。槽已占 → 按钮 `替换`，成功后 toast `已替换 瞄具：红点瞄具 → 全息瞄具（旧件留在仓库）`。已装于本武器 → 禁用 `已安装`；装在其他武器 → 禁用 `已装于「{武器名}」`；未拥有不列。无可用 → 空态：`没有适配 {武器名} 的配件；商人可购：{从 SHOP_STOCK 过滤的配件名}`。**不做配件拖拽。**
- **数值预览 `gunsmith-preview`**（固定在中列下/右列顶，随安装即时更新）：7 行 `伤害 / 弹匣 / 散布 / 射速间隔 / 换弹 / 射程 / 噪音`，每行 `基准 → 改装后`（`→` 文本）；有变化的后值加粗青色 + `Δ`（`+2`/`−30%`）+ `data-changed="true"`，无变化 `—` 占位不跳动。每行 `gunsmith-stat-${key}`（`data-before/data-after`）。**不靠颜色单独表意**。
- 数值只取 `src/core/attachments.ts` 的最终属性解析（content 契约：base + 全部已装配件 mods 累加后**一次性** round/clamp；`damagePct/spreadAdd/fireIntervalPct/magazineAdd/reloadPct/rangePct/noisePct`）。**UI 不逐件相加/逐件 round、不复制公式；`RaidSimulation` 用同一解析**，保证枪匠显示=局内实际。底部小字：`显示为全部已装配件的累计结果；卸下即回退。`
- 装/卸即 `commitSave`；整备槽武器副标题（现 `伤害 24 · 弹匣 30`）改最终值并追加 `· 配件 n`；仓库详情加 `已改装 n 件`（空间不够至少保前者）。`替换` 必须同一事务先卸旧再装新，不直接覆盖。
- 数据：`weaponMods[weaponStackUid][slot] = attachmentStackUid`。配件仍是仓库里的 1×1 `ItemStack`，引用不复制、不扣数量；只调 `core/attachments` 纯函数（同一 `cloneSaveData`），卸下只删引用不移动物品。
- 失败防御 toast：`无法安装：该配件不适用于此武器` / `无法安装：该配件已装在其他武器上`；不改存档、不抛异常。不兼容/未拥有走上面的列表规则。
- **已装不可卖**（BaseScreen 详情 + `App.sell` 双保险）：武器有任意 `weaponMods[uid]` → `action-sell` 禁用，`title="先到枪匠卸下 n 件配件再出售"`；被引用的配件 → 禁用，`title="已安装在「{武器名}」上，先卸下再出售"`；`App.sell` 拦截并 toast `已安装的配件需先卸下才能出售`（已装备武器沿用原“先卸下才能出售”）。卸下后立即可卖。
- **阵亡/超时**：`settle` 丢失带配件的初始武器时清 `weaponMods` 对应项；回基地枪匠不再列出该武器；丢失物沿用 `result-lost` 列表，不新建结算区块。

## 3. 局内 HUD：门卡 / 撬锁 / 上锁容器 / 随机图

**单一事实源**：`getSnapshot()` 增 `mapId/mapName/difficulty` 与 `nearbyInteractable?: {kind:'container'|'door'|'extract', id,label,prompt,available}`（maps 契约；旧 `nearbyContainer` 保留）；`ChannelSnapshot.kind` 增 `'unlock'`。HUD 优先新字段、缺失才回落旧逻辑；**不自行比距离/判优先级，只显示 sim 给的这一条 prompt**。E 优先级（maps 定稿）：① 撤离读条中不切换；② 生效撤离点内 → E 启撤离；③ 46px 内最近可交互对象（**门与容器同距时门优先**）：未解锁门/锁箱 → 尝试解锁（门卡 E 即开 0ms；撬锁进 `channel.kind='unlock'`；缺卡/缺工具仅 toast 不读条）；④ 普通/已解锁容器 → 原按住 E 搜刮；⑤ 已搜过容器即时重开。

| 场景 | `hud-prompt` 文案（sim `prompt`） | 按 E / 结果 |
|---|---|---|
| 未解锁门，有卡 | `按 E 刷开 值班室铁门（琥珀门卡）`，`available:true` | 即开；门卡**不消耗**；toast `已刷开 值班室铁门` |
| 未解锁门，缺卡 | `需要「琥珀门卡」`，`available:false`（HUD 尾加 ` · 按 E 尝试`） | 只 toast `需要「琥珀门卡」`，无读条、不开门 |
| 上锁容器，有撬锁片 | `按住 E 撬锁 工具柜（撬锁片×1）` | 进 `unlock` 读条 2.4s；成功才扣 1 片 + `已撬开 工具柜`；随后仍需按住 E 搜刮 |
| 上锁容器，缺片 | `需要 撬锁片 ×1` | 只 toast `需要 撬锁片 ×1` |
| 普通/已解锁容器 | 沿用 `按住 E 搜刮 木箱` | 原 1.0–2.6s 搜刮读条 |
| 生效撤离点内 | `按 E 开始撤离 · {撤离点名}`（sim 未给则 HUD 用 label 兜底） | 原 8s 撤离；读条中只显示当前 channel |

- 缺卡/缺工具/中断/惊动消息沿用 sim 的现有 `toast` 事件（`需要「钴蓝门卡」`、`离开范围，撬锁中断`、`受击，撬锁中断`、`撬锁声惊动了附近敌人`），App 的 `toast` 分支已接 warn，无需 UI 另造；**缺卡/缺工具绝不能误报成功或扣物**。
- **读条**：`channel.kind==='unlock'` 复用 `.hud-channel`（`data-kind="unlock"`，顶边/进度用 `--gold`，区别于青色 container、绿色 extract/medical）；label 如 `撬锁 值班室铁门`；`CHANNEL_HINTS.unlock = '松开/离开/受击会中断 · 成功才扣 1 个撬锁片 · 会发出声响'`。读条时 prompt 隐藏（现有逻辑）。`unlock_start` 播 `ui`（不 toast）；`unlock_done` → App `toast(text,'good')` + `sound.play('loot_open')`，text 由 sim 给完整句（`已刷开 值班室铁门`/`已撬开 工具柜`）。
- **可视变化**：`DoorEntity.opened=true` → `RaidScene` 把 `door_closed` 切 `door_open`，同帧解除移动/子弹/视线/AI 寻路阻挡；锁标消失。**门绝不能烘进静态地图**，用 `syncDoors()` 按 `sim.doors` 动态绘制。上锁容器解锁后切“已解锁/未开”贴图（去锁标），提示自动变为 `按住 E 搜刮 …`，仍需搜刮。世界内只画金色 `锁` 字/像素锁 + 短名；完整“需要什么/按 E”只进底部 HUD，避免遮准星。
- **不遮准星**：不新增居中 toast/大 banner；`hud-prompt`/`hud-channel` 在 DOM 中先于 `.hud-crosshair`（其 z-index 3）且 `pointer-events:none`，准星压在提示之上；只显示一条提示。不改 `.hud-tutorial`/右侧 `hud-extracts` 的位置宽度。
- **地图/区域/远端撤离**：`hud-zone` 改为 `${mapName} · ${zoneName}`（如 `地下泵站 · 输水廊道`），`title` 全名；两段均来自 snapshot。右侧 `hud-extracts` 仍只列 2–3 个 `active` 点（不显示未开放候选），沿用箭头 + `xx m · 前往/就在区内`；大图距离仍用 `formatMetres`。`.extract-name` 单行 ellipsis + `title`，不换行挤掉下一行。暂停/结算 seed 行加 `{mapName} · `；`Overlays.CONTROLS` E 行改 `E 交互：搜刮 / 开门·刷开 / 撬锁（按住）/ 撤离区内开始撤离`，新增一行 `门禁：门卡门=按 E；撬锁/搜刮=按住 E；缺卡/缺工具只提示，不消耗`。`index.html` 页脚 `E 搜刮 / 撤离` → `E 交互`。
- **背包里的锁**：`InventoryModal` 在 `!container.unlocked` 时显示 `尚未解锁 · 需要「琥珀门卡」/ 撬锁片`（复用 `inv-container-locked` 并替换文案），网格保持 dim；解锁后照旧 `尚未开启` → 搜刮读条 → `已开启`。

## 4. 收藏图鉴与物品区分

- **数据**：`category:'collectible'` + `ItemDef.collectible:{setId,order}`（6 件，id 以 content 为准）；`save.collection: Record<itemId,true>`，缺省 `{}`，不升版本。
- **何时记录**：**只在 `settle` 把收藏品真正带出时**记 `true`——撤离成功 = 背包 + 安全箱全部（含仓库满被自动折算的）；阵亡/超时 = 仅安全箱内。看见/拿进背包/失败丢失都不记；卖出不清除。记录放 `RaidSimulation.settle`（或 content 的纯函数），**不在 UI 里改**。
- **入口 `collection-open`**：基地头部（音效/操作说明旁）新增小按钮 `图鉴 3/6`（`aria-label="收藏图鉴，已收藏 3 / 6"`），始终显示（0/6 也给入口）；不加导航 tab。
- **`CollectionModal` 560×400**（同 `.modal-backdrop`）：标题 `收藏图鉴`，kicker `ARCHIVE // 仅记录已安全带出的收藏品`；顶行 `已收藏 3 / 6` + 6 格进度条（`collection-progress`）；2×3 卡片（`collection-card`、`data-item-id`、`data-found`）。
  - 未发现：暗色剪影（图标 `filter:brightness(0)` 或空框）+ `???` + 品质（`quality-chip` 品质名+●数，给目标线索）+ 来源提示（content 获取表，如 `来源：上锁保险箱 / 精英掉落`；无则 `尚未带出`）。**不显示名称/描述/价值**。
  - 已发现：图标、名称、品质、价值、描述 + `已收藏 ✓` 章（文字+符号，不只靠绿）。
  - 卡无操作按钮；`collection-close`/Esc/点遮罩关闭；内容尽量一屏，不够只让面板内滚动。
- **收藏品 vs 纯出售品**：基地/局内物品详情的品质 chip 后加类别 chip（`item-kind-tag`）：收藏品 `收藏品 ◆`（金）；普通 `valuable` → `可出售物资`（灰，说明 `仅计价值，不入图鉴`）。网格 item：收藏品加小 `◆` 角标（`data-collectible="true"`、`aria-hidden`）；`valuable` 无角标。描述补一句：收藏品 `首次安全带出即点亮图鉴；卖出不清除记录。`；valuable `出售换钱，不进入图鉴。`
- **结算提示**：`App.finishRaid` 对比 `settle` 前后 `collection`；有新增时在 `.result-money-notes` 追加一行（不新建区块）：`新收藏：铜质罗盘、旧月台票（图鉴 4/6）`，`result-new-collection`；无新增不渲染。回基地后 `图鉴 n/6` 刷新。
- 两个新模态共用 `openModal/closeModal` 小工具（焦点记录、`inert`、Esc、还原焦点），不复制两套。

## 5. 无障碍（新增界面必须满足）

- **键盘完整**：地图卡、安装/替换/卸下、图鉴开关全为原生 `<button type="button">`；Tab 顺序=视觉顺序。配件流程不依赖拖拽；不新增必须记忆的字母热键（E 仍只属局内）。地图卡用 `aria-pressed`（不用未实现方向键的 `role=radio`）。
- **模态焦点**：`role="dialog" aria-modal="true" aria-labelledby`；打开时 `.base-screen` 设 `inert`（备选 `aria-hidden="true"`），焦点到面板首个有意义控件/关闭按钮；Tab 在面板内循环；Esc 关闭；关闭后焦点回触发按钮（`gunsmith-open`/`action-gunsmith`/`collection-open`）。**重渲染（安装/卸下）后焦点还给等价控件**（禁用时移到相邻按钮），不能掉到 `body`。`App.handleKeyDown` 的 `base` 分支先处理这两个模态 Esc；模态打开时 Tab 不走局内逻辑。
- **不只靠颜色/形状**：难度=星+`难度 n/5`+风险词；品质=色+`quality-chip` 文字+●；锁=锁 glyph+`锁`字+`hud-prompt`；收藏=剪影+`???`+来源，已发现 `✓ 已收藏`；数值变化=`→`+数字+Δ；禁用原因用文字/`title`/面板空态解释。
- **对比字号**：新正文/按钮 ≥12px（`btn.small` 旧 11px 不用于新关键按钮）；门禁/缺卡/`hud-prompt` ≥13px；不用 `--mid` 承载必要信息；tone 只做强调。选中=青框+左条+`aria-pressed` 三重；disabled 不只靠 `opacity:.4`，旁边要有解释。
- **动效**：门/锁/收藏不闪屏；解锁用静态 `✓`/贴图切换 + toast；新 hover/transition 在 `@media (prefers-reduced-motion: reduce)` 下 `animation:none; transition:none`；保留受击 420ms 单次红闪，新元素不得模仿 timer blink。
- **读屏**：toast 已有 `aria-live=polite`；缺卡/成功/中断/新收藏都经 toast 或结果行可读；`hud-prompt` 加 `aria-live="polite"`（仅此节点，别给每帧 HUD）；装饰图标 `aria-hidden=true`，按钮 `aria-label` 含对象名（如 `卸下 瞄具：红点瞄具`）；模态 `aria-describedby` 指向一句约束说明。
- **命中区**：新按钮最小约 28×28px（高 ≥26、间距 ≥4）；地图卡整卡可点、高 ≥44px；`collection-open` 不够高时外包 28px 按钮。

## 6. 验收（可执行）

**自动/回归（实现后 QA 执行）**
- `npm run typecheck && npm run lint && npm run test && npm run build` 全绿；旧 `e2e/game-flow.spec.ts` 不改断言仍过（`start-raid` 可直进、Tab 暂停、result 不变）。新增覆盖：点 `map-card-*` → reload 后 `getState().selectedMapId` 保留 → `start-raid` → `sim.mapId` 一致；同 `(mapId,seed)` 布局一致、不同 seed 至少两类要素变化；枪匠安装/卸下后 `gunsmith-stat-*` 的 `data-after` 与 `effectiveSpec` 一致、卖出守卫、失败清 `weaponMods`；门卡不消耗、缺卡无状态变更、撬锁中断不扣/成功扣 1；收藏成功全记/失败仅安全箱/纯卖品不记/卖出不清；普通 URL 下无 `__SJZ_DEBUG__`。
- 旧 `nearbyContainer`、`startRaid(seed)`、`getContainers()`、`getActiveExtracts()` 保留原语义；旧单测夹具仍可用（新快照字段为可选或已同步全部夹具）。`tests/core/economy.test.ts` 的 `SHOP_STOCK` 精确断言、`tests/world-map.test.ts`、掉落表全量统计按 content/maps 设计同步更新（预期内）。

**真人 5 分钟（首次玩家，新档）**
1. 启动基地：5 张地图卡可见，默认 `camp_mist`；点 `断桥补给站` 看详情再改回，选中态明显。
2. 仓库选武器 → `装备`；弹药/绷带 → `补给`（或一键整备）；看到 `开始行动 · 雾林营地` 与“装备就绪”。
3. 进入：`hud-zone` 显示 `雾林营地 · 区域名`；前 60 秒不出现精英；靠近门/锁箱时 HUD 明确“需要什么 / 按 E 还是按住 E”，同屏只有一条提示。
4. 拿一件物品开 Tab：能分辨 `◆ 收藏品` 与 `可出售物资`；把收藏品放安全箱；关闭面板后倒计时恢复。
5. 5 分钟内进开放撤离点按 E 读完 8 秒 → 结算；若首次带出收藏品看到 `新收藏 …`；回基地点 `图鉴 n/6`，新卡点亮、未发现仍 `???`。
6. 打开 `枪匠 · 配件` / `图鉴` 均可 Tab 操作、Esc 关闭并回到触发按钮。**通过标准：首次接触的玩家不读说明，5 分钟完成“选图→整备→进入→识别门禁→撤离→看图鉴”闭环。**

**真人 10 分钟（完整一局）**
- 选 `old_town`(3★) 或 `pump_station`(4★)，带 ≥1 个配件进入；一局中：普通容器搜刮 ≥2、门/锁尝试 ≥2 类（有卡刷门、撬锁成功；故意缺撬锁片按 E 看 toast）、带出 ≥1 件新收藏品；敌人/哨兵/精英强度符合 maps 难度表。
- 失败对照各 1 次：收藏品在背包阵亡/超时 → 不记、回基地图鉴不亮；同件放安全箱后失败 → 图鉴亮且基地可见。门卡成功刷门后仍在背包/安全箱；撬锁中断不扣、成功扣 1 片。`result-again` 同图新种子；`result-base` 后可改图。
- 难度降低感性验收：与 v1.0 旧主图 3 局基线对比，在 `camp_mist` 用 3 个不同 seed 记录“首遇敌时间、前 60 秒是否接敌/掉血、首击后是否立刻濒死、2 分钟内死亡数”，阈值对照 maps §6 数值目标并留记录；目标：`camp_mist` 首遇敌/无伤窗口明显长于旧图，新玩家前 3 局至少 1 次撤离，且只看卡片星数+实际交火强度能说出哪张更难（≥4/5 人答对）。不在此另造数值。

**随机性**：`startRaid('ux-a','camp_mist')` 连开两次 → 出生点/敌人/容器/撤离点/门位摘要逐项相等且 `raidSeed='ux-a'`；换 `'ux-b'` → 至少两类不同；不传 seed 连开两局 → `raidSeed` 不同；`result-again` → 同 mapId 新 seed；整备/商店操作不改 `selectedMapId`。三局截图至少出生点/撤离点列表不同。

**新内容可达性**：按 `content-economy.md` 获取表逐项走查：`SHOP_STOCK` 新在售项在基地可买且入仓库；不卖的收藏品/门卡/高级配件在 T1–T5 掉落表有表项，未发现图鉴卡显示来源提示，枪匠空态提示可购来源；不允许只有 `__SJZ_DEBUG__.giveItem` 才能见到的“展示品”。

## 7. data-testid 清单（新增；已有保留）

| 区域 | testid / 属性 |
|---|---|
| 地图 | `mission-strip`、`map-card-${mapId}`（`data-map-id/aria-pressed/data-selected`）、`map-detail`、`map-detail-recommended`、`map-detail-loot`、`map-warning`；`start-raid`（新增 `data-map-id`）、`start-target` |
| 枪匠 | `gunsmith-open`、`action-gunsmith`、`gunsmith-modal`、`gunsmith-close`、`gunsmith-weapon`（`data-item-id/data-uid/data-selected`）、`gunsmith-slot-${slot}`、`gunsmith-detach-${slot}`、`gunsmith-install-${itemId}`、`gunsmith-preview`、`gunsmith-stat-${key}`（`data-before/data-after/data-changed`）、`gunsmith-empty`、`gunsmith-note` |
| 收藏 | `collection-open`、`collection-modal`、`collection-close`、`collection-progress`、`collection-card`（`data-item-id/data-found`）、`item-kind-tag`、`result-new-collection`；网格 `data-collectible="true"`（非 testid） |
| HUD | 复用 `hud-prompt`（新增 `data-kind/data-available`）、`hud-channel`（`data-kind="unlock"`）、`hud-zone`（含地图名）、`hud-extracts`、`toast`；`hud-root/hud-hp` 等不加名 |
| 背包/帮助 | `inv-container-locked`（文案含需求）、`inv-container-grid` 不变；`pause-*`/`help-*` 不变 |
| 调试 API（非 testid） | `startRaid(seed?, mapId?)`、`selectMap(mapId)`、`getMaps()`、`getState().selectedMapId`、`getDoors()`（建议）、`getState().sim.nearbyInteractable`；旧方法不改名/不删 |

`${slot}` = `sight|muzzle|magazine|grip|stock`；`${key}` = `damage|magazine|spread|fireInterval|reload|range|noise`（常量表导出；E2E 读 `data-before/after`，不抓中文文本）。

## 8. 实施拆分（按文件，建议顺序）

| 批次 | 文件（主） | 工作 |
|---|---|---|
| P0 契约/数据 | `src/data/maps.ts`（目录/门/锁）、`src/data/{items,weapons,lootTables}.ts`、`src/core/attachments.ts`、`src/core/types.ts`、`src/core/save.ts` | 5 图/`mapId`、`DoorDef/LockSpec`、附件/收藏定义与纯函数；`weaponMods/collection/settings.selectedMapId` 迁移；**先锁导出名**（`MAP_CATALOG` 以 maps 落盘为准）再让 UI 接；同步更新 `SHOP_STOCK`/掉落表测试。 |
| P0 仿真 | `src/sim/types.ts`、`src/sim/RaidSimulation.ts` | `options.mapId`/`buildRaidMap`；`doors`/锁/容器解锁；E 优先级、`unlock` channel、`unlock_start/done`（`unlock_done.text` 为完整用户句）、`nearbyInteractable`、快照 `mapId/mapName/difficulty`；`settle` 记 `collection`/清 `weaponMods`；旧字段 additive。 |
| P0 App | `src/app/App.ts`、`src/app/types.ts` | `selectedMapId` 读写、`startRaid(seed?,mapId?)`、`enterRaid`；枪匠/图鉴 Actions 与保存；`unlock_*`→toast/sound；`newCollection`/`mapName`；base 模态 Esc/焦点；debug 增补。 |
| P0 基地 UI | `src/ui/BaseScreen.ts`、`src/ui/GunsmithModal.ts`(新)、`src/ui/CollectionModal.ts`(新)、`src/ui/styles.css` | 地图条；枪匠三栏+预览；出售守卫/徽标；`collection-open` 与图鉴；`item-kind-tag`；`map-detail` 当前 loadout；新增 `.mission-strip/.gunsmith-*` 样式与 reduced-motion。 |
| P0 局内 UI/场景 | `src/ui/Hud.ts`、`src/ui/InventoryModal.ts`、`src/ui/Overlays.ts`、`src/ui/ResultScreen.ts`、`src/scenes/RaidScene.ts`、`src/gfx/*`、`index.html` | prompt 走 `nearbyInteractable`；`unlock` 提示/进度色；`hud-zone` 地图名；容器锁 state；帮助/页脚文案；`door_closed/door_open`、锁 glyph、`syncDoors()`；种子行加地图名；`result-new-collection`。 |
| P1 验证 | `tests/**`、`e2e/**` | 新单测/E2E（§6）；旧 E2E 回归；键盘 Tab/Esc/读屏 + reduced-motion 手测；三张截图（基地地图条、枪匠预览、图鉴/门禁 HUD）进证据。 |

**依赖/风险**：地图条/枪匠以 content/maps 落盘导出名为准（先读后接，不复制常量）；若 maps 最终改 `nearbyInteractable`/`unlock` 命名，HUD 仍只认单一快照字段。`weaponMods`/`collection` 的 uid/itemId 需 `validateSave` 白名单；`camp_mist` 默认只在 App，sim 不传 `mapId` 仍是旧 `MAIN_MAP`。**不新增**顶层路由、玩家等级、护甲升级、种子编辑、地图预览图，避免超范围。
