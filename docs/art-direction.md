# 方块风格程序化美术规范（M0-02）

> 适用范围：`src/gfx/**`（运行时美术模块，无 Phaser/DOM 强依赖的纯像素生成器 + Phaser 4 纹理适配器）与 `src/art/**`（纯 Node 离线样张/PNG 工具）。
> 单一事实源：`src/gfx/palette.ts`（色板）、`src/gfx/catalog.ts`（全部 key、尺寸、origin 与生成器）、`src/gfx/constants.ts`（尺寸常量）。本文所有数值均由代码实测。

## 1. 视觉方向与原创性红线

- **目标观感**：俯视 2.5D「方块 / 体素」像素风 —— 方正几何、粗颗粒像素块、32px 网格、左上光照、1px 深色描边、冷暗科技底 + 高饱和功能色。只借鉴「方块体素」这一抽象视觉语言；玩法是俯视角搜刮-战斗-撤离，**不做挖矿 / 合成 / 建造**。
- **100% 纯代码原创**：所有像素由 `PixelBuffer` 的整数矩形、Bresenham 直线、无抗锯齿多边形/椭圆和确定性 PRNG（mulberry32 + FNV-1a，`src/gfx/random.ts`）绘制。不下载、不嵌入、不引用任何外部图片、字体、模型或音效。
- **禁用第三方官方素材与名称**：Minecraft 仅可作为**内部开发讨论**中的风格参照词。禁止在游戏 UI、文案、日志、纹理 key、文件名、导出物中出现其名称、Logo；禁止使用其官方或拆包贴图（含经典草方块贴图图案、生物面部图案、物品图标造型）、字体、音效或改编素材。`src/gfx` 与 `src/art` 的代码、贴图描述和样张文字均不含该名称（有测试守护）。

## 2. 调色板（16 色锁定）

### 2.1 完整色表（`PALETTE` / `PALETTE_NAMES`）

对比度为该色作为前景在指定背景上的 WCAG 2.x 比值（由 `contrastRatio()` 计算）：

| Token 名    | HEX       | 类别    | 定位与主要用途                                             | 在 abyss 上 | 在 ground 上 |
| ----------- | --------- | ------- | ---------------------------------------------------------- | ----------- | ------------ |
| `abyss`     | `#0B0E13` | 信号 1  | 深渊底：最深背景、1px 外轮廓、内腔、暗角、阴影 RGB         | 1.00        | 1.21         |
| `ground`    | `#1C222C` | 信号 2  | 地面灰：暗部底面、内嵌面、阴影侧金属                       | 1.21        | 1.00         |
| `wall`      | `#2E3846` | 信号 3  | 墙体蓝灰：石/钢墙体主体、装甲中暗面                        | 1.63        | 1.35         |
| `mid`       | `#4A5568` | 信号 4  | 中间调：钢铁中间面、UI 边框、次级护甲                      | 2.57        | 2.12         |
| `highlight` | `#8A96A8` | 信号 5  | 高光灰：冷高光、次要文字、铆钉、禁用态                     | 6.45        | 5.33         |
| `white`     | `#E8EDF4` | 信号 6  | 文字白：主文字、最热高光、准星芯、普通品质色               | 16.43       | 13.58        |
| `danger`    | `#E2453C` | 信号 7  | 危险红：敌方标识、受伤、血泊、警示条纹、未解锁叉镜         | 4.74        | 3.92         |
| `cyan`      | `#2FC4FF` | 信号 8  | 玩家青：玩家头盔/护甲识别、友方、稀有品质色、玩家曳光      | 9.63        | 7.96         |
| `gold`      | `#F2B233` | 信号 9  | 战利品金：战利品、黄铜弹壳、高价值物、撤离信标、传说品质色 | 10.30       | 8.51         |
| `green`     | `#3FBF7F` | 信号 10 | 医疗绿：医疗十字、回复、开启透镜、精良品质色               | 8.26        | 6.82         |
| `purple`    | `#A46BF5` | 信号 11 | 品质紫：史诗品质色、精英点缀、高级装备磁条                 | 5.52        | 4.56         |
| `bark`      | `#3D2B23` | 地形 1  | 树皮暗棕：泥土底色、木材暗面/缝隙                          | 1.44        | 1.19         |
| `timber`    | `#805535` | 地形 2  | 木材棕：木箱/木托中间色、土块颗粒                          | 3.01        | 2.49         |
| `ochre`     | `#BC8A55` | 地形 3  | 赭石亮棕：木条/土块高光、暖色镶边                          | 6.36        | 5.25         |
| `moss`      | `#2E4637` | 地形 4  | 苔绿暗色：草地底色、迷彩暗部                               | 1.88        | 1.56         |
| `leaf`      | `#5B8652` | 地形 5  | 叶绿亮色：草叶簇、灌木叶团高光                             | 4.58        | 3.79         |

### 2.2 与 `docs/research/polish.md` §2.4 的关系与取值理由

- **11 个信号色与 polish.md 完全一致**：polish.md 表格先列 10 色，随后在同节把品质紫 `#A46BF5` 补为第 11 色（白/绿/蓝/紫/金品质序列与 `DEVELOPMENT.md` 一致）。本模块这 11 个 HEX **逐字节未改**，色序也一致。
- **为什么额外加 5 个地形色（总计 16，而不是 polish 提到的 12 色上限）**：polish 的 12 色预算面向冷灰蓝科技场景与几何占位；若只用蓝灰 5 阶画草地、泥土和木箱，地面会变成「灰色科幻地板」而丢掉方块体素材质辨识。草/土/木各需要一条 **暗—中—亮 3 阶明度坡道**（木：`bark/timber/ochre`；草：`moss` + `leaf`，辅以 `ground` 阴影），因此锁定 5 个低饱和暖土/苔绿色，与 11 色信号板物理隔离（`SIGNAL_PALETTE_NAMES` vs `TERRAIN_PALETTE_NAMES`），**不允许再往代码里加第 17 个临时色**。
- **“11 色左右”如何体现在单张贴图上**：16 色是全局调色板上限，不是每张图都要用完。实测 90 张具体贴图平均每张只用 **6.5 色**，单张最多 **12 色**（`crate_wood_open`）；地形/墙体内部各自只用冷灰坡道或土色坡道，保证画面不被高饱和色淹没。
- **色板硬约束（有单测守护）**：所有像素（含半透明像素）的 RGB **100% 等于上述 16 色之一**；`alpha` 只用于软接触阴影（`abyss` 椭圆，alpha≈0.42）与光晕叠色，不做任意 RGB 插值混色，因此缩放后依然干净。角色/贴图边缘不做抗锯齿羽化。

## 3. 32px 网格、尺寸与贴图规格

- **世界基准网格**：`ART_TILE_SIZE = 32`（1 格 = 32×32 px）。世界坐标摆图统一用 `col * 32, row * 32`（左上角）或 `col * 32 + 16, row * 32 + 16`（中心）。
- **尺寸例外集中在 `ART_FX_SIZES`**：准星 24、枪口火光 16、命中火花 16、子弹曳光 8、弹孔 8、弹壳 4、通用软阴影 32×16、品质徽章 16。场景代码不要硬编码这些数字，读 `getBlockTextureSpec(key).width/height` 或常量。
- **Origin 约定**（`spec.origin` 直接传给 `sprite.setOrigin(...)`）：
  - `[0, 0]` 左上对齐：全部 `terrain`（地面）、`wall`（墙）、`container`（容器/尸体）、以及贴地道具 `prop_barrier` / `prop_barrel` / `prop_bush`。
  - `[0.5, 0.5]` 中心对齐：角色（`player_*`、`enemy_*`）、所有 `pickup_*`（背包格内图标请按格子中心摆放，或读 spec）、`extract_beacon*`、`crosshair*` 与全部战斗 FX、`quality_badge_*`。
  - 与 polish.md §2.3「UI 用左上角」的差异：准星和品质徽章是**跟随光标/挂在物品图标中心**的小图形，居中 origin 反而省一次偏移换算；需要左上对齐时可显式 `setOrigin(0, 0)`。
- **Footprint**：有 `footprint` 字段的贴图标注占地格数（大多数 `1×1`，仅 `cabinet_tool` / `cabinet_tool_open` 为 `1×2` 且高 64px）。渲染顺序建议：地面 → 墙/道具/容器（按 `y` 或行排序）→ 拾取物 → 角色/敌人 → 弹孔/曳光/火光 → HUD。

## 4. 光源与块体造型约定

1. **统一左上光源**：高光画在顶边与左边内沿（`drawBlock` 的 `hi`），暗边画在底边与右边内沿（`lo`），外侧 `1px abyss` 描边（`shared.ts`）。**角色转向东/西/北/南时绝不镜像高光方向**，四个朝向共用同一左上光（`operative.ts`）。
2. **2.5D 墙块双平面**：32×32 内上半部 `y=1..23` 是受光顶面（砖缝/铆钉/防滑纹），底部 `y=24..30` 是阴影侧唇边（front lip，厚 7px），最外圈 `abyss` 边框并在四角做 1px 切角（`clipCorners`）。无需 autotile 即可在 32px 网格平铺，行间自动形成「顶面 + 立面」的体素厚度。
3. **角色体块解剖**：32×32 内按「背包 → 靴子 → 躯干 → 肩甲 → 头盔+面罩 → 手套 → 枪」叠层；四朝向 `s / n / e / w`，每朝向含待机与 `_walk`（身体上浮 1px + 靴子交替）共 2 帧。
4. **深色描边优先于纯黑**：描边统一用 `abyss (#0B0E13)`，地面分格线避免画死 100% 亮框（`tileRim` 用断续高光 + 底/右暗线），减少满屏「棋盘格线」噪声。

## 5. 纹理 Key 命名规范与完整清单

- **语法**：全小写 ASCII `snake_case`，结构为 `<类别前缀>_<主体>[_<变体|朝向|状态>]`。禁止 `placeholder_*` 或带版本/日期后缀的临时名。
- **强类型**：`CoreBlockTextureKey`（90 个具体 key）与 `BlockTextureKey`（90 具体 + 5 别名 = 95 个）都是字符串字面量联合类型，拼错 key 在 `tsc` 阶段直接报错；运行时字符串先用 `isBlockTextureKey(value)` 收窄。
- **具体 key 与别名（alias）**：别名是真实注册进 TextureManager 的纹理，像素指向目标 key（见 `resolveBlockTextureKey`）。角色朝向请优先用 `playerTextureKey(facing, walking)` / `enemyTextureKey(kind, facing, walking)`，不要手拼字符串。
- **稳定 key = 换皮契约**（承接 polish.md §2.3 迁移思路）：未来若改用手绘像素 PNG，只要保持 **key、宽高、origin、footprint** 不变，在 `BootScene.preload()` 用 `this.load.image(key, ...)` 预载同名贴图，再调 `createBlockTextures(this)`，适配器会因 `textures.exists(key)` 为真而**自动跳过**该 key 的程序生成，实体引用代码一行不改。

### 分组清单（90 具体 + 5 别名 = 95 注册 key）

| 组 `TextureGroup` | 数量 | 默认 origin | 尺寸                  | 全部 key（别名另列）                                                                                                                                                                     |
| ----------------- | ---- | ----------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `terrain`         | 8    | `[0,0]`     | 32×32                 | `tile_grass`, `tile_grass_b`, `tile_dirt`, `tile_dirt_b`, `tile_stone`, `tile_stone_b`, `tile_metal`, `tile_metal_b`                                                                     |
| `wall`            | 4    | `[0,0]`     | 32×32                 | `wall_stone`, `wall_stone_b`, `wall_metal`, `wall_metal_b`                                                                                                                               |
| `container`       | 9    | `[0,0]`     | 32×32（工具柜 32×64） | `crate_wood`, `crate_wood_open`, `cabinet_tool`, `cabinet_tool_open`, `safe`, `safe_open`, `corpse_raider`, `corpse_guard`, `corpse_elite`                                               |
| `character`       | 8    | `[0.5,0.5]` | 32×32                 | `player_s`, `player_s_walk`, `player_n`, `player_n_walk`, `player_e`, `player_e_walk`, `player_w`, `player_w_walk`                                                                       |
| `enemy`           | 25   | `[0.5,0.5]` | 32×32                 | 三种敌人 × 4 朝向 × 待机/迈步 24 张：`enemy_{raider\|guard\|elite}_{s\|n\|e\|w}[_walk]`，外加靶子 `enemy_dummy`                                                                          |
| `item`            | 10   | `[0.5,0.5]` | 32×32                 | `pickup_medkit`, `pickup_bandage`, `pickup_ammo`, `pickup_armor`, `pickup_grenade`, `pickup_valuable`, `pickup_keycard`, `pickup_pistol`, `pickup_rifle`, `pickup_ration`                |
| `fx`              | 16   | `[0.5,0.5]` | 见下                  | `crosshair`(24), `crosshair_hit`(24), `muzzle_flash_1..4`(16), `bullet_player`(8), `bullet_enemy`(8), `bullet_hole_1..3`(8), `shell_casing`(4), `hit_spark_1..3`(16), `fx_shadow`(32×16) |
| `ui`              | 5    | `[0.5,0.5]` | 16×16                 | `quality_badge_1` … `quality_badge_5`                                                                                                                                                    |
| `prop`            | 5    | 见 §3       | 32×32                 | `extract_beacon`, `extract_beacon_locked`（origin `[0.5,0.5]`）、`prop_barrier`, `prop_barrel`, `prop_bush`（origin `[0,0]`）                                                            |

别名（5 个，像素与目标完全一致）：
`player_body → player_s`、`player_body_walk → player_s_walk`、`enemy_raider → enemy_raider_s`、`enemy_guard → enemy_guard_s`、`enemy_elite → enemy_elite_s`。

## 6. 品质颜色与形状双编码（可访问性）

- **品质五级（`QUALITY_TIERS`）**：沿用 GDD / DEVELOPMENT 的「白/绿/蓝/紫/金」顺序：

| 等级 `level` | 中文 `nameZh` | 英文 `nameEn` | 色 token | HEX       | 纹理 key          | 双编码形状   |
| ------------ | ------------- | ------------- | -------- | --------- | ----------------- | ------------ |
| 1            | 普通          | common        | `white`  | `#E8EDF4` | `quality_badge_1` | **1 根**竖条 |
| 2            | 精良          | uncommon      | `green`  | `#3FBF7F` | `quality_badge_2` | **2 根**竖条 |
| 3            | 稀有          | rare          | `cyan`   | `#2FC4FF` | `quality_badge_3` | **3 根**竖条 |
| 4            | 史诗          | epic          | `purple` | `#A46BF5` | `quality_badge_4` | **4 根**竖条 |
| 5            | 传说          | legendary     | `gold`   | `#F2B233` | `quality_badge_5` | **5 根**竖条 |

- 徽章规格：画布 16×16（上下留透明边，深色底托板占满 `x=0..15, y=3..12`），`abyss` 底托板保证在亮色背景上也能看清；每根色条 2×6px、间距 1px、居中等距排布。色盲/灰度玩家可直接数竖条数量（1–5）区分品质，且品质徽章不单独依赖红绿对比。
- 背包/商店/地面拾取标签建议同时渲染文字名（`tier.nameZh` 或物品名）+ 徽章，文字不叠在纯底色块上。

- **其他关键语义的双编码**：
  - **敌方 vs 医疗/友方**：危险红 `#E2453C` 与医疗绿 `#3FBF7F` 相对亮度 Y≈0.208 vs 0.399（CIE L* 约 53 vs 69），明度差明显；同时形状分离 —— 医疗是**十字 + 急救箱轮廓**（`pickup_medkit` / `pickup_bandage` 白带绿条），危险是**斜纹警示带 / 感叹号 / 对角 X**（`wall_metal` 唇边、`prop_barrel` 白 `!`、`crosshair_hit` 红 X）。玩家用青色头盔 + 专属徽记，三种敌人用不同头盔色、肩甲厚度与徽记（游荡者/守卫/精英轮廓不同），不只靠红青色相区分。
  - **撤离点开关态**：`extract_beacon`（金壳 + 绿透镜 + 放射状刻度线）vs `extract_beacon_locked`（暗灰壳 + 红叉透镜），颜色 + 内部图形双重不同。
  - **敌我子弹**：`bullet_player`（青色光晕菱形）vs `bullet_enemy`（红边 + 金内层 + 白芯，暖色外圈），除颜色外亮度层数和色温不同。
  - **文字对比度下限**：小字正文优先 `white` 或 `highlight` 配 `abyss` / `ground` 底。注意 `danger` 在 `wall` 上对比度仅 **2.91:1**、`highlight` 在 `wall` 上为 **3.96:1**，不要把红字直接压在中灰墙面上；给红字加深色 `abyss` 描边或底托板（或改用 `white` 字 + 红色图标）。`danger` 与 `green` 不作为紧邻的前景/背景文字配对。

## 7. 使用示例（接入 Phaser 4 场景）

入口统一从 `src/gfx/index.ts` 导出。`createBlockTextures.ts` **不在运行时 import Phaser**，只依赖结构化的 `BlockTextureSceneLike`（`scene.textures` 的 `exists` / `createCanvas`），因此 `Phaser.Scene` 可直接传入，且能在 Node 里用 fake manager 做单测。

```ts
// src/scenes/BootScene.ts（示意；现有 M0 BootScene 由工程底座任务维护）
import Phaser from 'phaser';
import {
  createBlockTextures,
  facingFromAngle,
  getBlockTextureSpec,
  playerTextureKey,
  QUALITY_TIERS,
  type BlockTextureKey,
} from '../gfx/index.ts';

export class BootScene extends Phaser.Scene {
  // 若未来某 key 换成手绘 PNG：在 preload() 里 this.load.image(key, url) 预载，
  // createBlockTextures 会自动跳过已存在的 key，实现无感替换。
  create(): void {
    const result = createBlockTextures(this);
    // 首次：result.created.length === 95；再次调用：created=0, skipped=95（幂等）
    if (result.created.length > 0) {
      // 所有新建纹理已自动设置 FilterMode.NEAREST (1)
    }
    this.scene.start('Raid');
  }
}

// 任意战斗场景里摆放：
// 1) 地面/墙（origin 0,0，左上对齐格子）
const spec = getBlockTextureSpec('wall_stone');
this.add
  .image(col * 32, row * 32, 'wall_stone')
  .setOrigin(spec.origin[0], spec.origin[1])
  .setDepth(1);

// 2) 角色（origin 0.5,0.5，中心对齐）；key 是严格字面量类型
const facing = facingFromAngle(Phaser.Math.Angle.Between(player.x, player.y, aimX, aimY));
const key = playerTextureKey(facing, isMoving); // 返回如 'player_e_walk' 的具体字面量联合
const playerSprite = this.add.image(x, y, playerTextureKey('s')).setOrigin(0.5, 0.5);
playerSprite.setTexture(key).setDepth(10);

// 3) 容器开箱只换状态 key，尺寸/占地不变
const crate = this.add.image(x, y, 'crate_wood').setOrigin(0, 0);
crate.setTexture('crate_wood_open');

// 4) 品质双编码图标（安全构造字面量 key）
const tier = QUALITY_TIERS[2]; // 稀有 rare，cyan + 3 条
if (tier !== undefined) {
  const badgeKey: BlockTextureKey = `quality_badge_${tier.level}`;
  this.add.image(iconX, iconY, badgeKey).setOrigin(0.5, 0.5);
}
```

其他常用导出：

- `enemyTextureKey('elite', 'w', true)` → `'enemy_elite_w_walk'`；`enemyAliasKey('guard')` → `'enemy_guard'`；`playerTextureKey('n', true)` → `'player_n_walk'`。
- `facingFromAngle(rad)` / `facingFromVector(dx, dy)`：把弧度/屏幕方向向量吸附到最近四朝向（0 rad = 东，+π/2 = 南；`(0,0)` 向量回退 `'s'`）。
- `renderBlockTexture(key)`：纯 Node 像素生成，每次返回**全新** `PixelBuffer`（不会被调用方改坏共享像素），供离线工具或自定义绘制使用。
- `listBlockTexturesByGroup(group)` / `BLOCK_TEXTURE_SPECS` / `BLOCK_TEXTURE_SUMMARY`：遍历元数据（`width`、`height`、`origin`、`footprint`、`tags`、`aliasOf`）。
- 自定义新贴图：用 `PixelBuffer`（`fillRect`、`drawBlock` 见 `src/gfx/art/shared.ts`、`line`、`fillPolygon`、`blit` 等）在 `catalog.ts` 对应组的数组里登记 `{ key, width, height, group, origin, description, draw }`，不要绕过 `PALETTE` 写裸 hex。

## 8. 测试、离线预览与样张提交说明

### 8.1 验证命令

```bash
npm run typecheck     # tsc 严格检查（含 tests/gfx 与 Phaser.Scene 结构兼容性断言）
npm test              # Vitest（node 环境，不加载 Phaser 运行时）
npm run lint          # oxlint
```

`tests/gfx/` 覆盖：catalog/alias key 唯一性与命名规范、全部 95 项尺寸与 `draw()` 一致性、非空像素与透明像素检查、全像素 RGB 属于 16 色锁定板、别名像素与目标一致、未知 key 抛错、品质徽章竖条数 = 品质等级（颜色 + 数量双编码）、四朝向与角度吸附、fake TextureManager 下 `createBlockTextures` 首次全建/二次全跳过/部分预注册只补缺/null 竞态分支与 NEAREST 过滤、纯 Node PNG 编码器签名与尺寸、以及 `src/gfx` 不依赖 Phaser 运行时或 `node:*` 模块的守护（保证单文件浏览器包不会混入 `zlib`）。

### 8.2 样张生成（纯 Node，无浏览器、无第三方图片库）

```bash
node src/art/build-previews.ts
```

要求支持 TypeScript 类型擦除直接运行的 Node（本仓库环境 Node v24 实测可用；脚本内部用 `.ts` 后缀互相 import，并使用 `node:zlib` 的 `deflateSync` 自行编码 RGBA PNG）。输出目录 `src/art/preview/`：

| 文件                | 尺寸           | 内容与用途                                                                                                                                                          | 参考体积 |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `contact-sheet.png` | 1402×1791      | 全部 **90 张具体贴图** 2× 最近邻放大、按组分行、下方标注精确纹理 key，底部列 16 色色板。评审与美术自查主图。                                                        | ≈ 52 KiB |
| `mock-scene.png`    | 1536×960（2×） | 24×15 格（原生 768×480）实战小场景：草地/土路、石/金属墙建筑、木箱/工具柜/保险箱/尸体、三类敌人与玩家、拾取物、弹孔/火光/曳光、撤离信标与品质条。展示真实组合观感。 | ≈ 58 KiB |
| `mock-scene@1x.png` | 768×480（1×）  | 上者的原生像素尺寸版本，适合逐像素检查描边、光源与平铺接缝。                                                                                                        | ≈ 33 KiB |

- **样张确定性**：像素生成全部走固定 seed 的 `createRng`，无 `Date` / `Math.random`；已用脚本核对磁盘 PNG 解码后的像素与当前生成器 **0 像素差异**。重新生成即可保持可复现。
- **适合提交**：三张 PNG 合计约 **143 KiB**（远低于单文件构建预算），不进 `dist/game.html`（游戏代码从不 import `src/art`），保留在仓库内可直接作为评审证据与 M1/M2 场景摆放参照。
- **预览小字体说明**：`src/art/pixelFont.ts` 只是样张标注用的 3×5 位图 ASCII 字体（离线使用），不是游戏 UI 字体；游戏内文字字体策略按 `docs/GDD.md` 与 `polish.md` §1 执行。

## 9. 当前边界与已知事项（交接给 Lead / M1）

- 本任务只写 `src/gfx/**`、`src/art/**`、`tests/gfx/**` 与本文档。现有 M0 场景（`src/scenes/BootScene.ts` / `M0BlockScene.ts`）仍使用工程底座自带的 `Graphics.generateTexture` 占位纹理（画面已可跑通）；M1 接入正式美术时，在 `BootScene.create()` 调一次 `createBlockTextures(this)` 并按 §7 替换引用 key 即可，本模块 API 不需要再改。
- 贴图全部为固定 4 朝向 × 2 状态（待机/迈步）帧，不是精灵图图集；需要走路动画时场景层按 ~6–8 fps 在 `player_${dir}` 与 `player_${dir}_walk` 之间切换 `setTexture` 即可，无需额外插件。
- 枪口火光 4 帧（`muzzle_flash_1..4`）与命中火花 3 帧（`hit_spark_1..3`）按序号播放后隐藏，建议每帧停留 20–35ms；`crosshair_hit` 在命中后覆盖显示 80–120ms。
