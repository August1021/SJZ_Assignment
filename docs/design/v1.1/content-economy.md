# v1.1 内容与经济设计（A）

> 基准：`main@6e10c9e` v1.0.0。范围：`src/data/*`、`src/core/*`、`src/sim/RaidSimulation.ts`、`src/ui/BaseScreen.ts`、`src/app/App.ts`（不改测试/既有玩法之外的东西）。地图/门锁/敌人参数见 `maps-encounters.md`；界面流程见 `ux-flow.md`。全部名称、图标沿用/扩展现有自绘方块资产（复用 `pickup_*`，无外链、无新依赖、非 3D）。

## 0. 结论先行

1. **旧内容零改动**：旧 3 武器、旧 2 护甲、旧 6 张掉落表、starterKit、旧 9mm/7.62 数值、`version:1` 语义全部保留。只新增；旧测试仅 2 处因新增字段/库存断言要改（见 §8）。
2. **规模**：13 把武器（新增 10）、6 件护甲（新增 4）、11 个配件（5 槽）、5 种弹药（新增 3）、5 种医疗（新增 3）、10 个新纯卖品、6 个收藏品、2 门卡 + 撬锁片。不新增装备槽、不做护甲升级树、不做 3D/联机/外链。
3. **配件**：是独立 `category:'attachment'` 的 1×1 ItemStack，仍占 `stash` 一格；`SaveData.weaponMods[weaponUid][slot]=attachmentUid`。安装/卸下只改这个指针，不移动物品。
4. **收藏**：`category:'collectible'`；`save.collection[itemId]=true` 只在 `settle()` 对实际带出/保住的收藏品记录（成功=背包+安全箱，失败=仅安全箱）；卖出不回退图鉴。
5. **存档**：仍 `version:1`，`weaponMods` 与 `collection` 是新增**可缺省**字段，旧 JSON 读入补 `{}`；不写迁移分支，`validateSave` 清掉所有坏引用。
6. **平衡边界**：新枪按定位错开而非数值直线升级；最贵一套（狙击 1350 + 外骨骼 1450 + 配件）约 4,000；商店买卖价差仍 ≥30%，所有新增内容无套利路径。

## 1. 数据契约（先改 `src/core/types.ts`）

```ts
export type WeaponClass = 'pistol' | 'smg' | 'shotgun' | 'carbine' | 'rifle' | 'assault' | 'dmr' | 'sniper' | 'lmg';
export type AttachmentSlot = 'sight' | 'muzzle' | 'magazine' | 'grip' | 'stock';
export interface AttachmentMods { damagePct?: number; spreadAdd?: number; fireIntervalPct?: number; magazineAdd?: number; reloadPct?: number; rangePct?: number; noisePct?: number }
export interface AttachmentSpec { slot: AttachmentSlot; fits: WeaponClass[] | 'all'; mods: AttachmentMods }
export interface CollectibleSpec { setId: 'old_city'; order: 1 | 2 | 3 | 4 | 5 | 6 }
export interface KeyItemSpec { kind: 'keycard' | 'lockpick'; level?: 1 | 2 }
export type WeaponModsState = Record<string, Partial<Record<AttachmentSlot, string>>>;
```

- `ItemCategory` 追加 `'attachment' | 'collectible' | 'tool'`；`ItemDef` 追加 `attachment?: AttachmentSpec`、`collectible?: CollectibleSpec`、`keyItem?: KeyItemSpec`。
- `WeaponSpec` 追加 `class: WeaponClass`（旧 3 把补 `pistol/smg/rifle`）与 `pellets?: number`（默认 1）；`ArmorSpec` 追加 `moveSpeedPct?`、`sprintDrainPct?`；`MedicalSpec` 追加 `healCap?`、`requiresHpBelow?`、`staminaRestore?`、`usableAtFullHp?`。
- `SaveData` 追加必填（有默认）`weaponMods: WeaponModsState`、`collection: Record<string, true>`（`ux-flow.md` 的 `settings.selectedMapId?` 另加，不冲突）；`LoadoutState` **不加**字段，`armorItemUid` 仍是唯一护甲引用。
- `validateSave`：`weaponMods` 仅保留「key 是 stash 中 weapon uid，值是该槽位合法且适配的 stash attachment uid」；缺字段、坏 uid、错槽、不兼容、一物多挂都整条丢弃且不抛错。`collection` 仅保留值为 `true` 的 collectible itemId。`cloneSaveData` 深拷贝两字段，`createDefaultSave` 写 `{}`，`migrateSave` 经 `validateSave` 天然兼容旧档。
- 新 `src/core/attachments.ts`（纯函数，无 Phaser）：`attachMod(save, weaponUid, attachmentUid)` / `detachMod(save, weaponUid, slot)` / `resolveWeaponSpec(itemId, weaponUid, weaponMods)` / `isSellBlockedByMods(save, uid)` / `validateWeaponMods(raw, stash)`。`attachMod` 成功返回新 `SaveData`，失败返回原样 `{ ok:false, error }`，error ∈ `missing|not_weapon|not_attachment|incompatible|slot_occupied|already_attached`。
- 图标（`ItemDef.iconKey`，不新增贴图 key）：武器 `pickup_rifle`（手枪类 `pickup_pistol`）、弹药 `pickup_ammo`、护甲 `pickup_armor`、医疗 `pickup_bandage`/`pickup_medkit`、配件/贵重品/收藏品/撬锁片 `pickup_valuable`、门卡 `pickup_keycard`；同类靠品质色+名称+UI 标签双编码，全部为项目内现有原创方块图。

## 2. 武器：13 把（新增 10；†=旧数值一字不改）

| id | 名称 | 槽/class | 档 | 伤害(弹丸) | 间隔ms | 弹匣 | 换弹ms | 弹速 | 散布° | 射程px | 弹药 | 品质/价值 | 尺寸 | 获得 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| weapon_pistol† | 铆钉手枪 | 侧/pistol | T1 | 18 | 240 | 12 | 1100 | 800 | 5 | 600 | ammo_pistol | 绿/180 | 2×1 | 初始、旧表、售 |
| weapon_revolver | 铁砧左轮 | 侧/pistol | T1 | 34 | 360 | 6 | 1500 | 900 | 3.5 | 650 | ammo_pistol | 绿/300 | 2×1 | 售；D2+ B@3 |
| weapon_auto_pistol | 蜂刺机关手枪 | 侧/pistol | T1 | 12 | 90 | 18 | 1500 | 850 | 7.5 | 500 | ammo_pistol | 蓝/460 | 2×1 | D3+ B@2 |
| weapon_carbine | 山雀卡宾枪 | 主/carbine | T1 | 20 | 150 | 20 | 1600 | 950 | 3.0 | 800 | ammo_556 | 绿/500 | 3×2 | 售；D2+ B@2 |
| weapon_smg† | 蜂鸟冲锋枪 | 主/smg | T2 | 11 | 70 | 32 | 1500 | 850 | 8 | 600 | ammo_pistol | 蓝/520 | 3×2 | 旧表 |
| weapon_shotgun | 打谷机霰弹枪 | 主/shotgun | T2 | 8×8 | 800 | 5 | 2500 | 780 | 15 | 360 | ammo_shell | 蓝/620 | 4×2 | 售；D2+ B@2 |
| weapon_rifle† | 山岩步枪 | 主/rifle | T2 | 24 | 120 | 30 | 1900 | 1000 | 4 | 900 | ammo_rifle | 蓝/720 | 4×2 | 旧表 |
| weapon_smg2 | 獾式冲锋枪 | 主/smg | T2 | 15 | 65 | 40 | 1800 | 900 | 6.5 | 620 | ammo_pistol | 蓝/760 | 3×2 | D3+ B/S@2 |
| weapon_dmr | 长喙精确步枪 | 主/dmr | T2 | 48 | 420 | 10 | 2200 | 1250 | 1.2 | 1100 | ammo_rifle | 紫/900 | 4×2 | D4+ S@2 |
| weapon_assault | 岩羊突击步枪 | 主/assault | T3 | 27 | 100 | 30 | 2100 | 1050 | 4.2 | 900 | ammo_556 | 紫/980 | 4×2 | D4+ S@2 |
| weapon_shotgun_auto | 连枷自动霰弹枪 | 主/shotgun | T3 | 8×6 | 420 | 8 | 3000 | 800 | 13 | 400 | ammo_shell | 紫/1050 | 4×2 | D4+ B/S@1 |
| weapon_lmg | 碾谷轻机枪 | 主/lmg | T3 | 23 | 85 | 60 | 3800 | 950 | 6 | 850 | ammo_556 | 紫/1150 | 4×2 | D5 B/S@1 |
| weapon_sniper | 断崖狙击步枪 | 主/sniper | T3 | 92 | 1250 | 4 | 3000 | 1400 | 0.5 | 1300 | ammo_heavy | 金/1350 | 4×2 | D5 S@1 |

- 档仅决定定价/出现难度（T1≤500，T2 520–900，T3≥980）；T3 不等于绝对最强，按定位换取舍。
- 全部 `rotatable:true`、`stackMax:1`、`iconKey` 沿用 `pickup_pistol/pickup_rifle`；4×2 旋转成 2×4，最大也小于 6×4 背包。全部槽位仍 `primary|sidearm`。
- `pellets`：同一次扣 1 发弹药、射 1 次 `shot` 事件/音效，喷出 `pellets` 颗独立散布、独立命中/护甲结算的子弹；`pellets` 不受射速/散布加成影响。DMR/狙击无需新的半自动标记（按住也受 `fireIntervalMs` 限制）。
- 新枪 DPS（伤害×弹丸/间隔）落 74–271：左轮 94、机关手枪 133、卡宾 133、霰弹枪 80、自动霰弹 114、DMR 114、狙击 74、LMG 271。角色差异看射程/散布/弹匣/换弹，不按 DPS 单一排序。

### 2.1 弹药（旧 2 种数值不变；新 3 种，均 1×1、`rotatable:false`）

| id | 名称 | 品质 | stackMax | 价值 | 用于 | 获得 |
|---|---|---|---:|---:|---|---|
| ammo_pistol | 9mm 手枪弹 | 白 | 90 | 3 | 手枪/冲锋枪/机关手枪 | 旧表、售 |
| ammo_rifle | 7.62 步枪弹 | 白 | 60 | 5 | 山岩步枪、长喙精确步枪 | 旧表、售 |
| ammo_556 | 5.56 步枪弹 | 白 | 60 | 5 | 山雀卡宾枪、岩羊突击步枪、碾谷轻机枪 | 售；D2+ C/B@12 (6–16) |
| ammo_shell | 12 号霰弹 | 绿 | 24 | 12 | 两把霰弹枪 | 售；D2+ C/B@8 (3–8) |
| ammo_heavy | 12.7 重弹 | 紫 | 12 | 28 | 断崖狙击步枪 | 售；D4+ B@5 (2–5) |

## 3. 护甲：6 件（新增 4；仍只占 `armorItemUid` 一个槽）

| id | 名称 | 品质 | 减伤 | 耐久 | 价值 | 尺寸 | 附加（耐久>0 生效） | 获得 |
|---|---|---|---:|---:|---:|---|---|---|
| armor_light† | 轻型护甲 | 绿 | 25% | 80 | 300 | 2×2 | — | 旧表、售 |
| armor_scout | 疾风背心 | 绿 | 20% | 65 | 340 | 2×2 | `moveSpeedPct:+0.06` | 售；D2+ B@2 |
| armor_medium | 工装防弹背心 | 蓝 | 34% | 110 | 520 | 2×2 | — | 售；D3+ B/S@2 |
| armor_heavy† | 重型护甲 | 紫 | 45% | 140 | 760 | 2×2 | — | 旧表 |
| armor_fortress | 堡垒插板甲 | 紫 | 52% | 180 | 1080 | 2×2 | `moveSpeedPct:-0.07` | D4+ S@2 |
| armor_exo | 山蟹外骨骼 | 金 | 36% | 120 | 1450 | 2×2 | `moveSpeedPct:+0.08`；`sprintDrainPct:-0.20` | D5 B/S@1 |

- 减伤/耐久沿用 `computeDamage` 与单局满耐久；附加为乘算：`移速=基础×(1+moveSpeedPct)`、`冲刺耗体=基础×(1+sprintDrainPct)`，**耐久归零/无护甲即失效**（0 = 无加成）。
- 例：疾风 170/240→180.2/254.4；堡垒→158.1/223.2；外骨骼→183.6/259.2 且冲刺耗体 22→17.6/s。其余为纯减伤/耐久交换，不做强化/升级，不新增防具槽。

## 4. 配件系统：11 件、5 槽（全为 1×1、`stackMax:1`、`rotatable:false`、`iconKey:'pickup_valuable'`）

| id | 名称 | 槽 | 品质/价值 | 适配 class | 修正 | 获得 |
|---|---|---|---|---|---|---|
| att_red_dot | 荧点瞄具 | sight | 绿/160 | smg/shotgun/carbine/rifle/assault/lmg | `spreadAdd:-1.0` | 售；D2+ C/B@4 |
| att_scope | 长焦瞄具 | sight | 蓝/340 | carbine/rifle/assault/dmr/sniper | `spreadAdd:-0.8; rangePct:+0.15; fireIntervalPct:+0.06` | D3+ S@3 |
| att_suppressor | 消音筒 | muzzle | 紫/480 | pistol/smg/carbine/rifle/assault/dmr/sniper | `noisePct:-0.45; damagePct:-0.08; rangePct:-0.10` | D4+ S@2 |
| att_compensator | 制退器 | muzzle | 蓝/240 | smg/shotgun/carbine/rifle/assault/dmr/lmg | `spreadAdd:-1.2; noisePct:+0.20` | D3+ B@3 |
| att_choke | 收束喉缩 | muzzle | 蓝/220 | shotgun | `spreadAdd:-4.0; rangePct:+0.12` | D3+ B@2 |
| att_ext_mag | 加长弹匣 | magazine | 绿/180 | smg/carbine/rifle/assault/dmr | `magazineAdd:+6; reloadPct:+0.10` | 售；D2+ C/B@4 |
| att_quick_mag | 快拔弹匣 | magazine | 蓝/260 | pistol/smg/carbine/rifle/assault/dmr/lmg | `magazineAdd:-2; reloadPct:-0.20` | D3+ B@3 |
| att_foregrip | 直握把 | grip | 绿/150 | smg/shotgun/carbine/rifle/assault/lmg | `spreadAdd:-1.0` | 售；D2+ C/B@4 |
| att_light_grip | 速扣握把 | grip | 蓝/280 | pistol/smg/carbine/rifle/assault/lmg | `fireIntervalPct:-0.08; spreadAdd:+0.5` | D3+ B/S@3 |
| att_light_stock | 镂空枪托 | stock | 绿/160 | smg/shotgun/carbine/rifle/assault/dmr/lmg | `spreadAdd:-1.0` | 售；D2+ B@4 |
| att_heavy_stock | 配重枪托 | stock | 蓝/300 | shotgun/carbine/rifle/assault/dmr/sniper/lmg | `spreadAdd:-1.5; fireIntervalPct:+0.06` | D4+ B/S@2 |

**最终属性（一次性算完，顺序无关；`mods` 只来自已装配件）**

```ts
damage = max(1, round(base.damage * (1 + ΣdamagePct)));
spreadDeg = clamp(base.spreadDeg + ΣspreadAdd, 0.25, 30);
fireIntervalMs = max(50, round(base.fireIntervalMs * (1 + ΣfireIntervalPct)));
magazineSize = max(1, base.magazineSize + ΣmagazineAdd);
reloadMs = max(300, round(base.reloadMs * (1 + ΣreloadPct)));
maxRange = max(100, round(base.maxRange * (1 + ΣrangePct)));
noiseMul = clamp(1 + ΣnoisePct, 0.35, 1.5); // alertEnemiesByNoise 用 enemy.hearingRange * noiseMul；默认 1 = 现行为
```

- 本作无独立后坐条：**后坐并入散布**（`spreadAdd`/`spreadDeg`），不新增镜头抖动/连发累积系统。
- 验算（`weapon_assault` + scope/suppressor/ext_mag/light_grip/heavy_stock）：27→25 伤害、4.2→2.4°、100→104ms、30→36 匣、2100→2310ms、900→945px、噪声 ×0.55。基础值不动。
- `resolveWeaponSpec` 返回 `WeaponSpec & { noiseMul:number }`，不修改 `WEAPON_SPECS`；`RaidSimulation` 在 `resolveLoadout`、`useStackInGrid`（换枪）、`currentSpec`、`getSnapshot` 全部改用解析后值，旧存档无 `weaponMods` 时输出必须与旧版逐值相同。
- 装配/卸下**只在基地**、只通过 `attachMod/detachMod`；不进入 raid 内交互。每次 attach：两 uid 原样存在于 `stash`、武器/配件类别正确、槽位空、该配件未挂在任何武器、`fits==='all'` 或含武器 class；否则返回错误不改任何数据。同槽直接 attach 返回 `slot_occupied`，core 不做自动替换（UX 的「替换」=同一事务里先 detach 旧槽再 attach 新件，旧件留仓库，未 commit 前不落盘）。卸下只删 `weaponMods` 指针，配件堆叠原地留在 stash。
- 出售：被装上的配件、以及带任何配件的武器，`sellItem` 必须返回 `null`（纯函数），`App/BaseScreen` 另弹 `先卸下配件再出售` 且禁用按钮。卖出使用 `def.value`，配件从不参与武器售价。
- 失败结算：`settle` 对每个被移除的初始武器 uid，同时从 `settled.stash` 删除其 `weaponMods[uid]` 引用的全部配件堆叠并删掉该 key；其它武器 uid 的挂件不受影响；成功撤离全部保留。结算仍幂等（缓存 `settledResult`，不二次删除）。
- UI（细节见 `ux-flow.md` §2）：`GunsmithModal` 由整备栏 `枪匠·配件` 与 `BaseScreen` 武器详情 `改装配件` 两个入口打开；5 槽 `sight/muzzle/magazine/grip/stock` + 仓库内适配配件库，已装 `卸下`、空槽安装、占槽用「替换」；预览 7 行 `伤害/弹匣/散布/射速间隔/换弹/射程/噪音` 的 base→after 一律调 `resolveWeaponSpec`（与 `RaidSimulation` 同源，UI 不复制公式），并提示「装配后配件仍占仓库格，卖出前先卸下」。整备槽武器副标题同步显示解析后的伤害/弹匣/配件数。

## 5. 物品扩展

### 5.1 新医疗：3 件（全 1×1、`stackMax:2`、`rotatable:false`；旧绷带/急救包不改）

| id | 名称 | 品质/价值 | 回复 | 读条 | 限制（`MedicalSpec` 新字段） | 获得 |
|---|---|---|---:|---|---|---|
| med_spray | 急救喷雾 | 绿/70 | +15 HP | 500ms | `healCap:60`：只能把生命抬到 60，≥60 不可用 | 售；D2+ C@8 |
| med_painkiller | 镇痛剂 | 蓝/150 | +50 HP | 1800ms | `requiresHpBelow:40`：仅生命<40 可用 | D3+ B@5 |
| med_stim | 兴奋针 | 蓝/120 | +8 HP、+55 体力 | 600ms | `usableAtFullHp:true`；体力上限 100 | D3+ C/B@5 |

- 规则：起手时校验 `hp < healCap`（无 cap 则为 `hp<maxHp`）；`requiresHpBelow` 读作 `hp < 值`；有 `usableAtFullHp` 时生命满也可用（仅当体力未满）。完成时：`hp=min(hp+heal, maxHp, healCap??maxHp)`、`stamina=min(100, stamina+staminaRestore??0)`，实际无任何增益则起手失败、不扣物品。
- 取消/移动/受击/切枪中断**不扣**；完成才扣 1；同一时刻仅一个 medical channel（现有）；**不引入 HoT、护盾、持续增益或不限层数 buff**，兴奋针的体力也是一次性上限截断——这是「不无限叠加」的实现。
- `MedicalKind` 扩为 `'bandage'|'medkit'|'spray'|'painkiller'|'stim'`，`MedicalCounts` 加 `spray/painkiller/stim`，由 `loadout.medical[itemId]` 解析（旧 `bandage/medkit` 别名照旧）。`useMedical(kind?)` 接受 itemId；不传时选：①hp<40 且镇痛剂>0→镇痛剂；②绷带→③急救包→④喷雾→⑤兴奋针。`useStackInGrid` 的 medical 分支改为按 `def.id` 走同一规则，不再写死 `medkit?medkit:bandage`。
- Snapshot：保留 `bandages/medkits` 字段；新增 `medicalItems: Record<string,number>`；`medicalCount` = 五类之和（默认仍等于旧值，旧测试兼容）。UI 的 Tab 面板「使用」与快捷栏 3 都要能选新医疗。

### 5.2 新纯出售贵重品：10 件（`category:'valuable'`；不可补给；1×2/2×1 可旋转；来源记法见 §6）

| id | 名称 | 品质 | 尺寸/堆叠 | 价值 | 描述（ItemDef.description） | 获得 |
|---|---|---|---|---:|---|---|
| cable_reel | 线缆盘 | 白 | 1×1/2 | 45 | 缠满铜芯的旧线盘，剥开还能卖钱。 | D2+ C@12 (1–2) |
| gas_filter | 滤尘罐 | 白 | 1×1/2 | 60 | 积灰的滤尘罐，滤芯还有回收价。 | D2+ C@10 (1–2) |
| solder_kit | 焊锡盒 | 绿 | 1×1/1 | 95 | 没开封的焊锡与松香，维修铺按盒收。 | D2+ C/B@10 (1) |
| lens | 仪镜镜片 | 绿 | 1×1/1 | 130 | 磨得很细的光学镜片，没有划痕。 | D2+ B@10 (1) |
| servo | 小伺服马达 | 蓝 | 1×2/1 | 210 | 从自动门上拆下的马达，齿轮完好。 | D3+ C/B@8 (1) |
| sample_case | 矿样箱 | 蓝 | 2×1/1 | 260 | 封着编号的岩芯样本，像有人来不及带走。 | D3+ B@8 (1) |
| silver_ingot | 银锭 | 紫 | 1×1/1 | 380 | 成色不错的银锭，比金条常见，也够压手。 | D3+ B/S@6 (1) |
| blueprint_tube | 图纸筒 | 紫 | 2×1/1 | 560 | 防潮筒里的旧工程图，商人和收藏家都收。 | D4+ C/B/S@5 (1) |
| signal_core | 信号芯 | 紫 | 1×2/1 | 640 | 偶尔还闪一下的通信芯，核心区才见得到。 | D4+ S@6 (1) |
| amber_core | 琥珀矿核 | 金 | 1×2/1 | 1100 | 矿脉深处的琥珀矿核，稀有而沉重。 | D5 C/S@3 (1) |

### 5.3 收藏品：6 件（`category:'collectible'`，套装 `old_city`「旧城拾遗」，order 1–6，全 `stackMax:1`、`rotatable:true`）

| id | 名称 | 品质 | 尺寸 | 价值 | 描述 | 获得 |
|---|---|---|---|---:|---|---|
| col_rail_ticket | 褪色车票 | 白 | 1×1 | 190 | 旧城轨道的单程票，编号还认得出。 | D2+ C/B@4 |
| col_glass_plate | 玻璃底片 | 蓝 | 1×1 | 420 | 纸袋里的玻璃底片，还能看出半条旧街。 | D2+ B/S@3 |
| col_field_notes | 勘探手记 | 蓝 | 2×1 | 560 | 写满标高和抱怨的野外笔记，缺最后几页。 | D3+ B/S@3 |
| col_brass_compass | 铜壳罗盘 | 紫 | 1×1 | 880 | 指针还会颤的铜壳罗盘，刻着旧测量队编号。 | D3+ S@2 |
| col_film_reel | 封存胶片 | 紫 | 2×1 | 1200 | 铁盒里的未冲洗胶片，灯下隐约有矿区全景。 | D4+ C/S@2 |
| col_city_seal | 旧城铜印 | 金 | 2×1 | 2400 | 旧城管理处的铜印，柄上留着磨旧的指纹。 | D5 C/S@2 |

- 6 件全部可进 2×1 安全箱（这是「要不要冒险带走」的核心选择）；它们同样能按 70% 卖出，但图鉴记录不是「持有即点亮」，见 §0-4 与 §8-7。进度 = `collection` 中 6 个 id 的 true 数；未发现以剪影由 UI 负责。

### 5.4 门卡与撬锁片（`category:'tool'`；`useStackInGrid` 不处理它们；不进初始存档）

| id | 名称 | 品质/价值 | 尺寸/堆叠 | `keyItem` | 获得 | 用法（与 maps 一致） |
|---|---|---|---|---|---|---|
| keycard_amber | 琥珀门卡 | 绿/50 | 1×1/1 | `{kind:'keycard',level:1}` | 仅 `keycache_amber` 保底 | 本局背包/安全箱持有即开 1 级门，不消耗 |
| keycard_cobalt | 钴蓝门卡 | 蓝/60 | 1×1/1 | `{kind:'keycard',level:2}` | 仅 `keycache_cobalt` 保底 | 持有即开 2 级门，不消耗 |
| lockpick | 撬锁片 | 绿/60 | 1×1/5 | `{kind:'lockpick'}` | 售；D2+ C@4 | 撬锁成功扣 1；中断不扣；无随机失败 |

## 6. 掉落分层与表结构

- **旧 6 表原样**：`crate`/`cabinet`/`safe`/`corpse_raider`/`corpse_guard`/`corpse_elite` 权重、数量、保底全不改（D1 与旧 MAIN_MAP 用它们）。新图 D2–D5 用同名 `_tN` 表；`ContainerDef.lootTableId` 放宽为 `LootTableId`。
- **新增 12 张 tier 表**（键=id）：`crate_t2..crate_t5`、`cabinet_t2..t5`、`safe_t2..t5`。`<kind>_tN = { id:键名, rolls:旧表.rolls, guaranteed:旧表.guaranteed, entries:[...旧表.entries, ...minD≤N 且匹配 kind 的条目] }`；不删旧条目。**来源列记法**：`Dn+ C/B/S@w (a–b)` = 该物品从 Dn 起加入所有 `crate_tN`/`cabinet_tN`/`safe_tN`（N≥n，C=木箱 B=工具柜 S=保险箱），权重 w、每次抽中数量 a–b；`旧表` = v1.0 原表已有；`售` = SHOP_STOCK。
- **新增 2 张 keycache + 2 张新敌人尸体表**（全部 id 精确同名；记法 `物品 权重(最小–最大)`，均为 `LootEntry{itemId,weight,min,max}`）：
  - `keycache_amber`：`rolls[1,2]`，guaranteed `keycard_amber×1`；entries `scrap 30(1–2), cable_reel 25(1), gas_filter 25(1), ammo_pistol 20(4–8), med_bandage 15(1)`。
  - `keycache_cobalt`：`rolls[1,2]`，guaranteed `keycard_cobalt×1`；entries `wire 30(1–2), battery 25(1), solder_kit 20(1), ammo_rifle 20(8–12), medkit 10(1), lens 10(1)`。
  - `corpse_scavenger`：`rolls[1,2]`；`ammo_pistol 30(4–10), scrap 30(1–2), ration 20(1), cable_reel 15(1), gas_filter 12(1), med_bandage 10(1)`（期望毛值≈54，低于 raider 97）。
  - `corpse_sentinel`：`rolls[2,3]`；`ammo_556 22(10–20), ammo_rifle 14(10–18), medkit 12(1), circuit 10(1), armor_medium 8(1), wire 8(1–2), weapon_smg2 6(1), weapon_carbine 6(1), silver_ingot 5(1), att_scope 4(1), att_compensator 4(1), att_light_grip 4(1), col_glass_plate 3(1), weapon_dmr 2(1), col_brass_compass 1(1)`（期望≈633，介于 guard 504 与 elite 1696）。
- **期望毛值（含保底、大样本均值，测试容差 ±15%）**：D1 `90/241/679`；D2 `132/303/687`；D3 `146/395/751`；D4 `192/423/878`；D5 `265/445/986`（依次 C/B/S）。所有新枪/甲/配件/收藏/医疗在对应 tier 的 `entries` 有至少一个正权重（见各表「获得」），`item-acquisition.test` 的全 item 可达性扫描应自动通过。
- 掉落表 `id` 必须与 `LOOT_TABLES` 键一致；D1 新图与旧图继续走旧表；不要给 `*_t2..t5` 改 `rolls`。新敌人 `scavenger`/`sentinel` 的 `corpseTableId` 指向上面两张 corpse 表（详见 maps）。

## 7. 经济护栏与商店

- 价格公式不变：`sellValue=floor(value×count×0.7)`、`buyPrice` 沿用现行保价差逻辑（买≈value、卖≈0.7value）；新物品只提供 `value`，不写特例。`ECONOMY.sellRate`/`minTradeSpread`/`starterMoney(0)`/`starterKit` 全部不动；**最便宜武器仍是铆钉手枪 180**，`STARTER_KIT_MAX_MONEY=180` 不变。
- `SHOP_STOCK` 在旧 5 项之后追加（共 19）：`ammo_556, ammo_shell, ammo_heavy, weapon_revolver, weapon_shotgun, weapon_carbine, armor_scout, armor_medium, med_spray, att_red_dot, att_ext_mag, att_foregrip, att_light_stock, lockpick`。**不售**：`weapon_auto_pistol, weapon_smg2, weapon_assault, weapon_dmr, weapon_shotgun_auto, weapon_sniper, weapon_lmg, armor_heavy, armor_fortress, armor_exo, med_painkiller, med_stim, att_scope, att_suppressor, att_compensator, att_choke, att_quick_mag, att_light_grip, att_heavy_stock, keycard_amber, keycard_cobalt`、全部收藏品、全部新贵重品。
- 无套利：①所有在售品 `sellValue(id,1) < buyPrice(id,1)`，任意整数 count 同样（测试 1/5/24）；②配件安装不改变任何物品 `value`，带配件武器出售被拦，卸下后各卖各的，合计不高于原值；③失败结算按武器/配件**基础 value** 丢失，无补偿；④无回购价、无任务奖励、无重复领保底（沿用 `canClaimStarterKit` 的资产条件，新武器价格均≥300，不降低门槛）；⑤溢出自动折算仍 `sellValue` 70%，无额外倍率。
- 通胀控制：D1 收入=旧表不变；D2–D5 用 §6 的期望表；新增支出项为配件（150–480 的改装件）、新弹药（12.7 每发 28）、新护甲与高端武器；不做动态折扣/通胀补偿。新增 6 收藏品若全卖≈3,955（毛值 5,650，一次性、不可再生，不构成循环）。`validateSave` 已限制 `money` 非负整数，`buyItem`/`sellItem` 失败不扣不加。
- 平衡核查：`D3+` 的把手枪（自动手枪）不卖，只能 D3+ 柜出；`armor_heavy` 只有旧表/旧地图产出，给新图保留旧安全箱作为基础池。新物品的 `value` 与 `stackMax` 已在各表列明，`gridValue` 自动生效，不需要改任何价值计算。

## 8. 测试要点与旧测试影响

**新增（可独立写，不依赖 UI）**：`tests/data/content.test.ts` 断言表规模/唯一 id/弹药引用/`class` 合法/fits 合法/新物品尺寸不超 6×4 且 1×1 与 1×2/2×1 可入安全箱；`tests/core/attachments.test.ts` 覆盖 6 种拒绝、重复槽、已挂他枪、适配各 class、装/卸后 stash 不变、公式算例（§4 那组）、`validateWeaponMods` 坏引用清理、无 mods 与原值逐字段相等；`tests/core/economy.test.ts` 扩无套利/带配件不可卖；`tests/core/save.test.ts` 扩旧档缺字段补 `{}`、坏 weaponMods/collection 过滤、roundtrip；`tests/core/loot.test.ts` 扩新表统计（期望±15%、keycache 必出卡且跨 seed 有变化、scavenger 期望<raider、sentinel 介于 guard/elite）；`tests/sim/v11-content.test.ts` 覆盖：霰弹 pellets 扣 1 发/多发、配件解析后的射击/换弹/弹匣/噪声、护甲移速与冲刺耗体、3 种新医疗的 cap/gate/stim 规则与取消不扣、装备配件失败丢武器连带丢配件、成功保留、背包收藏品失败不点亮/安全箱失败点亮/成功全点亮、二次 settle 不重复。**旧测试影响**：`tests/core/economy.test.ts` 的 `emptySave()` SaveData 字面量要补 `weaponMods:{}, collection:{}`，以及 SHOP_STOCK 精确断言改成 19 项；`save.test` 的 version=1 不变；旧 6 表不动所以 `loot.test` 的固定权重/频次断言不用改；`tests/sim/smoke.test.ts` 只断言默认 `bandages=2` 仍成立（新医疗计数为 0，`medicalCount` 仍=2）；`tests/item-acquisition.test.ts` 不需改（新物品通过新表/商店可达）；`world-map.test.ts` 只测旧 MAIN_MAP，不受影响。

## 9. 实施拆分（A 先落，B 后接；可并行做测试）

- **A1 数据**：`src/core/types.ts`（§1 全部类型）→ `src/data/weapons.ts`（10 新 + 旧 3 补 class）→ `src/data/items.ts`（3 弹药、4 护甲、11 配件、3 医疗、10 贵重、6 收藏、3 工具；共 50 个新 def，id/value/stackMax/尺寸按 §2–5）→ `src/data/lootTables.ts`（12 tier + 2 keycache + 2 corpse；旧 6 表不动）。
- **A2 核心**：新 `src/core/attachments.ts`；`src/core/save.ts` 的 `createDefaultSave/sanitize/cloneSaveData/validateSave` 两字段；`src/core/economy.ts` 的 `SHOP_STOCK`、`cloneSaveData`、`sellItem` 的 `isSellBlockedByMods`。A 完成后旧游戏仍可跑（只是多商品/新表，未接 sim）。
- **B1 模拟**：`src/sim/RaidSimulation.ts`：`resolveLoadout`/`useStackInGrid` 改用 `resolveWeaponSpec` 并保存 `noiseMul`；`shoot` 支持 `pellets`；`alertEnemiesByNoise` 乘 `noiseMul`；移动/冲刺读护甲附加且 `armorDurability>0`；医疗计数/规则/snapshot；`settle` 失败清武器挂件、`collection` 记录；`cloneSaveData` 已含新字段。**B2 前端**：按 `ux-flow.md` 做 `GunsmithModal`（入口为 BaseScreen 整备栏/武器详情）、解析后属性与售价禁用提示；`App.sell` 先判 `isSellBlockedByMods` 并 toast；新医疗计数展示（`medicalItems`）；收藏进度/剪影按 `ux-flow.md`。**B3 测试/回归**：跑 `npm run typecheck`、`npm test`、`npm run build`、`npm run check:offline`；手工/离线打开确认 `file://` 无外链、无 console error。

## 10. 设计验收标准（10 条）

1. 共有 **13 把武器**（新增 10）、6 件护甲（新增 4）、11 个配件、5 种弹药（新增 3）、5 种医疗（新增 3）、10 个新贵重品、6 个收藏品、2 门卡 + 撬锁片；id、中文名、数值与本文表格逐项一致，无外部游戏名称/图标/素材。
2. 所有 `weapon.ammoId` 指向存在弹药，所有 `attachment.fits`/class 合法；50 个新 ItemDef 均能被 `SHOP_STOCK`、`LOOT_TABLES` 或 starter 中至少一处取得，`item-acquisition.test` 0 缺失；新物品均可进 6×4 背包，收藏品/1×1 与 1×2 旋转后可进 2×1 安全箱。
3. 旧 3 武器、旧 2 护甲、旧 6 表抽样序列不变；默认存档仍为手枪+24 发+2 绷带、金钱 0、`version:1`、`STARTER_KIT_MAX_MONEY=180`；旧 6 表无权重改动。
4. 配件纯函数：合法 attach 后 `weaponMods[weaponUid][slot]` 指向 stash 中该配件，stash 中两者仍各占原格；detach 只删指针。错误类 6 种均不改 SaveData，槽位冲突/不兼容/同一配件再挂均被拒绝。
5. `resolveWeaponSpec` 按 §4 公式**求和后一次取整**：无配件与旧值逐字段相等；§4 算例得 25/2.4/104/36/2310/945/0.55；`getSnapshot` 的伤害/弹匣/射程与开火间隔均读解析值。
6. 在售 19 项对 count=1/5/24 都 `sellValue < buyPrice`；带配件武器和已装附件 `sellItem` 返回 null 且金额/库存不变；卸下后可正常卖；失败结算删除武器与其挂件并清 `weaponMods` key，成功则全保留；二次 `settle` 不重复。
7. 旧 v1.0 JSON（无 `weaponMods`/`collection`）经 `loadSave/validateSave/importSave` 后原 stash/money/loadout/stats 全保留且两字段为 `{}`；坏 uid/错槽/不兼容/非 collectible 条目被静默剔除；导出→导入 roundtrip 不丢字段；`cloneSaveData` 深拷贝两字段。
8. 新医疗：喷雾在 HP>60 不能起手、在 50 时只回到 60；镇痛剂 HP 40 不能起手、HP 39 可；兴奋针满血满体力拒绝，满血缺体力可用且只回 55 体/8 血；移动或受击中断不扣物品，完成只扣 1；同一时刻只有一个 channel；取消/切换不出现二次结算。
9. 伤害分层：新表期望毛值 C/B/S 随档不下降（D1–D5 落 §6 数值 ±15%）；keycache 两种各 100 个 seed 必出对应门卡且滚出至少两种不同结果；`corpse_scavenger < corpse_raider`、`guard < corpse_sentinel < elite`；D2–D5 任意新物品可在 ≥1 张新表找到，D1/旧图只用旧表。
10. `npm run typecheck`、`npm test`、`npm run build`、`npm run check:offline` 全绿；游戏 `file://` 打开无外链、无 console error，基地可买/卖家配件、可装/卸、可看数值前后变化，结算后 `collection` 持久到刷新；未新增依赖、未引入 3D 或外部资产。
