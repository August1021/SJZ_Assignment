# SJZ v1.1.0 — 内容扩展 / 五图随机 / 门禁与枪匠 验收报告

- 日期：2026-12-30
- 分支：`feat/v1.1-content-expansion`（基线 `main@6e10c9e` / v1.0.0）
- 交付：单文件离线 `dist/game.html`，1,718,763 B（gzip 459.68 kB），sha256 `b3d69d87174a75920b8a362ceb8f499c0438d1367adc1cbb410a102e4f01d993`
- 设计：`docs/design/v1.1/`（content-economy / maps-encounters / ux-flow / README）
- 本报告只记录实际执行过的验证；未验证项在「已知限制」中明确列出。

## 1. 用户目标 → 结果

| 用户要求 | v1.1 结果 |
|---|---|
| 降低当前难度、增加新手保护 | 旧敌感知/伤害/射速/护甲下调（游荡者 HP 60→52、守卫 110→95、精英 260→215 等）；D1 仅 6 名侦察向敌人；开局 60s 感知宽容（视距 ×0.8、听距 ×0.55，伤害不变）；D1 没有精英、没有门卡门 |
| 至少 5 张地图，主题/难度/出生点/敌分布/撤离/随机性不同 | 5 张：雾林营地 D1、断桥补给站 D2、旧城封锁区 D3、地下泵站 D4、天穹枢纽 D5。每图静态建筑不同，按 `(mapId, seed)` 随机出生点、敌种/位置/巡逻、容器位置与品质、撤离候选、门和锁箱位置。10 个种子抽样：每图出生点 ≥3 种、敌人/容器/门/撤离候选组合 ≥5 种（`tests/world-raid-maps.test.ts`）；Lead 的 30 种子探针（seed-0..29）显示每图出生点 7–8 种、所有布局组合均不同 |
| 扩展武器/护甲/医疗/纯卖品/收藏品 | 69 个物品定义，新增 50 个：13 武器（10 新）、6 护甲（4 新）、5 医疗（3 新）、5 弹药（3 新）、10 新纯卖品、6 收藏品、11 配件、2 门卡 + 撬锁片；旧 19 个 ID 与旧 6 张 loot 表保留。均测试有真实来源（商店/掉落表） |
| 枪械配件、改装/升级、配件数值修正 | 5 槽（瞄具/枪口/弹匣/握把/枪托）11 个配件；枪匠面板安装/卸下/替换，base→after 实时显示 7 项数值；`resolveWeaponSpec` 统一计算并接入模拟（伤害、弹匣、散布、射速间隔、换弹、射程、噪音、霰弹 pellets）；带配件武器/已装配件不可出售；失败结算连同配件一起移除 |
| 门卡、门禁、撬锁、锁箱/军械箱 | 关闭门阻移动/子弹/LOS/手雷/寻路；门卡不消耗（背包+安全箱）；撬锁按住 E 2.4s、成功才扣 1 撬锁片、松开/离开/受击中断不扣；`keycache` 保底门卡且保证 R0 可达；锁箱先解锁再搜刮；撬锁声会引敌 |
| 2D 俯视角、32px 方块风、单文件离线零外链 | 沿用 Phaser 4 俯视角与程序化 32px 方块纹理，110 张实体纹理 + 5 别名（新增 20 张：2 新敌人各 8 帧、2 尸体、门开/关）；`dist/game.html` 0 外链、0 console error、0 pageerror |

## 2. 五张地图（`buildRaidMap(mapId, seed)`）

| id | 名称 | 难度 | 尺寸 | 敌人 | 精英 | 容器 | 撤离候选 | 门（锁） | 门卡缓存 / 锁箱 |
|---|---|---:|---|---:|---:|---:|---:|---|---|
| `camp_mist` | 雾林营地 | 1 | 40×30 | 6（3 拾荒者+3 游荡者） | 0 | 14 | 4 | 1 撬锁门 | 无门卡；1 撬锁军械箱 |
| `relay_road` | 断桥补给站 | 2 | 48×34 | 9（拾荒者/游荡者/守卫） | 0 | 16 | 4 | 1 琥珀门禁门 + 1 撬锁门 | 1 琥珀缓存柜；1 撬锁箱 + 1 琥珀军械箱 |
| `old_town` | 旧城封锁区 | 3 | 72×48 | 12（含 1 哨兵、1 精英） | 1 | 18 | 5 | 2 琥珀门禁门 + 1 撬锁门 | 1 琥珀缓存柜；2 撬锁箱 + 1 琥珀军械箱 |
| `pump_station` | 地下泵站 | 4 | 56×42 | 12（守卫/哨兵/游荡者/拾荒者） | 1 | 18 | 5 | 琥珀 + 钴蓝 + 2 撬锁门 | 2 缓存柜（琥珀/钴蓝）；2 撬锁箱 + 1 钴蓝军械箱 |
| `sky_hub` | 天穹枢纽 | 5 | 72×48 | 14（含 2 精英） | 2 | 20 | 5 | 2 琥珀 + 1 钴蓝 + 2 撬锁门 | 2 缓存柜；2 撬锁箱 + 琥珀/钴蓝军械箱各 1 |

- 所有新图静态骨架均由 `src/data/raidMaps.ts` 构建：营地围栏与石屋、公路+四处站房+断桥哨卡、泵站九房间金属回廊、天穹外环+五舱门。`old_town` 直接复用旧城 72×48 街区几何，但重新随机投放所有动态对象。
- 地图校验 `validateRaidMap`（`npm test` 的 30+ 种子抽样）：玩家/所有敌人与巡逻点/撤离候选/所有门卡缓存都在**不开门可达集 R0**；所有容器在开门后的可达集 Rall；敌人距出生点 > 450px（实际生成 ≥480px）；每图有出生点附近无锁木箱、至少 1 把锁。
- 门是动态 1×1 实体，不烘焙进地图纹理；由 `RaidScene.syncDoors()` 按 `closed/open` 状态渲染。新敌人与新尸体纹理已注册（catalog 115 个 key）。

## 3. 内容与经济

- 物品定义 69 个：13 武器、5 弹药、6 护甲、5 医疗、1 投掷物、19 贵重/纯卖品、6 收藏品、11 配件、3 工具。
- 武器 class 覆盖 pistol / smg / shotgun / carbine / rifle / assault / dmr / sniper / lmg；新枪以 `pellets` 支持霰弹多弹丸（1 发 8 弹丸独立命中/护甲结算）。
- 6 护甲：轻甲/重甲（旧）+ 侦察/中型/堡垒/外骨骼；移动速度与冲刺耗体修正只在耐久 > 0 生效。
- 5 医疗：绷带/急救包（旧）+ 喷雾（限低于上限的溢出治疗）、镇痛剂（HP<40 才可用）、兴奋针（满血可用于回体）。
- 11 配件（5 槽）：红点/瞄准镜、消音器/补偿器/霰弹缩口、扩容/快拔弹匣、垂直/轻型握把、轻型/重型枪托。所有 `mods` 先累加再整套一次取整；`assault` 五件套算例落地为 `25 / 2.4 / 104 / 36 / 2310 / 945 / 0.55`。
- 6 收藏品「旧城拾遗」：褪色车票、玻璃底片、勘探手记、铜壳罗盘、封存胶片、旧城铜印；只在 settle 真正带出时写入 `SaveData.collection`（成功=背包+安全箱，失败/超时=仅安全箱）；基地图鉴显示 0/6→6/6、剪影、品质与来源提示。
- 20 个新掉落表：`crate/cabinet/safe` 的 t2–t5 + `keycache_amber/cobalt` + `corpse_scavenger/sentinel`；旧 6 表逐条对比未改（`tests/core/loot.test.ts` 的 BASE 对照）。
- 存档仍 `version: 1`：`weaponMods`、`collection`、`loadout.tools`、`settings.selectedMapId` 缺省兼容旧 v1.0 JSON；坏指针/不兼容配件/非收藏品记录在 `validateSave` 中清理。
- 商店 19 项（旧 5 + 新 14）：新增 5.56/霰弹/重弹、左轮/霰弹枪/卡宾枪、侦察/中型甲、喷雾、红点/扩容弹匣/前握把/轻型枪托、撬锁片。所有新物品有真实来源：`tests/item-acquisition.test.ts` 全绿。

## 4. 交互与 UI

- 基地：顶部 5 图卡片（难度星、敌种、风险）+ 推荐/掉落摘要；点击选择持久化到 `settings.selectedMapId` 并立即刷新开始按钮（`开始行动 · 断桥补给站`）；刷新页面后仍选中；开始行动使用选中地图。`BaseScreen` 仓库详情增加收藏品/纯卖品/配件标签和「改装配件」入口；`图鉴 n/6` 入口。
- 枪匠：`gunsmith-open` → 武器列表 → 5 槽状态 → 适配配件列表（一键安装/替换/卸下）；7 项 base→after 预览带 `data-before/after/changed`；带配件武器/已装配件出售按钮禁用（经济层二次拦截）。
- 局内：统一 `nearbyInteractable` 提示（按住 E 搜刮 / 按 E 刷门卡 / 按住 E 撬锁 / 缺卡缺工具）、撬锁 channel 进度与中断提示、容器解锁状态、门卡/收藏品物品标签、新医疗品 HUD 子行、地图名+区域名。`CHANNEL_HINTS.unlock` 说明「成功才扣 1 个撬锁片 · 会发出声响」。
- 结算：显示地图名、新收藏品通知；成功保留 `collection`/`weaponMods`，失败移除初始武器+其配件并清空 `loadout.tools`；幂等 `settle`（单元测试）。
- 无障碍：新按钮均有 `aria-pressed` 字符串、focus-visible 沿既有样式、颜色+文字/星标双编码；`prefers-reduced-motion` 下禁用新卡片/动画过渡。

## 5. 实际执行的验证（最终树）

命令与完整日志见 [`logs/verify-full.log`](logs/verify-full.log)、[`logs/coverage.log`](logs/coverage.log)。

- `npm run verify:full` → **exit 0**
  - `npm run typecheck`：0 错误（`tsconfig.json` + `tsconfig.node.json`）
  - `npm run lint`：0 warnings / 0 errors
  - `npm run format:check`：All matched files use Prettier code style（`.prettierignore` 排除用户环境的 pelican 草稿）
  - `npm test`：**27 test files / 336 tests all pass**（v1.0 为 22 files / 245 tests；新增 content 13、attachments 15、v11 maps 6、locks 20、sim v11-content 26 等）
  - `npm run build`：dist/game.html 1,718,763 B；gzip 459.68 kB
  - `npm run check:offline`：PASS — no external tag/import references；inline script tags: 1
  - Playwright E2E：**7/7 passed**（42.5s）：旧 3 条（基地→行动→HUD/移动/Tab；搜刮→撤离→结算→重载；商店/装备/放弃按阵亡）全保留通过 + 新 4 条（选图/持久化/启动地图；枪匠安装/预览/卸下/出售拦截；门卡不消耗 + 撬锁解锁再搜刮；收藏品带出结算与图鉴）
  - `npm run smoke`：Chrome `file://` 冒烟全 PASS；0 HTTP(S)/WS 请求、0 console.error、0 pageerror
- 手工浏览器探针：真实构建下依次启动 5 张图（`?test=1`）全部进入 raid、0 pageerror；截图见下。
- 截图（`docs/evidence/v1.1/screens/`）：
  - [基地 v1.1（五图卡+图鉴入口）](screens/base.png)
  - [枪匠面板（数值预览 + 已安装）](screens/gunsmith.png)
  - [门禁/锁箱交互与 HUD](screens/locks.png)
  - [收藏图鉴 2/6](screens/collection.png)
  - 五张地图局内：`map-camp_mist.png` / `map-relay_road.png` / `map-old_town.png` / `map-pump_station.png` / `map-sky_hub.png`
  - 另：`relay-road-hud.png`
- 覆盖率（`npm run coverage`）：全仓 statements 70.25% / branches 59.02% / functions 61.87% / lines 72.24%；`src/core` lines **96.65%**、`src/data` **92.54%**、`src/sim` **88.28%**；UI/render 未计入单测覆盖（由 E2E/手工截图覆盖）。未改动覆盖率阈值配置。

## 6. 设计与实现偏差 / 已知限制

1. 4 张新图采用「程序化静态骨架 + 运行时随机投放」，不是手写大段 ASCII；满足主题/尺寸/布局差异与每局随机，便于加种子校验。`old_town` 复用旧城几何与旧区划。
2. 新武器/护甲/医疗/配件/收藏品**复用既有图标纹理**（`pickup_*`）以保证 32px 原创方块风格与 catalog 一致性；新增的原创贴图集中于 2 个新敌人（各 8 帧）、2 个尸体、开/关门，共 +20 张。
3. 5 图的锁型/数量是固定配置（保证每图都有预期玩法），随机化的是门的**落点**、锁箱位置、门卡缓存位置、敌人/容器/出生/撤离候选；锁的类型组合不随种子变化。
4. D1 设计上只提供撬锁门/撬锁箱，没有门卡；首次进入 0 资金的新档若没有撬锁片，可选择绕开锁或先完成一局后在商店购买撬锁片/更强武器，不会软锁（验证器保证 R0 有出生箱与 4 个撤离候选）。
5. 五张新图没有新增手工剧情/特殊 Boss；`old_town` 的旧 MAIN_MAP 仍保留给旧测试与默认 `MAIN_MAP` 兼容（`new RaidSimulation({seed,save})` 行为不变）。
6. 子智能体多次 503/被停：content 完成核心数据；sim 最终由 `sim-v3` 复跑并补 26 个 v1.1 模拟测试；地图生成器在多次中断后由 Lead 落盘、补测试并接入 UI。详见 `docs/ai-log.md`。
7. 浏览器验证仍以本机 Chrome for Testing / Chrome `file://` 为主；v1.1 未重新跑 WebKit/Firefox 跨浏览器（v1.0 的 Firefox 仍有 profile 权限环境限制），不宣称跨浏览器通过。
8. 帧性能未对 v1.1 重新采样；新增地图动态对象数量（敌人 ≤14、容器 ≤20）与 v1.0 同量级，无新增物理/渲染系统。严格 16.7ms 仍不作保证。
9. `.github/workflows/ci.yml` 因 GitHub OAuth token 缺 `workflow` scope 未纳入提交；受控副本 `docs/ops/ci-workflow.yml` 保留。Actions 未实际运行。

## 7. 关键文件

- 地图/随机：`src/data/raidMaps.ts`（1,300+ 行）、`src/data/map.ts`（新增 DoorDef/LockSpec/可选 label）、`tests/world-raid-maps.test.ts`
- 模拟：`src/sim/RaidSimulation.ts`、`src/sim/types.ts`、`src/sim/constants.ts`、`tests/sim/{locks,v11-content}.test.ts`
- 内容：`src/data/{items,weapons,lootTables,enemies}.ts`、`src/core/{types,save,economy,attachments}.ts`、`tests/{core/attachments,core/save,core/economy,core/loot,data/content,item-acquisition}.test.ts`
- UI/App：`src/ui/{BaseScreen,Hud,InventoryModal,GunsmithModal,CollectionModal,ResultScreen,Overlays,styles.css}`、`src/app/{App,debug,types}.ts`、`e2e/v11-expansion.spec.ts`
- 设计：`docs/design/v1.1/*.md`
