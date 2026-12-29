# v1.1 地图与遭遇战设计（Maps & Encounters）

> 仅设计，不改代码。基线 `feat/v1.1-content-expansion`（v1.0.0），行号对应当前工作树。配套 `content-economy.md`（物品/掉落表）与 `ux-flow.md`（地图选择/HUD）；本文是地图、敌人、门锁数据契约的最终口径。

## 0. 五个定稿

1. **5 图 = 4 新图 + 1 旧图改造**：`camp_mist` → `sky_hub` 难度 1→5；全开放、无进度锁，难度/推荐只提示；默认选 `camp_mist`。
2. **最省人力**：每图 1 张手写 ASCII 背板 + 预验证候选锚点池，不做全图程序生成；新 `src/data/raidMaps.ts` 的 `buildRaidMap(mapId, seed)` 仍产出既有 `MainMapData` 形状，不重写引擎。
3. **随机域独立**：地图 `seed:map:<mapId>`；撤离沿用 `seed:extracts`；掉落 `seed:loot:<containerId>`；战斗 `seed:combat`。同 `(mapId, seed)` 全同；不传 `mapId` 的旧路径仍走 `MAIN_MAP`（旧测试不变）。
4. **敌人**：新增 `scavenger`（拾荒者）、`sentinel`（哨兵）；旧 3 类下调感知 / DPS / 护甲；精英数 0/0/1/1/2；开局 60s 宽容期。
5. **门锁**：门放在可通行地板格上（不加 tile 字符）；锁着挡人/子弹/视线/AI 寻路，开则 `nav.blocked[cell]=false`。门卡不消耗；撬锁按住 E 2.4s，成功才扣 1 片；门卡只由“无门可达区”的 `keycache_*` 保底产出，绝不锁在门后。

## 1. 可复用现状与必须动到的点（file:line）

| 能力 | 现状（复用/不改） | v1.1 必须做的最小改动 |
|---|---|---|
| 地图形状 | `MainMapData{width,height,tileSize,rows,playerSpawn,zones,containers,enemySpawns,extracts}` `src/data/map.ts:73-83`；`ContainerDef:33-42`、`EnemySpawn:44-52`、`ExtractDef:54-62`、`ZoneInfo:64-71` | 只增可选字段 `mapId/name/difficulty/lootTier/doors`；`ContainerDef` 增 `lock?`，`lootTableId` 放宽为 `LootTableId`；其余全部沿用 |
| 地形/碰撞 | `TILE_META` 6 字符 `map.ts:93-136`；`isBlockedAt:188-196`、`isPointWalkable:199-227`、BFS `computeReachableCellSet:233-284` | 地形字符不改；门不进 rows，按 `doors` 动态判格（§5.3）；旧 helper 保持纯静态 |
| 主图/校验 | `MAIN_MAP` 72×48 `map.ts:478-608`；`validateMainMap:654-908`；`createMainMap:611-624` | `MAIN_MAP` 本体与旧校验不动；`old_town` 以它为骨架；新图另用新 `validateRaidMap`；`createMainMap` 同步拷贝 doors/lock |
| 撤离选点 | `pickActiveExtractIds(map,rng):312-357`（2–3 个、必含远点）；sim 在 `RaidSimulation.ts:263-273, 1254-1261` | 直接复用；新图全部候选撤离点都在“关门可达集”内（更强约束） |
| 模拟入口 | 构造 `RaidSimulation.ts:247-425`（map 250、nav 254-258、容器 276-289、敌人 292-339、撤离 263-273）；`getSnapshot:2311`、`drainEvents:2367` | `RaidSimulationOptions` 加 `mapId?`；构造 `map ?? (mapId ? buildRaidMap(mapId,seed) : MAIN_MAP)`；`doors` 在 nav 之前建；新字段进 snapshot/events（additive） |
| 交互/读条 | `update:584-618` 边沿触发；`updateChannels:747-813`；`handleInteractPressed:1282-1310`；`getNearestContainer:1313-1324`；`startExtract:1218-1252`；`damagePlayer:1512-1543` | 加 `lockChannel` 与 `channel.kind='unlock'`；E 优先级见 §5.4；受击/松手/离范围中断；`completeContainerChannel:833-870` **不用改**（848 已按 `lootTableId` 调 `rollLoot`） |
| 寻路/LOS | `GridNav.blocked:boolean[]` `core/navigation.ts:9-14`；`createNavGrid:16-36`、`findPath:147-221`、`hasLineOfSight:262-278`；sim `hasPixelLineOfSight:1357-1369`、`isBlockedCell:1820-1825` | nav 构造时把关门格置 blocked；开门只改 `nav.blocked[idx]=false`；所有“世界可走/像素视线”改走门感知 helper（§5.3 的调用点清单） |
| 敌人/AI | `ENEMY_DEFS` `enemies.ts:27-88`；视野/听觉 `updateEnemy:1580-1685`（尤其 1588-1597）、`alertEnemiesByNoise:1549-1570`、`enemyShoot:1839-1876` | 只改数据 + 2 个新 kind；AI 结构不动；门经 nav/LOS 自然“隔门看不见”，不实现敌人开门；加宽容期 2 个乘数 |
| 渲染 | `RaidScene` 全按 `sim.map`：`create:161-197`、`buildMap:359-379`、`buildExtracts:381-408`、`buildFog:484-500`、`ensureEnemyView:459-469`、`syncContainers:411-424`；`paintMapToCanvas` 与 `computeFogMask` 均用 `map.width/height` | 尺寸自适应，无需改地图/迷雾烘焙；只加 `doorViews`/`syncDoors()`、门与锁标贴图、新敌人/尸体贴图、清理列表（`:761-817`） |
| 前端/调试 | `App.enterRaid:238-279`（:251 构造、:276 起场景）、`startRaid:653`、`__SJZ_DEBUG__:1032`；HUD 读 `nearbyContainer/channel` `ui/Hud.ts:343-365` | App 显式传 `mapId`、`startRaid(seed?,mapId?)`；HUD 改读 `nearbyInteractable` + `unlock`；`App.handleSimEvents:535-615` 接 `unlock_start/done`。细节按 `ux-flow.md` |

## 2. 五张地图（主题 / 尺寸 / 路线 / 敌人 / 战利品）

| id · 中文名 | 格×32px（世界） | 难度 · 推荐准备 | 主题 · 布局（手写 ASCII 骨架，非换皮） | 敌人（区间；精英） | 容器（基准）· 掉落表 |
|---|---|---|---|---|---|
| `camp_mist` 雾林营地 | 40×30（1280×960） | D1 新手 · 手枪+2 绷带 | 松林聚落：3 木屋（西北/东/南）+ 篝火营地，外圈林道环；西林缘出生，短支路、近视野、可绕后；最小图 | 6–8：拾荒者 4–5、游荡者 2–3；**0** 精英 | 9：`crate` 6、`cabinet` 3（1 撬锁柜）；无门卡门 |
| `relay_road` 断桥补给站 | 48×34（1536×1088） | D2 · 手枪/SMG + 轻甲 | 横向双车道+断桥；北加油站/便利店、南修车坪/仓库，上下两路绕行；桥面直通为高风险近路 | 8–10：拾荒者 2–3、游荡者 4–5、守卫 2；0 精英 | 12：`crate_t2` 6、`cabinet_t2` 4 + `keycache_amber` 1、`safe_t2` 1（门后） |
| `old_town` 旧城封锁区 | 72×48（2304×1536） | D3 · SMG/步枪 + 轻甲 | **复用现 MAIN_MAP 背板**（西野→中城→东核心三带）；新加 3 出生候选、敌锚点池、锁计划；不重画 | 10–12：游荡者 4–5、守卫 5–6、精英 1 | 18：`crate_t3` 6、`cabinet_t3` 7（含 `keycache_amber`）、`safe_t3` 5 |
| `pump_station` 地下泵站 | 56×40（1792×1280） | D4 · 步枪 + 轻/中甲 + 3 撬锁片 | 田字管廊+中央蓄水池+3 泵房；窄 1–2 格走廊、多处回头路/双入口；转角多、长枪线少，哨兵守泵房出口 | 11–13：游荡者 2、守卫 6、哨兵 2、精英 1；+0–2（守卫/哨兵） | 15：`crate_t4` 5、`cabinet_t4` 6（2 撬锁柜+1 keycache）、`safe_t4` 4 |
| `sky_hub` 天穹枢纽 | 64×44（2048×1408） | D5 · 步枪 + 重甲 + 急救包 + 门卡 | 中央中庭+四翼（指挥/仓储/通讯/能源）+外环长廊；开阔广场被哨兵长枪线覆盖，翼楼近战；弹/甲压力最大 | 13–14：游荡者 2、守卫 6、哨兵 3、精英 2；+0–1 守卫 | 18：`crate_t5` 5、`cabinet_t5` 8（2 撬锁柜+2 keycache+1 钴蓝门后）、`safe_t5` 5 |

**敌人分布**：D1 拾荒者 2 处林间营点 + 木屋间游荡；D2 拾荒者看桥头、游荡者守停车坪/维修沟、守卫驻值班室与油库；D3 沿用旧图“西弱中东强”，但精英 2→1，锚点缩为 12 选 10–12；D4 守卫按泵房分组、哨兵 2 在出口长走廊、精英 1 在核心泵房；D5 精英 2 分别守中庭/核心塔，哨兵 3 呈三角覆盖中庭-仓储-通讯，游荡者只在两翼近处。**锚点都在无门可达区**，门后房间初始无敌人。

**安全路线 vs 风险路线（可测试定义）**：`R0` = 关闭所有门时从出生点 BFS 可达的格；`Rall` = 全部门打开后的可达集。每图：① 4–5 个撤离候选**全部∈R0**（`pickActiveExtractIds` 随机开 2–3 个，任何 seed 都有保底撤离线）；② 所有普通容器、`keycache_*`、敌人出生与巡逻点∈R0；③ D2–D5 至少 1 个上锁容器/cell ∈ `Rall \ R0`（必须开门才拿得到的风险奖励），D1 风险是营地中央的撬锁柜；④ D2–D5 至少 1 个 `safe_*` 在门后或锁内。这样“无门可达撤离”永远成立，“高风险房”只能主动开门进入。

**锁与钥匙布局（各图不同）**

| 图 | 门（位置随锁计划 / seed） | 上锁容器（先解锁后才能搜） | 门卡来源（R0 内） | 理论门槛 |
|---|---|---|---|---|
| D1 | 0 | 1 撬锁柜（`cabinet`） | — | 撬锁片 ×1 |
| D2 | 1 琥珀门 → 门后 `safe_t2` | 1 撬锁柜（`cabinet_t2`） | `keycache_amber` | 琥珀卡 + 撬锁片 ×1 |
| D3 | 1 琥珀门 → 门后 `safe_t3` | 1 撬锁柜 + 1 琥珀锁 `safe_t3` | `keycache_amber` | 琥珀卡 + 撬锁片 ×1 |
| D4 | 1 琥珀门（→`safe_t4`+`cabinet_t4`）+ 1 撬锁门（→`safe_t4`） | 2 撬锁柜 + 1 琥珀锁 `safe_t4` | `keycache_amber` | 琥珀卡 + 撬锁片 ×3 |
| D5 | 2 琥珀门（各→`safe_t5`）+ 1 钴蓝门（→`safe_t5`+`cabinet_t5`） | 2 撬锁柜 + 1 钴蓝锁 `safe_t5` | `keycache_amber` + `keycache_cobalt` | 琥珀卡 + 钴蓝卡 + 撬锁片 ×2 |

> 门/上锁容器/对应奖励/`keycache` 位置成套写在 **lockPlan**（D1 为 1 套；D2–D5 各 2–3 套，同套内容器总数不变）；`seed` 先选 plan，再选槽位候选格 → 门位与钥匙位置随机。D2–D5 固定 seed 0–19 抽样必须出现 ≥2 套不同门格。

## 3. 生成与随机性（诚实、可复现的最小方案）

**3.1 蓝图（新 `src/data/raidMaps.ts`，全部纯数据、无 Phaser）**

- `RAID_MAP_SPECS: Record<MapId, RaidMapBlueprint>`：`id,name,difficulty,lootTier,risk,enemyKinds,lootHint,recommendText,width,height,rows,zones,spawnCandidates[3–5],extractCandidates[4–5],coreEnemies[],extraEnemies[],extraMin,extraMax,containerSlots[],lockPlans[1–3]`。
- `EnemyAnchor{kind|kinds, cell, patrolCells[2–3]}`；`ContainerSlot{id,kind,lootTableId,cells[2–4],locked?}`；`LockPlan{id,doors[],containerSlots[],keySlots[]}`。
- 另导出 UI 单一事实源 `MAP_CATALOG: readonly {id,name,difficulty,enemyKinds,risk,lootHint,recommendText,width,height}[]`（顺序 D1→D5；`ux-flow.md` 直接消费，禁止手抄第二份）。
- 4 张新背板：新写 `rows`（40×30、48×34、56×40、64×44）与候选格/锚点；`old_town` 复用 `MAIN_MAP` 的 rows + 容器锚点坐标，仅新增出生候选、敌人锚点池与 lockPlan。工作量主要在 4 张 ASCII + 锚点表（约 1.2–1.6k 行数据），不新增寻路/渲染算法。

**3.2 `buildRaidMap(mapId, seed)` 顺序（固定顺序 ⇒ 确定）**

1. `rng = createRng(`${String(seed)}:map:${mapId}`)`（`core/rng.ts:43`）；取 spec。
2. `plan = rng.pick(spec.lockPlans)` → 该局 `doors`、门后/上锁容器槽、`keySlots`。
3. `spawn = rng.pick(spec.spawnCandidates)`。
4. 敌人：`coreEnemies` 全取；`extraEnemies` 洗牌后取 `rng.int(extraMin, extraMax)` 个；每个锚点选 kind（若多选一），`patrolPoints=[起点, ...patrolCells]`（可按 seed 轮转顺序）。⇒ 数量、种类、位置均随 seed 浮动。
5. 容器：每槽 `rng.pick(slot.cells)`；`id` 用槽 ID（跨 seed 稳定）；`keySlots` 的候选格只允许在 R0 内。槽候选互斥/预检。
6. 组装 `MainMapData`（rows/playerSpawn/zones/containers/enemySpawns/extracts/doors + `mapId/name/difficulty/lootTier`）→ `validateRaidMap`。
7. 校验失败：`createRng(`${seed}:map:${mapId}:r${n}`)` 重试 n=1..7；仍失败用 `lockPlans[0]` + 预验证 fallback（CI 应永远走不到重试；重试只是防数据编辑失误）。绝不循环/随机重掷无上限。

**3.3 运行期分段与复现**

- `RaidSimulation` 构造：`map = options.map ?? (options.mapId ? buildRaidMap(options.mapId, seed) : MAIN_MAP)`；随后 `pickActiveExtractIds(this.map, ()=>this.extractRng.next())`（`:252,:264`）。`buildRaidMap` 不消耗 `:combat/:loot/:extracts` → 同 seed 的现有流不受影响。
- 每局新 `seed`（App `makeSeed()`）→ 新图；`?test=1` 的 `startRaid(seed,mapId?)` 固定 `(mapId,seed)` 两次 `buildRaidMap` 输出 deepEqual。`result-again` 同 mapId、新 seed。
- 不同 `mapId` 同 seed：地图、容器 ID、门、敌人全不同；同一 map 同 seed：出生点/敌人/容器/撤离/门位全同（loot 也同）。
- 随机性不来自“每帧 random”：全部走种子流，不调用 `Math.random`/时间（构造测试可重复）。

**3.4 无解局防护（`validateRaidMap` + `assertRaidMapValid`，CI 断言）**

- 基础：rows 形状/字符；墙比 0.08–0.42；≥3 zones 且 id 唯一；`tileSize===32`。
- 出生：每个候选可站（`PLAYER.radius=11`）、与所有撤离候选距离 >180、与所有容器候选 >48、距任意敌锚点 ≥450（D1 ≥600）。
- 敌人：数量∈spec 区间；精英数严格 = 0/0/1/1/2；spawn/巡逻点可站（`ENEMY_DEFS[kind].radius`）；从 spawn 可达巡逻点（**关门图**）；不踩门格/容器/出生点；至少 1 个撤离候选距 spawn ≥ `farExtractThreshold`（`map.ts:291`）。
- 容器：数量∈spec 区间；位置可站（r=10）、不重叠、不与门/敌/出生/撤离同格；`lootTableId` 必须是 `LOOT_TABLES` 已有 ID 且匹配该图 tier；`channelMs===INTERACTION.containerHold[kind]`（`balance.ts:55-63`）；`locked` 容器必须有合法 `LockSpec`。
- 门：`DoorDef.id` 唯一；`cx/cy` 是静态可通行地板、1×1、不与其他实体同格；每扇门至少一侧可从 `R0` 抵达；开全部门后 `Rall` 包含全部容器/撤离；每图 ≥1 个上锁容器/门后奖励 ∈ `Rall\R0`（D2–D5）。
- 钥匙：每个 `keySlots` 容器及 `keycache_*` 必须在 R0；每个 `keycard_*` 门/锁的 itemId 必须存在于 `ITEM_DEFS`；每个门/锁至少有一个该卡的 `keycache` 槽；keycache 槽不可同时是 `locked` 容器；钥匙不能生成在 R0 之外。
- 撤离：4–5 个候选、id 唯一、可站（r=12）、彼此不同格、中心距候选出生 >180、**全部∈R0**。
- 安全/风险：`R0` 非空；`extracts ⊆ R0`；`enemySpawns+patrolPoints ⊆ R0`；`Rall` 全容器可达；`Rall\R0` 至少 1 个 D2–D5 奖励。D1 的撬锁柜可 ∈R0（由敌人看守，非墙后）。

## 4. 敌人：新增 2 类 + 旧 3 类降难度

**4.1 新敌人（加入 `EnemyKind` 与 `ENEMY_DEFS`；全部走现成远程 AI/子弹/尸体流程）**

| kind · 中文 | HP | 护甲（减伤/耐久） | 移速 | 视距/视锥 | 听距 | attackRange/preferred | fireIntervalMs | damage | spread | bulletSpeed | corpseTableId | score |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `scavenger` 拾荒者 | 32 | 0 / 0 | 70 | 190 / 65° | 260 | 180 / 120 | 1050 | 4 | 18° | 540 | `corpse_scavenger` | 5 |
| `sentinel` 哨兵 | 80 | 0.15 / 45 | 46 | 390 / 60° | 360 | 380 / 300 | 1250 | 11 | 4° | 820 | `corpse_sentinel` | 30 |

拾荒者=低威胁杂兵（D1 主力）；哨兵=慢、脆、射速慢但单发准且远，靠窄视锥+长枪线封开阔地，可绕侧。二者 `radius` 10/11；`ENEMY_DEFS` 加键、`EnemyKind` 扩 5 值、`isEnemyKind` 自动生效。**美术**：`gfx/art/enemies.ts:21-120` 新增 2 个 `ENEMY_THEMES`、各 8 张朝向/行走贴图；`gfx/art/containers.ts:461` 的 `drawCorpse` 覆盖新 kind（2 张 `corpse_*`）；`render/containerTexture.ts:23` 的 `CORPSE_KEYS` 加 2 个；不加新 alias（保持 5 个）。门加 2 张 `door_closed`/`door_open`：合计 +20 张贴图（95→115），`tests/gfx/*` 硬编码同步（§8.3）。

**4.2 旧 3 类新数值（左→右：旧→新；`ENEMY_DEFS` `enemies.ts:27-88`）**

| kind | HP | 护甲减伤/耐久 | 移速 | 视距/视锥 | 听距 | attack/preferred | 开火间隔 | 伤害 | 散布 | bulletSpeed | score |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `raider` | 60→52 | 0/0（不变） | 92→88 | 300/80→235/70 | 480→320 | 360/180→220/140 | 720→820 | 9→6 | 14→16 | 680→620 | 10 |
| `guard` | 110→95 | .20/80→.15/70 | 78→74 | 340/85→270/75 | 520→340 | 400/220→255/170 | 560→680 | 13→9 | 8→11 | 720→660 | 25 |
| `elite` | 260→215 | .35/140→.25/115 | 68→62 | 380/90→300/80 | 560→400 | 430/240→285/200 | 400→560 | 16→12 | 5→7 | 780→720 | 50 |

要点：① 同步把 `attackRange` 收到 `≤ visionRange`（旧值 attack>vision，使 `updateEnemy:1639` 的接近分支永不触发，等于白给玩家距离缓冲）；② 全面削感知与 DPS（raider 峰值 12.5→7.3、guard 23.2→13.2、elite 40→21.4 DPS），并降甲/血，但**不降掉落率、不降玩家弹药成本**；③ `spread` 略增/`bulletSpeed` 略降，给玩家反应窗；④ 分数/尸表不变，旧掉落权重不动（`lootTables.ts:24-118`）。

**4.3 难度曲线与新手保护**

- 数量/构成梯度（§2）：6–8 → 8–10 → 10–12 → 11–13 → 13–14；精英 0/0/1/1/2；D1 只有拾荒者+少量游荡者，无守卫。D4–D5 的“难”来自哨兵枪线、窄廊与 3 门资源门槛，不是精英海。
- **开局 60s 宽容期**：`balance.ts:65-74` 加 `AI.graceMs=60_000`、`graceVisionScale=0.8`、`graceHearingScale=0.55`；`updateEnemy:1588-1597` 与 `alertEnemiesByNoise:1553` 在 `elapsedMs < graceMs` 时用 `def.visionRange*scale` / `def.hearingRange*scale`，**不改伤害**。若产品坚持“前 5 分钟”只改 `graceMs=300_000`（不推荐：中部会变空图）。
- 出生安全：D1 对任意敌锚点 ≥600px，其余 ≥450px（旧 450 保留）；所有图出生/撤离/钥匙候选在 R0；首局默认 `camp_mist`，卡片显示难度/推荐；首局教程与“按 E 搜刮”沿用。
- 反馈：受伤红闪/音效、缺卡/缺工具 toast、`unlock` 读条、撤离 8s 倒数、`hud-zone` 显示 `地图名 · 区域名`、撤离点始终显示 2–3 个 active（`ux-flow.md`）；D3+ 无主武器时给“建议携带主武器”提示但**不阻止进入**（返回基地可补）。
- 防割草护栏：保留甲耐久消耗、精英甲、玩家弹药有限、`med` 消耗品不增；D4 窄廊强制遇敌、D5 中庭哨兵覆盖。若后续实测仍偏难，优先调 `extraEnemies` 数量/宽度，而非把伤害降到 0。

## 5. 门 / 锁 / 钥匙卡 / 撬锁

**5.1 数据契约（`src/data/map.ts` 导出；`src/sim/types.ts` 镜像实体/快照）**

```ts
export type KeycardId = 'keycard_amber' | 'keycard_cobalt';
export type LockSpec =
  | { kind: 'keycard'; itemId: KeycardId }                                  // 不消耗；查背包+安全箱
  | { kind: 'lockpick'; itemId: 'lockpick'; channelMs: 2400; noiseRadius: 220 };
export interface DoorDef { id: string; cx: number; cy: number; label: string; lock: LockSpec }
export interface DoorEntity extends DoorDef { opened: boolean }             // sim 每题构造
// MainMapData 增 { mapId?, name?, difficulty?, lootTier?, doors?: DoorDef[] }
// ContainerDef 增 { lock?: LockSpec }；ContainerEntity 增 { lock: LockSpec | null; unlocked: boolean }
// ContainerDef.lootTableId: ContainerKind -> LootTableId；ContainerEntity.lootTableId 已是 string
// SimEvent 增 'unlock_start' | 'unlock_done'；ChannelSnapshot.kind 增 'unlock'
// NearbyInteractableSnapshot { kind:'container'|'door'|'extract'; id; label; prompt; available }
// SimSnapshot 增 { mapId; mapName; difficulty; nearbyInteractable: ... | null }
```

- 门 = 1 格（32px），`cx/cy` 必须落在静态可通行格（`,`/`=`/`~`）；**不进 rows、不加 `TileChar`、不改 `TILE_META`/`paintMapToCanvas`**。`opened=false` 时视为实心；`opened=true` 永久开放（不回锁、不可破坏、存档不记）。
- 无 `lock` 的容器 `unlocked=true`（旧行为 100% 不变）；有 `lock` 的初始 `unlocked=false, opened=false, completed=false`。`ContainerDef.id` 唯一；`channelMs` 仍用 `INTERACTION.containerHold[kind]`（锁不改搜刮时长）。`keycache_*` 是 kind=`cabinet` 的容器，仅 `lootTableId` 不同，保底卡在 `lootTables.ts` 的 `guaranteed` 中（content 负责权重/filler）。
- 物品：`keycard_amber`、`keycard_cobalt`、`lockpick`（content 落 `ITEM_DEFS`，建议 1×1、`category:'tool'`）。`keycard` 读“`backpack.items`+`secure.items` 是否有 itemId”；**不查 stash/loadout**；不消耗、不复制；`lockpick` 成功时从背包优先扣 1（栈为 1 则移除该 stack），无则安全箱；两者均不写回存档资产直到现有 `settle` 逻辑（门卡成功撤离→进仓库，阵亡/超时→随背包丢失；安全箱内保留）。

**5.2 解锁规则（无随机失败；确定性）**

- **门卡门/门卡锁箱**：玩家在 46px 内按 E 当帧检查卡：缺卡 → `toast` `需要「琥珀门卡」`/`需要「钴蓝门卡」`（不读条、不开门、不扣物）；有卡 → 立即解锁（0ms，无噪音），`unlock_done`，`text` 为完整句 `已刷开 ${label}` / `已撬开 ${label}`；卡保留。已开门不响应 E；已解锁容器下一拍回到搜刮流程（按住 E 自动进入原 `container` 读条，label `搜刮 …`）。
- **撬锁门/锁箱**：无 `lockpick` → `toast` `需要 撬锁片 ×1`（不读条）；有 → 按住 E 在 46px 内启动 `lockChannel`（`channel.kind='unlock'`，label `撬锁 值班室铁门`/`撬开 军械箱`，`duration=2400`）；**松开 E / 离开 46px / 受击** → 中断（`toast` `离开范围，撬锁中断`/`受击，撬锁中断`，不扣片）；完成 → 扣 1 片（背包优先，其次安全箱）→ `opened=true`/`unlocked=true` → `unlock_done`（`已撬开 …`）→ 若仍在按住 E，下一拍原自动搜索逻辑启动 `container` 读条。受击/收枪不重置锁。读条完成时会惊动 220px 内所有存活敌人（不改 `heardNoise` 语义；无视 LOS，走 `alertEnemiesByNoise` 抽出的 `alertEnemiesNear(x,y,radius)`），且有敌人被惊动时 `toast('撬锁声惊动了附近敌人')`；已在 combat 的不重复。
- 医疗/搜刮/撤离/撬锁互斥：`lockChannel` 存在时不启动容器/医疗；`startExtract:1233-1234` 也清 `lockChannel`（或先取消，见下）。`finishRaid:2406` 清 `lockChannel`。`damagePlayer:1532-1537` 加 `cancelLockChannel('受击，撬锁中断'); interactLocked=true`（防按住 E 立即重启）。
- 噪音：`noiseRadius:220` 为欧氏距离（不是枪声 `hearingRange`）；在完成解锁的同一 step 发出 `heardNoise`，使 `patrol/search/return`→`alert`（`fsm.ts:50-88`）。

**5.3 碰撞 / 视线 / 寻路改造（最小、集中）**

- 构造顺序：`this.doors = (map.doors ?? []).map(d => ({...d, opened:false}))` 必须在 `this.nav = createNavGrid(...)` 之前（现 254-258 的 blocked 回调加 `this.isDoorClosedCell(x,y)`）。init 时 `nav.blocked[id]` 已含门格；unlock 时唯一写点：`openDoor(door){ door.opened=true; this.nav.blocked[door.cy*map.width+door.cx]=false; ... }`（`nav` 只读引用但 `blocked` 数组可变；`findPath:147`/`hasLineOfSight:262` 每次读当前 blocked，自动生效；不建议重建 nav）。
- 新增两个 helper：`isDoorClosedAt(px,py)`（按 32px 取格、查 `door.opened===false`，可用半径把门当 AABB｜圆判定）与 `isWorldWalkable(px,py,r)=isPointWalkable(map,...)&&!doorClosed`。**替换全部静态调用点**（同文件行号）：`RaidSimulation.ts:718,722`（玩家）、`912`（玩家枪口）、`1062`（手雷落点前探）、`1409`（子弹撞墙）、`1767,1771`（敌人移动）、`1783`（敌人直线可达）、`1850`（敌枪口）；`hasPixelLineOfSight:1366,1368` 的 `isBlockedAt` 改成 `isBlockedAt(...) || isDoorClosedAt(...)`（雾/爆炸 LOS 同源）；`isBlockedCell:1820-1825` 先查门（供 1795 目标格补选与 1832 最近可走格）；`enemyShoot`/`hasLineOfSight` 仍读 nav（门已 blocked）。
- 门的阻挡：**关闭时挡移动、玩家/敌子弹、玩家与敌人的视线、敌人寻路、手雷落点与爆炸 LOS**；**不阻挡**玩家已有 `extract` 读条（无关）。子弹打到门就失效（不做门耐久/可破坏）。敌人**不会开门**：关门格对其是墙；门后无敌人 → 不会卡 AI；开门后 `nav` 放行、敌人 450ms 内自动 repath（可把 1790 的 `repathMs` 设 0 立即重算，一行）。
- 渲染：`RaidScene` 在 `create()` 末尾加 `syncDoors(sim)`（或复用 `syncContainers` 调用点每帧轻量 diff）；`DoorView{sprite, opened}` 用 `door_closed`/`door_open`，`depth` 介于容器与角色；锁信息用 32px 小像素锁/短名 overlay（amber/cobalt 色点，不遮准星），解锁即隐藏；`handleShutdown:761-817` 清 `doorViews`；**门不能烘进 `buildMap` 的 CanvasTexture**。`syncDoors` 每帧只遍历 `sim.doors` 做状态 diff（≤4 扇），开销可忽略。

**5.4 E 交互优先级与 channel（不改现有撤离/医疗语义）**

1. `this.status!=='running'` → 无（不变）。若已在 `extract` 读条中，E 不切换；`extract` 仍由离开半径中断（`:787-812`，不变）。
2. 玩家在生效撤离点半径内 → `startExtract()`（保持 `handleInteractPressed:1285-1289` 第一优先；撤离点半径 72 与门 46 重叠时先撤）。
3. 取 46px 内最近候选：门（未开）或容器；同距门优先；`extract` 只在玩家确在区内才第一优先（不进这个比较）。无候选 → 无操作。
4. 候选已开容器 → 原即时重开（`:1295-1306`，沿用）；已开门 → 忽略（地板）。
5. 候选未解锁门/锁箱 → 走 §5.2：keycard 即开；lockpick 启动 `lockChannel`；缺物只 toast（`interactLocked` 不需要，因为没进入 channel；但按住 E 每帧只在上升沿触发，不会刷屏）。
6. 候选普通/已解锁容器 → 原 `startContainerChannel`（1.0–2.6s，HUD `container`）。`updateChannels:768-777` 的自动开始条件加 `lockChannel===null && (near.lock==null || near.unlocked)`；`near.opened` 原逻辑不变。**Hold E 不能在解锁读条同时触发搜刮**（必须两段）。
7. `handleInteractPressed` 与自动开始两处共用 `findInteractTarget()`；`getNearestContainer` 保留给旧 HUD/测试（只返回容器，不改语义）；新 `getNearbyInteractable()` 供 snapshot。`snap.nearbyInteractable` = 将生效的动作摘要（prompt 例：`按住 E 搜刮 木箱` / `按 E 刷开 值班室铁门（琥珀门卡）` / `需要「琥珀门卡」` / `按住 E 撬锁 工具柜（撬锁片×1）`；`available:false` 供 HUD 标红但仍允许 E 触发 toast）；旧 `nearbyContainer` 保留（HUD 优先新字段，见 `ux-flow.md`）。
8. 事件：新 `unlock_start{id,text,value=channelMs}`（lockpick 启动时；keycard 即开不发）；新 `unlock_done{id,text:'已刷开/已撬开 '+label,x,y}`；其余缺卡/缺片/中断/惊动用现有 `toast`。`App.handleSimEvents` 增两 case：`unlock_start→sound 'ui'`（不 toast）；`unlock_done→sound 'loot_open' + toast(ev.text,'good')`。`getChannelSnapshot:2372-2404` 增 `lockChannel` 分支（label 前缀 `撬锁 `，progress 复用）；`finishRaid`/`startExtract` 清 `lockChannel` 避免结算后残留。

## 6. 实施拆分（按依赖顺序；总计约 6–7.5 人日）

| 步 | 文件（新/改） | 内容 | 估时 |
|---|---|---|---|
| S1 契约与数据 | `src/data/enemies.ts`、`lootTables.ts`（content 落表）、`balance.ts`、`map.ts`、`sim/types.ts`、`data/items.ts`（content 落 3 物品） | 2 新敌 + 旧 3 类数值；Lock/Door 类型与可选字段；`AI.grace*`；新表 ID/物品（§5.1、§7） | 0.5d |
| S2 蓝图与生成 | **新** `src/data/raidMaps.ts`、**新** `tests/world-raid-maps.test.ts` | 4 张 ASCII + old_town 模板、锚点/槽/lockPlan、`buildRaidMap`、`validateRaidMap`、`MAP_CATALOG`；200 seeds×5 图校验 | 2–3d |
| S3 仿真门锁 | `src/sim/RaidSimulation.ts`（+ `types.ts`） | `doors`/动态碰撞 helper 全调用点、`lockChannel`、E 优先级、解锁/消耗/噪音、snapshot/events、grace 乘数；新 `tests/sim/locks.test.ts` | 1.5–2d |
| S4 渲染/UI 接线 | `src/gfx/*`、`src/render/containerTexture.ts`、`src/scenes/RaidScene.ts`、`src/app/App.ts`、`src/ui/Hud.ts` | 2 新敌+2 尸+2 门贴图、`syncDoors`、`mapId` 透传、`nearbyInteractable/unlock` HUD、debug `getDoors()`（`ux-flow.md`）；gfx 计数测试同步 | 1–1.5d |
| S5 调参与验收 | 数值常量、seed 统计脚本、E2E | 用 §8 阈值跑 100 seeds 统计；D1–D5 真人/自动 smoke；复核旧 AI 测试 | 0.5–1d |

**不改**：`src/core/navigation.ts` 的 API/算法（只改 `nav.blocked` 数据）、`src/render/worldTexture.ts`/`fog.ts`（已 map 驱动）、`RaidSimulation` 战斗/伤害/结算主流程、`MAIN_MAP` rows 与 `validateMainMap`、旧掉落表权重。**不做**：全图程序生成、可破坏门、敌人开门、门/锁持久化到存档、3D/联网。

## 7. 物品/掉落表 ID（与 content-economy 对齐的最终清单）

- 物品：`keycard_amber` 琥珀门卡、`keycard_cobalt` 钴蓝门卡、`lockpick` 撬锁片；均有真实来源（`item-acquisition.test` 覆盖）：门卡由 `keycache_*` 保底，`lockpick` 进商店或 tier 箱/柜。
- 旧 6 表 **内容/权重全不动**：`crate`、`cabinet`、`safe`、`corpse_raider`、`corpse_guard`、`corpse_elite`。
- 新 tier 表（content 按 minD 扩旧表 + 新物品/收藏品）：D2–D5 用 `crate_t2..t5`、`cabinet_t2..t5`、`safe_t2..t5`（12 表）；**D1 用旧 `crate`/`cabinet`**（无 `safe`）；D3 `old_town` 用 `*_t3`；无 `mapId` 的旧 MAIN_MAP 仍走旧表。
- keycache（`guaranteed` 保底 + 1–2 次低价值 filler，须能过 `loot.test` 的跨 seed 变化）：`keycache_amber`→`keycard_amber`×1；`keycache_cobalt`→`keycard_cobalt`×1。
- 新 corpse 表：`corpse_scavenger`（低于 raider）、`corpse_sentinel`（介于 guard/elite）。`LOOT_TABLES` 的 `LootTableId` 自动扩展；旧表测试遍历全部表，新增表须 entries 权重为正、itemId 已定义、跨 seed 有差异。

## 8. 验收与测试

**8.1 新增单测（纯 Node，无 Phaser；新增文件）**

- `tests/world-raid-maps.test.ts`：每图 40–100 个固定 seed → `buildRaidMap` 同参两次 deepEqual；`validateRaidMap===[]`；出生∈候选、敌人数∈区间、精英数严格、容器数/表 ID 匹配 tier、`pickActiveExtractIds` 得 2–3 个不重复且全部可站立；`R0` 含全部撤离/keycache/敌人，`Rall` 含全部容器，D2–D5 有 `Rall\R0` 奖励；同 seed 不同 map ≠；改 seed 至少 2 类字段变化；锁计划的钥匙 `keycache` 不在锁箱/门后；`attackRange≤visionRange`、旧敌新值逐项 ≤ 旧值（`ENEMY_DEFS` 边界）。
- `tests/sim/locks.test.ts`（小夹具，不开 AI 或 `sim.aiEnabled=false`）：关门的玩家移动/子弹/敌人视线与寻路被挡，开门后全部通过；`keycard` 在背包/安全箱→开，在 stash→不开；同卡开两扇琥珀门不扣；缺卡 toast 且不读条；`lockpick` 2.4s 完成扣 1/解锁/发 unlock_done，2.3s 松手或受击/离范围→未开、未扣、interactLocked 生效（按住不自动重启）；无片 toast；`0` 片不启动；锁箱先解锁再搜（`completed` 只 roll 一次）；E 优先级（撤离区内先撤、门与容器同距门先、解锁读条中不搜刮）；`unlock` channel snapshot 进度与 `unlock_start/done` 事件顺序；220px 内敌人 `patrol→alert`、>220 不动；`settle` 后门卡/余片随现有规则（成功入仓库、失败随背包丢、安全箱保留）。
- 现有 `tests/sim/smoke|gameplay|fullmap` 继续跑：默认无 mapId → `MAIN_MAP`/旧表/旧生成逻辑，`fullmap.test.ts:11-14` 的 72×48、≥10 敌、16 容器、4 撤离不变。

**8.2 随机性统计验收（固定 seed 集 0..99 ×5 图；脚本可复用 `buildRaidMap`）**

| 指标 | 通过阈值 |
|---|---|
| 确定性 | 同 `(mapId,seed)` deepEqual；`buildRaidMap` 失败重试次数 = 0（全部一次过） |
| 出生点 | 每图 ≥3 个不同出生点（40 seeds 内出现全部候选）；D1 任意出生点距最近敌 ≥600px，其余 ≥450 |
| 敌人 | 每图 ≥4 种不同敌人坐标集合；数量落 §2 区间；精英固定；D4/D5 至少 2 种总数/构成（seed 抽样） |
| 门位 | D2–D5 20 seeds 内 ≥2 套不同 `doors` 坐标集；D1 `doors=[]`；每图 door 数固定 |
| 容器/钥匙 | 每图 ≥5 种容器布局；`keycache_*` 出现 ≥2 个位置；`keycache` 永远 ∈R0；D2–D5 至少 1 个门后 `safe_*` |
| 撤离 | active 数 ∈{2,3} 且每次至少 1 个远点；20 seeds 内 active 组合 ≥3 种；全部 ∈R0 |
| 无解 | 100 seeds×5 图 `validateRaidMap` 全空；R0/Rall 断言全部成立；每图 `Rall\R0` 非空（D2–D5） |

**8.3 旧测试/代码调整表（只列会受影响项）**

| 位置 | 旧假设 | 调整 |
|---|---|---|
| `tests/world-map.test.ts:294` | `Record<EnemyKind, number> = {raider,guard,elite}` | 加 `scavenger:0, sentinel:0`；MAIN_MAP 数值/断言不动 |
| `tests/gfx/catalog.test.ts:37-39` | alias 5、specs/keys 95 | alias 保持 5（不加新 alias），specs/keys 95→115（+16 敌+2 尸+2 门） |
| `tests/gfx/createBlockTextures.test.ts:123-172` | 多处硬编码 95 | 同步 115（建议改引 `BLOCK_TEXTURE_SPECS.length` 防再漂移） |
| `tests/core/loot.test.ts:404,412` | corpse kinds 仅 `raider/guard/elite` | 扩到 5 类（新增 corpse 表由通用全表循环自动覆盖） |
| `tests/sim/gameplay.test.ts:161-180` | 假设旧 raider 伤害 9 对 8 HP 一枪；本测试 120×100ms | 新伤害 6 需两枪（仍在 12s 内）；先复跑，若超时只放宽测试等待，**不反调数值** |
| `tests/world-map.test.ts:259` | `LOOT_TABLES[c.lootTableId].id === c.kind` | MAIN_MAP 保持；新图/新校验器允许 `crate_t*` 等 tier 表（只有 `validateMainMap` 保留旧等式） |
| `tests/sim/testMap.ts`、`fullmap.test.ts` | 依赖 MAIN_MAP/无 mapId 默认 | 不改；不传 mapId 走旧路径 |
| `e2e/game-flow.spec.ts:141` | debug `startRaid(seed)` 后找第一个 crate 并搜刮 | App 默认图变 `camp_mist` 后须实跑；该用例可显式传 `mapId`（`startRaid(seed,mapId)`，ux 已定）；`camp_mist` 第一个 crate 无锁不结仇，按流程应仍过 |

**8.4 完成定义（Definition of Done）**：`npm run typecheck`、`lint`、`npm test`（含新 2 个测试文件）、`npm run build` 全绿；`validateRaidMap` 在 100 seeds×5 图无错误；锁/门/击杀/撤离/结算的 `tests/sim/locks.test.ts` 全过；旧测试按 8.3 仅改计数/枚举/AI 时序，不删断言；`npm run e2e` 按 ux 的新选择流通过（至少 camp_mist→搜刮→撤离→结算、old_town 默认路径 smoke）；无外链/无新资产文件（贴图仍程序生成）。
