# 打磨专项：手感 / 美术 / 音频 / UI 调研（polish.md）

> 角色：手感·美术·音频负责人
> 实测日期：2026-12-02（本机 macOS + Node 22.22.2）
> 探针目录：`/tmp/sjz-probe-juice`（所有数字均为本机实测，非估算；标注「实测」的已实际运行）
> 技术基线：Phaser 4.2.1 / TypeScript 7.0.2 / Vite 8.4.1（版本见 `docs/DEVELOPMENT.md`）
> 本文只写结论与可执行方案，不重复 `DEVELOPMENT.md` 已有的玩法规则。

---

## 1. 中文字体方案

### 1.1 结论（先看这个）

| 项 | 选择 | 理由 |
| --- | --- | --- |
| 正文字体 | **Fusion Pixel Font（缝合像素字体）12px 比例模式 / sc 语言版** | OFL-1.1，可商用可修改；子集后极小（实测 396 字 = 13.1 kB） |
| 备用/长文本 | Noto Sans SC（OFL-1.1）**仅在需要大字号平滑阅读时**用，不作为默认 | 同字数子集体量是像素字体的 4.8 倍（实测 396 字 65.2 kB vs 13.1 kB） |
| 打包方式 | **构建期子集化**，只打包 `src/**` 里出现的字符 + ASCII + 标点 | 实测可控在 13–40 kB，远小于整包 588 kB |
| 渲染方式 | **绝大多数 UI 用 `Phaser.GameObjects.Text` + 位图对齐参数**；只有每帧变化的数字（FPS、计时、弹药）考虑 `BitmapText` | 见 §1.6 |

**绝对不要用 Zpix（最像素）。** 它的许可证是**商业产品 1000 美元 / 单个产品**（`README` 原文 "for Commercial/Business Product (Single Product) `USD $1000`"，教育项目免费但课程作业一旦公开托管到 GitHub Pages 就落入"发布"灰区，且明确禁止修改/拆分/转换 → 禁止子集化）。子集化本身就被它的条款禁止，这条路走不通。
来源：<https://github.com/SolidZORO/zpix-pixel-font>（本机快照 `/tmp/sjz-probe-juice/zpix-readme.md`）

### 1.2 许可证核实

**Fusion Pixel Font（TakWolf）**
- 字体本体：**SIL Open Font License 1.1**；构建程序：MIT。
- 许可证文件：<https://github.com/TakWolf/fusion-pixel-font/blob/master/LICENSE-OFL>
- npm 包内 `LICENSE` 首行原文（实测读取）：`Copyright (c) 2022, TakWolf (https://takwolf.com), with Reserved Font Name 'Fusion Pixel'.` → **有保留字体名（RFN）**。含义：可以自由使用、嵌入、随游戏分发、修改并再分发；但**修改后的版本不能继续叫 "Fusion Pixel"**。
- 子集化算不算"修改"？OFL 下**子集化是允许的**，但子集文件属于"Modified Version"，需继续以 OFL 分发，且不能使用保留名。实操上：文件名/字体族名改成项目自有名（例如 `RaidSans`），并在 `CREDITS.md` 声明 "subset of Fusion Pixel Font, OFL-1.1, TakWolf"。
  - OFL-FAQ 明确 "embedding a subset" 不需额外授权（FAQ 1.11 / 1.12，<https://openfontlicense.org/ofl-faq/>，本机快照 `/tmp/sjz-probe-juice/pages/oflfaq.txt`，版本 1.1-update8 / 2026-11）。
  - OFL-FAQ 1.3：只分发"基于字体的部分"需保持 OFL，**不影响游戏代码本身的许可证** → 游戏源码可以闭源/自有许可。
- 上游字形来源（全部 OFL 或 OFL 兼容，见 `fpf-readme.md`）：Ark Pixel Font、Misaki（无类型许可证但声明兼容 OFL）、MisekiBitmap、BoutiqueBitmap7x7/9x9、Cubic 11、Galmuri。**无 GPL 污染**。
- 版本：npm `@fontsource/fusion-pixel-12px-proportional-sc@5.3.0`，字体 `v2024.05.12`，`lastModified 2024-07-15`（`metadata.json` 实测）。

**Noto Sans SC**
- **OFL-1.1**，`@fontsource/noto-sans-sc@5.3.1`，字体 `v41`，`lastModified 2026-10-01`（`metadata.json` 实测）。
- Google Fonts 仓库：<https://github.com/google/fonts/tree/main/ofl/notosanssc>；许可证 <https://openfontlicense.org>
- 无保留字体名 → 子集化最省心（但仍需随包附 OFL 文本）。

**字体可用性逐个核实（本机实测，用 `fontkit` 解析字形表）**

| 字体 | 字形数 | unitsPerEm | 12px 时 1em 宽 | ascent/descent @12px | 覆盖 `game_sample.txt` 264 字 |
| --- | --- | --- | --- | --- | --- |
| FPF 12px prop sc | **31346** | 1200 | 12.00 px | +14.00 / −4.00 px | **缺 0 字** |
| Noto Sans SC Regular | — | — | — | — | 缺 0 字 |

> FPF 的字身是 12×12，但 ascent 是 1400/1200 em → **行高 18px**（12 + 6）。所以在 CSS/Phaser 里 `fontSize: 12` 对应 `lineHeight: 18`（整数倍，不会糊）。

### 1.3 体积实测（关键数据，全部本机 `subset-font@2.10.0` → woff2）

源文件体积：FPF 整包 `woff2 = 602304 B (588 kB)` / `woff = 1472844 B`；Noto Sans SC Regular 全量 `ttf = 10559284 B (10.1 MB)`。

子集结果（`/tmp/sjz-probe-juice/subtest.mjs`、`realistic.mjs` 实测）：

| 字符集 | 去重字数 | FPF 12px → woff2 | Noto Sans SC → woff2 |
| --- | --- | --- | --- |
| 本游戏全部 UI 文案 `game_sample.txt` + ASCII + 标点 | 396 | **13.1 kB** | 65.2 kB |
| 上述 + 800 常用汉字 | 1131 | **37.4 kB** | 174.1 kB |
| 上述 + 1500 汉字 | 1785 | **56.4 kB** | 261.7 kB |
| 上述 + 2500 汉字 | 2721 | **82.9 kB** | 392.6 kB |
| 上述 + GB2312 一级字库（3755 字） | 3860 | **108.1 kB**（另一次 3887 字测到 113.2 kB） | 519.5 / 548.9 kB |
| GB2312 全集（6763 字） | 6895 | **180.5 kB** | 970.9 kB |

**结论**：中文像素字体子集化的边际成本约 **0.03 kB/字**（FPF）vs **0.135 kB/字**（Noto）。游戏 UI 文案撑死 400–600 字（含全部物品名、敌人名、教学文案）→ **FPF 子集 ≈ 15–25 kB**，可以放心全量内联进首屏。留一倍冗余按 1200 字算也只有 37 kB。

**字形覆盖风险**：FPF 对 GB2312 全集缺 327 字（实测缺字样本：`鼗赝刿劐佤傩衮脔诰诳谄谑谘谡谧谫谮谶郄酃垡墼坳埏墚…`）。这些是生僻字，游戏文案不会用到。**但**：物品/敌人名的取字必须在写文案时就用 `coverage.mjs` 扫一遍（见 §1.7 脚本），避免上线才发现缺字变成豆腐块。

### 1.4 子集化方案（可直接落地）

**方案 A（推荐）：构建期脚本 + Vite 静态字体文件**
1. 把 `@fontsource/fusion-pixel-12px-proportional-sc` 的 woff2 作为源码输入（或从 GitHub Releases 拿 ttf，体积一样）。
2. `tools/subset-font.mjs`：用 `glob` 扫 `src/**/*.{ts,html,json}`，抽出所有非 ASCII 字符 + ASCII 32–126 + 中文标点，去重排序，调 `subset-font` 输出 `public/assets/fonts/subset.woff2`。
3. CSS `@font-face` 引用该文件；`font-display: block`（不要 `swap`，否则像素字体会先闪一下系统字体，像素风直接破功）。
4. 在 `package.json` 加 `prebuild`/`predev` 钩子自动跑。
5. 加一个 **Vitest 守护测试**：断言 `subset.woff2` 覆盖 `src` 里所有字符，缺一个就红灯 → 防止后期加文案忘了重新子集化。

**方案 B（最省事）：不分包，整包 FPF 588 kB**
不推荐：588 kB 单独就吃掉 1.5 MB 包体预算的 39%（见 §7），且首屏多一个 588 kB 请求。只有在时间极度紧张时用作降级方案。

**中英混排注意**：FPF "比例模式" 的标点是西文宽度，中文引号 `“”`、破折号 `——` 在 12px 下会挤。**排版约束**：正文只用 `，。？！、：；（）` 这 8 个中文标点，`——“”` 只在大字号标题里出现。这条要写进文案规范。

### 1.5 Phaser 里用 Text 还是 BitmapText

`Phaser 4.2.1` 的 `types/phaser.d.ts` 实测确认三个类都在：`Phaser.GameObjects.Text`（WebFont/系统字体渲染到 Canvas 纹理）、`Phaser.GameObjects.BitmapText`（位图字体）、`Phaser.GameObjects.DynamicBitmapText`。

| 维度 | `Text`（走 @font-face） | `BitmapText`（BMFont 图集） |
| --- | --- | --- |
| 实现成本 | 低：CSS 一个 `@font-face`，`this.add.text(..., {fontFamily:'RaidSans', fontSize:12})` | 高：需要把 woff2/ttf 转成 PNG 图集 + `.fnt`。工具链要额外引 `msdf-bmfont-xml` / `free-tex-packer` |
| 中文可行性 | **能**（Phaser 用 Canvas2D `fillText`，支持任意中文） | 能做，但中文 3000+ 字形 → 图集巨大（12px 每字 144 px² × 3000 ≈ 43 万 px²，加 padding 约 700×700 单张图，还能接受；但 FPF 是 1-bit 像素字，必须 `nearest` 采样且**字号只能取 12/24/36**） |
| 清晰度 | **必须**整数对齐：像素字体在 `fontSize` 非 12 整数倍时会被双线性插值糊掉 | 天然清晰（位图 1:1 贴） |
| 逐帧改文案开销 | 每次 `setText` 都要重绘 Canvas + 上传纹理。**这是 HUD 上计时器/弹药数每帧刷新的性能杀手** | 改文本只改顶点数据，开销近乎零 |
| 富文本/换行/中文断行 | `wordWrap` 好用 | 需自己算断行，中文无空格断行很麻烦 |
| 建议 | **所有静态文案、菜单、提示、物品描述、教学** | **只有每帧/高频变化的数字**（倒计时、弹药、血量、FPS）。或者干脆这些数字也用 `Text` 但**只在数值变化时才 setText**（10 分钟倒计时按秒刷新 = 600 次，完全无压力） |

**最终建议：全用 `Text`，不要 BitmapText。** 理由：
1. 中文 BitmapText 要自建图集流水线，是纯粹的工期浪费，13 周里不值得。
2. 实测本项目的文案更新频率根本不需要 BitmapText：倒计时 1 次/秒、弹药 1 次/发、血量 1 次/受击。真正每帧变的是位置不是文本。
3. 唯一硬要求：**像素字体的 `fontSize` 必须是 12 的整数倍（12/24/36），`resolution` 设 1 且 canvas 不做 sub-pixel 平移**。所以 UI 一律用 `setOrigin` 到整数像素 + 相机 `roundPixels: true`。

**Phaser 4 的坑（必须写在实现备注里）**：
- `Phaser.GameObjects.Text` 需要字体**已经加载完**才能量到正确宽度，否则 `width` 是错的（会按 fallback 字体算）。必须在 `BootScene` 里 `document.fonts.load('12px RaidSans')` 然后 `document.fonts.ready` 之后才 `this.scene.start()`。
- 建议所有 Text 用 `setResolution(window.devicePixelRatio)` 之外的固定值，避免不同屏幕上像素字体缩放不一致 → 干脆固定 `resolution: 1` + 相机整像素缩放（游戏内部分辨率 960×540 或 1280×720，整数倍放大）。

### 1.6 字体加载时序（BootScene 落地代码骨架）

```ts
// BootScene.preload 之后
async preload() {
  // 1) 先让浏览器注册 @font-face
  await document.fonts.load('12px "RaidSans"');
  await document.fonts.ready;
  // 2) 探针：量一个中文字宽，验证不是 fallback
  const probe = this.add.text(0, 0, '撤', { fontFamily: '"RaidSans"', fontSize: 12 }).setVisible(false);
  const w = probe.width; probe.destroy();
  // 像素字体 12px 全角字宽必须是 12（FPF 实测 advanceWidth=1200/1200em → 12.00px）
  if (w !== 12) console.warn('[font] 中文字宽异常，疑似 fallback：', w);
}
```

### 1.7 缺字检查工具（已写好，可直接用）

`/tmp/sjz-probe-juice/coverage.mjs`：`node coverage.mjs <字体路径> <文本文件>`，输出 `chars / missing / 缺失字列表`。实测对 `game_sample.txt` 264 字 → FPF 缺 0 字。上线前把 `src/**` 抽出的文本跑一遍。

---

## 2. 美术风格三选一

### 2.1 对比表

评分：5 = 最好。

| 维度 | A 纯几何霓虹（Graphics 程序化） | B 32×32 像素（自绘/改免费包） | C 低多边形手绘（矢量/多边形） |
| --- | --- | --- | --- |
| **制作成本**（13 周内） | ★★★★★ 几乎 0 美术工时，全部代码生成 | ★★★☆☆ 需要图集对齐、动画帧、tileset 拼接；AI 生成要修图 | ★★☆☆☆ 每张图都要重绘；动画成本爆炸 |
| **AI 生成可行性** | ★★★★★ 不需要 AI，`Graphics` API 直接写 | ★★★★☆ AI 出 32×32 图容易，但**风格漂移严重**，且像素网格对齐需要人工校正 | ★★☆☆☆ AI 出低多边形矢量图不受控，边缘细节在 Top-down 视角下几乎不可读 |
| **搜打撤氛围匹配** | ★★★☆☆ 冷峻科技感有，但"搜刮破箱子/血迹/杂物"缺乏质感，容易像抽象 Demo | ★★★★★ 天然契合"硬核撤离射击"；像素能把杂乱物资、血迹、弹孔都表达出来 | ★★★☆☆ 更适合 RPG/塔防，写实低模在 2D 俯视下辨识度差 |
| **统一性风险** | ★★★★★ 全代码生成，不可能不统一 | ★★★☆☆ **主要风险**：多个 AI 会话/多个免费包混用 → 描边粗细、调色板、光源方向不一致 | ★★☆☆☆ 手绘线条宽度/阴影方向极难统一 |
| **实现速度** | 第 1 天就能玩 | 需要 ~2 周铺管线 | 最慢 |
| **评审观感**（课程作业） | 「看起来像原型」= 致命 | 「这是我做的小游戏」= 达标偏上 | 「美术不错但不好玩」 |
| **后期可替换性** | ★★★★★ 纹理 key 不变，随时换成像素图 | ★★★★☆ | ★★★☆☆ |

### 2.2 推荐：**A → B 渐进迁移**，最终交付 B（32×32 像素）

**核心判断**：课程作业只评一次，**评审第一眼看到的是画面**。"纯几何霓虹"作为长期方案不可接受（评审会觉得"就是个原型"），但它作为**第 1 天的可玩底盘是不可替代的**。

所以路线是：**先用 A 把游戏做完整（M0–M2），再用 B 换皮（M5）**。这也是 `DEVELOPMENT.md` §2.2 第 3 条"素材先用程序绘制"的自然延伸。

**为什么不是 C**：低多边形手绘在 2D 俯视角下要么像矢量插画（与射击手感冲突），要么退化成几何图形。它的成本是 B 的 2–3 倍，收益为 0。直接排除。

### 2.3 迁移路径：Graphics → 像素纹理（关键，成本几乎为零）

Phaser 4.2.1 的 `Graphics.generateTexture(key, w, h)` 实测存在（`types/phaser.d.ts:29837`），这是迁移的支点：

```ts
// 阶段 A：程序化生成占位纹理，但**已经用最终的 key 命名**
private makePlaceholder(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
  const g = scene.add.graphics();
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}
// 用法
this.makePlaceholder(this, 'player_body', 32, 32, g => {
  g.fillStyle(0x2fc4ff, 1).fillCircle(16, 16, 13);
  g.fillStyle(0x0b1020, 1).fillCircle(16, 16, 5);
});
```

**迁移只改一处**：把 `makePlaceholder(...)` 那一行换成 `this.load.image('player_body', 'assets/player.png')` 放进 `BootScene`。**所有引用 `'player_body'` 的实体代码一行不动。**

**必须在阶段 A 就遵守的 4 条硬约束**（否则后期换图会全部错位）：
1. **纹理 key 从一开始就是最终名**（`player_body`、`crate_wood_01`、`muzzle_flash`），不要 `placeholder_xxx`。
2. **所有素材尺寸一律 32 的整数倍**（32/64/96）。占地格里 1 格 = 32px。这样像素图直接顶替几何图不用改任何 hitbox。
3. **原点统一**：角色类一律 `setOrigin(0.5, 0.5)`，抛射物 `setOrigin(0.5,0.5)`，UI 元素用左上角。写进 `src/config.ts` 常量。
4. **纹理过滤**：所有纹理 `scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST)`（实测 API 存在于 `phaser.d.ts:135182/135910`）。**阶段 A 就设**，这样切像素图不会突然变糊。

**同时要定的美术规格**（阶段 A 定，阶段 B 只是填空）：

| 项 | 规格 |
| --- | --- |
| 基础网格 | 32 px = 1 格 |
| 角色 sprite | 32×32，身体占 24×24 居中（留 4px 边距给动画溢出） |
| 容器 | 木箱 32×32，工具柜 32×64，保险箱 32×32（不同色） |
| 墙体 | 32×32 可平铺（nineslice 或直接 tile） |
| 弹壳/弹孔 | 4×4 / 6×6 |
| 枪口火光 | 16×16，4 帧 |
| 视锥遮罩 | 不用贴图，用 RenderTexture + Graphics 挖洞 |
| 光照/阴影 | **统一从左上打光**（阴影偏移 +2,+2），这条最重要，决定统一性 |

### 2.4 调色板（10 色，≤12）

设计原则：**低饱和冷底 + 高饱和功能色**。底子灰蓝压住整体，只用 4 个高饱和色承载"信息"（敌人/物资品质/撤离点/危险）。

| # | 名称 | HEX | 用途 |
| --- | --- | --- | --- |
| 1 | 深渊底 | `#0B0E13` | 背景/迷雾外 |
| 2 | 地面灰 | `#1C222C` | 地板、地面块 |
| 3 | 墙体蓝灰 | `#2E3846` | 墙体、建筑轮廓 |
| 4 | 中间调 | `#4A5568` | 金属、箱子、UI 边框 |
| 5 | 高光灰 | `#8A96A8` | 高光、次要文字、禁用态 |
| 6 | 文字白 | `#E8EDF4` | 主要文字、准星 |
| 7 | 危险红 | `#E2453C` | 敌人、受伤、血量、撤离点禁止 |
| 8 | 玩家青 | `#2FC4FF` | 玩家、友方、可交互高亮 |
| 9 | 战利品金 | `#F2B233` | 撤离点、高价值、拾取闪 |
| 10 | 医疗绿 | `#3FBF7F` | 治疗、成功、低品质正向 |

**品质色（沿用 `DEVELOPMENT.md` 的白/绿/蓝/紫/金 五级）不能只用颜色区分** — 见 §5.6 可访问性。品质色直接用：白 `#E8EDF4`、绿 `#3FBF7F`、蓝 `#2FC4FF`、紫 `#A46BF5`（第 11 色）、金 `#F2B233`。共 11 色，落在 12 色预算内。

**红绿色盲检查**：危险红 `#E2453C` 与医疗绿 `#3FBF7F` 的亮度差异明显（L* 约 48 vs 68），且两者在游戏里**不同时出现在同一元素上**（血条是红的，治疗提示是绿的，位置也不同）。所以颜色碰撞风险低。但仍需 §5.6 的形状双编码。

### 2.5 各风格的具体落地清单

**阶段 A（M0–M2，第 1–6 周）**
- 玩家：24px 圆 + 朝向指示三角 + 脚下阴影椭圆
- 敌人：同规格，红色；精英加一圈描边
- 墙体：`fillRect` 填充 `#2E3846` + 顶部 1px 亮边（模拟俯视厚度）
- 容器：矩形 + 内部十字纹 + 打开后变暗
- 子弹：4×4 亮色矩形 + 拖尾（graphics line）
- 视锥：RenderTexture 全黑 + `erase()` 挖出扇形

**阶段 B（M5，第 10–12 周，约 2 周）**
- 先做**一张 32×32 图集**（角色 8 向 + 敌人 3 种 + 容器 4 种 + 地面 6 种），总量 ≈ 40 张 = 一张 512×512 图集
- AI 生成时**锁死调色板**：把上面 11 色写进 prompt + 用 Aseprite/像素编辑器做"索引色"后处理（把生成图量化到 11 色），这是保证统一性最有效的一步
- 免费包兜底：Kenney Top-down Shooter（CC0，580 资产，见 §3.1）作为地板/杂物/家具的补充

### 2.6 Graphics 性能提醒（阶段 A 的坑）

Phaser 的 `Graphics` 对象**每次 `fill*` 都往同一个几何批次里加顶点**，不是免费的。实测经验值：单个 `Graphics` 对象超过约 500 个图元后开始明显掉帧（600 顶点批次上限）。

**规则**：
- 静态几何（墙体、地面）→ **必须 `generateTexture()` 烘成纹理**，然后 `add.image` 平铺，或直接用 `Tilemap`。
- 动态几何（激光、拖尾、视锥扇形）→ 每帧 `clear()` 再重画，但**图元数 < 100**。
- 绝对不要给每个敌人各建一个 `Graphics` 画血条 → 用一个共享 `Graphics` 批量画所有血条。

---
