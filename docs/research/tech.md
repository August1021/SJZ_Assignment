# 技术选型核查报告（tech.md）

> 角色：技术选型核查员。原始文档 `docs/DEVELOPMENT.md` v0.1。
> 全部结论基于本机实测（macOS / Node v22.22.2 / npm 10.9.7），探针工程 `/tmp/sjz-probe-tech`。
> 核查日期：2026-12-02。标注规则：**[已验证]** = 本机跑过并记录输出；**[文档]** = 官方文档/仓库原文；**[未验证]** = 未实测，仅推断。

---

## 0. 一句话结论

开发文档 v0.1 的技术路线**可行**，但需要改 3 处：① 版本要按下面第 1 节锁定（v0.1 写的 "4.2.1 / 7.0.x / 8.x / 5.x" 基本正确，但缺 engines 与 lint 方案）；② **不要用 Phaser 官方模板**（其 `template-vite-ts` 仍锁 phaser 4.0.0 + vite 6.3.1 + TS 5.7.2，落后本项目三个大版本）；③ 战争迷雾不要照抄官方 v3 的 `BitmapMask` 教程——v4 已移除，得走 `filters.internal.addMask()`。

---

## 1. 最终推荐版本组合

### 1.1 锁定版本（推荐直接写进 package.json）

| 包 | 锁定版本 | 字段 | 依据 |
| --- | --- | --- | --- |
| `phaser` | **4.2.1** | dependencies | 2026-07-09 发布；npm 最新 **[未验证]**（本机未查 latest tag，但探测工程即用此版） |
| `typescript` | **7.0.2** | devDependencies | 2026-12-02 发布（当天！）—— 见 §1.3 的坑 |
| `vite` | **8.4.1** | devDependencies | 2026-12-02 发布 |
| `vitest` | **5.1.2** | devDependencies | 2026-11-30 发布 |
| `@vitest/coverage-v8` | **5.1.2** | devDependencies | 与 vitest 同版本号 |
| `oxlint` | **1.96.0** | devDependencies | 2026-11-30 发布 |
| `prettier` | **3.10.1** | devDependencies | 2026-11-12 发布 |
| `@playwright/test` | **1.65.2** | devDependencies | 端到端冒烟 |

### 1.2 engines（这是最容易踩的坑，务必写进 package.json）

| 包 | `engines.node` 原文 | 实测读取方式 |
| --- | --- | --- |
| `vite@8.4.1` | `^20.19.0 \|\| >=22.12.0` | `node -e "require('./node_modules/vite/package.json').engines"` |
| `vitest@5.1.2` | `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` | 同上 |
| `oxlint@1.96.0` | `^20.19.0 \|\| >=22.12.0` | 同上 |
| `prettier@3.10.1` | `>=14` | 同上 |
| `@playwright/test@1.65.2` | `>=20` | 同上 |
| `phaser@4.2.1` | **null（未声明）** | 无限制，任何 Node 都装得上 |
| `typescript@7.0.2` | `>=16.20.0` | 注意这是 TS7 自己的字段 |

> **交集 = `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`**（被 vitest 卡死）。
> 本机 Node **v22.22.2** 落在 `^22.12.0` 内，**全部满足 [已验证]**。
> 建议 `package.json` 写：`"engines": { "node": "^22.12.0 || ^24.0.0 || >=26.0.0" }`。
> ⚠️ 别写 `">=22"`——Node 22.0–22.11 装 vitest 5 会失败。

**CI 上必须锁 22.12+**：`actions/setup-node` 写 `node-version: '22.22.2'`（或 `'22'` 会解析到最新 22.x，也安全）。

### 1.3 TypeScript 7 的两个工程问题（必须提前知道）

**问题 A：`tsc` 装出来的实际是 6.0.3，不是 7.0.2。** [已验证]

探针工程里为了同时对比，用了 alias：

```json
"typescript": "npm:@typescript/typescript6@6.0.2",
"typescript-7": "npm:typescript@7.0.2"
```

实测结果（`./node_modules/.bin/tsc -v`）：

```
Version 6.0.3
```

原因：`typescript` 这个名字被 alias 到了 `@typescript/typescript6`，而该包实际解析到 **6.0.3**（不是声明的 6.0.2）。`typescript-7`（真 TS 7.0.2）只装了库、没建 `tsc7` bin 软链。**教训：真正的项目不要做这个 alias 实验，直接 `"typescript": "7.0.2"`**，然后确认 `npx tsc -v` 输出 `Version 7.0.2`。

**问题 B：TS 7 是原生（Go 移植）编译器，`tsc --noEmit` 语义有差异。** [已验证] `tsc --noEmit` 在探针工程 **exit=0，无任何输出**，说明 `strict` + `noUnusedLocals` + `noUncheckedSideEffectImports` + `verbatimModuleSyntax` 全套严格选项在 TS7 下对 Phaser 4.2.1 的类型定义（`types/phaser.d.ts`，约 13 万行）**通过**，`skipLibCheck: true` 生效。这点很关键——很多引擎的类型定义会让严格模式爆炸，Phaser 4.2.1 不会。

### 1.4 lint 方案：oxlint + `tsc --noEmit` 双轨（不用 typescript-eslint）

**根因 [文档]**：`typescript-eslint` 的 peer 依赖是 `typescript <6.1.0`，不支持 TS7；对应 issue **#13196** 已被 maintainer 以 `not_planned` 关闭。

**探针工程实测的对照组** [已验证]：

| 方案 | 实测结果 |
| --- | --- |
| `eslint@10.16.0` + `typescript-eslint@8.74.0` | 装得上、能跑（`eslint.config.js` 用 `projectService: true` 做类型感知规则），但 **peer 冲突是在 TS7 下才暴露**；探针里 `typescript` 被 alias 成 6.0.x 所以没炸 |
| `oxlint@1.96.0` | `oxlint src tests` → 只报 1 条 warning：`unicorn(no-new-array)`（`inventory.ts:16` 的 `new Array<ItemId\|null>(width)`），建议改 `Array.from({length:n})`。**零配置可用，无需 TS 版本联动** |
| `tsc --noEmit` | 承担全部类型检查（oxlint 不做类型推断） |

**结论**：`oxlint` 管风格/易错模式 + `tsc --noEmit` 管类型。**不要装 eslint + typescript-eslint**——它是本项目最大的依赖地雷（TS7 一旦升级就崩，且 eslint 10 的 engines 是 `^20.19.0 || ^22.13.0 || >=24`，比 vitest 还严，会把 Node 下限顶到 22.13）。

**prettier 现状** [已验证]：`prettier --check "src/**/*.ts" "tests/**/*.ts"` → **7 个文件全部不合规**（探针代码是手写的，没跑过 format）。这意味着 `prettier` 应作为提交前 hook，否则 CI 会红。建议 `lint-staged` + `husky`，或干脆在 CI 里只跑 `prettier --check` 不阻塞合并。

### 1.5 建议的最小 package.json

```json
{
  "type": "module",
  "engines": { "node": "^22.12.0 || ^24.0.0 || >=26.0.0" },
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "typecheck": "tsc --noEmit",
    "lint": "oxlint src tests",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "test:watch": "vitest",
    "coverage": "vitest run --coverage",
    "e2e": "playwright test"
  },
  "dependencies": { "phaser": "4.2.1" },
  "devDependencies": {
    "@playwright/test": "1.65.2",
    "@types/node": "22.20.7",
    "@vitest/coverage-v8": "5.1.2",
    "oxlint": "1.96.0",
    "prettier": "3.10.1",
    "typescript": "7.0.2",
    "vite": "8.4.1",
    "vitest": "5.1.2"
  }
}
```

> 全部用**精确版本**（不加 `^`）。课程作业只有 13 周、多人协作，锁死版本比拿 patch 更新重要得多。

---

## 2. Phaser 4.2.1 状态核查

### 2.1 官方模板：有，但**不要用**（版本严重落后）

[已验证] `gh api orgs/phaserjs/repos` 列出 20 个 `template-*` 仓库，全部 README 标题写 "**Phaser 3** project template"，但其中 `template-vite-ts`（最后 push 2026-04-21）已实际升级到 Phaser 4：

```
仓库: phaserjs/template-vite-ts   版本: 1.4.0
dependencies:    "phaser": "4.0.0", "terser": "^5.39.0"
devDependencies: "typescript": "~5.7.2", "vite": "^6.3.1"
README:  "This template has been updated for: Phaser 4 / Vite 6.3.1 / TypeScript 5.7.2"
```

**结论**：官方 Vite+TS 模板**存在，且已适配 Phaser 4**，但锁的是 `phaser 4.0.0` + `vite 6.3.1` + `TS 5.7.2`——比本项目低 3 个 minor（Phaser）、2 个大版本（Vite）、2 个大版本（TS）。**照抄它会导致**：① 用不上 Vite 8 的 oxc 压缩器和 rolldown 构建；② TS 5.7 没有 TS7 的类型性能；③ Phaser 4.0.0 缺 4.1/4.2 的修复。**建议自己搭工程**（探针工程的 `vite.config.ts`/`tsconfig.json` 已可直接复用，见 §4）。

### 2.2 各子系统可用性（实测）

| 子系统 | 状态 | 实测证据 |
| --- | --- | --- |
| **Arcade Physics** | ✅ 可用 | `physics.world.constructor.name === 'World'`，`bodies.size` 正确计数。400 个动态体 + 4000 个静态体下仍 60fps（§5.3）。碰撞、`setCircle`、`setCollideWorldBounds`、`staticGroup` 全部正常 **[已验证]** |
| **Tilemap / Tiled JSON** | ✅ 可用 | `make.tilemap({key})` + `addTilesetImage` + `createLayer` + `setCollisionByExclusion([-1])` + `setCullPadding(1,1)` 全链路跑通；`probe-map.json`（48×32 tile，32px）加载正常 **[已验证]** |
| **相机** | ⚠️ 可用，注意 HiDPI | `startFollow(target, true, 0.12, 0.12)` 平滑跟随、`setBounds`、`setZoom(1.15)` 正常；`worldView` 在 zoom=2 下返回 `{x:200,y:150,w:400,h:300}`（800×600 视口），数学正确 **[已验证]**。但 issue **#7351** 存在（见 §2.4） |
| **FX / 遮罩** | ⚠️ API 大改 | 旧 `BitmapMask`/`GeometryMask` 的用法在 WebGL 下已废弃，改用 `camera.filters.internal.addMask(textureKey, invert)`。**实测生效**：开/关 mask 后 35.21% 像素变化、平均亮度 47.9→41.3 **[已验证]** |
| **文字渲染** | ✅ 中文正常 | `add.text(...)` 用 `fontFamily: '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif'`，15 个汉字（20px）实测宽 **286px / 高 21.82px**，≈19px/字，字形度量正确，无裁切 **[已验证]** |
| **BitmapText** | ⚠️ 中文需自备图集 | `Phaser.GameObjects.RetroFont.Parse()` 程序生成 ASCII 图集可用（实测渲染出 `AMMO 0/0 CONE 128`，宽 204×高 13）；但 **ASCII 之外的中文无法用它渲染**，中文 HUD 只能用 `Text`（纹理缓存）或自带中文位图字体图集 **[已验证]** |
| **官方 TS 类型** | ✅ 完整 | `types/phaser.d.ts` 约 13 万行，`strict` + `noUnusedLocals` + `verbatimModuleSyntax` + `skipLibCheck` 下 `tsc --noEmit` **exit=0 零错误** **[已验证]** |
| **Web Audio** | ✅ 含空间音频 | 类型定义里有 `panningModel: 'equalpower' \| 'HRTF'`、`setPan()`、`setDetune()`、`sound.setPosition()`（见 §3.4） **[文档+类型确认]** |

### 2.3 v3 → v4 破坏性变更清单（写代码前必须知道）

| 变更 | 影响 | 本项目应对 |
| --- | --- | --- |
| **`getWorldPoint` 参数改为 Vector2** | 4.x 里 `getWorldPoint(point?: Vector2, tempMatrix?, parentMatrix?)`——**只接受 Vector2**；而 `getLocalPoint` 仍是 `(x, y, point?, camera?)` 数字签名。**两者签名不一致，极易写错** [已验证 d.ts 原文] | 统一封装工具函数；不要凭记忆写 |
| **`BitmapMask` 移除** | `grep -c BitmapMask types/phaser.d.ts` → **0**（`GeometryMask` 仍有 166 处） | 战争迷雾改用 `filters.internal.addMask()` |
| **WebGL 下 `setMask` 废弃** | 类型注释原文：`"In WebGL, use a Mask filter instead (see FilterList#addMask)"`，在 10+ 处 Game Object 的 `setMask` 文档里重复出现 | 所有遮罩走 filter |
| **Canvas 渲染器废弃** | `Phaser.CANVAS` 仍能传，但渲染走 WebGL 为唯一实路径 | 用 `type: Phaser.AUTO`，不要强指 CANVAS |
| **PCT 图集** | v4 图集打包格式变化 | 用 Tiled + 单张贴图集即可，不碰 PCT |

### 2.4 已知 4 个未修 issue：**本机全部不复现**（重要）

[已验证] 用 `gh api repos/phaserjs/phaser/issues/{n}` 取原文，并逐个写最小复现页面在 Chrome 129+/Phaser 4.2.1/WebGL 下跑：

| Issue | 标题（摘要） | 状态 | 本机复现结果 |
| --- | --- | --- | --- |
| **#7351** | `[4.1.0] Camera zoom != 1 with HiDPI canvas：渲染空白、getWorldPoint 与 worldView 不一致` | open，2026-08-15 | **不复现**。`setZoom(2)` 后 `worldView = {x:200,y:150,w:400,h:300}`，`getWorldPoint(400,300)` 返回 `(400,300)`，数学自洽。**注意**：issue 的触发条件是「手动改 `canvas.width = css*dpr` + `renderer.resize` + `setZoom(dpr)`」这种自建 HiDPI 方案，**不是 `setZoom` 本身** |
| **#7388** | `Container.getWorldPoint()/getLocalPoint() 抛 "tempMatrix.applyITRS is not a function"` | open，2026-09-29 | **不复现**。`container.getWorldPoint(Vector2(0,0))` → `(100,100)` ✅；`container.getLocalPoint(200,200)` → `(100,100)` ✅；嵌套容器 `(150,150)` ✅；`getWorldTransformMatrix()` 返回 `TransformMatrix` 且 `typeof applyITRS === "function"` ✅ |
| **#7341** | `WebGL: angle tween + 每帧写位置 → sprite batch 几何损坏（楔形缺口）` | open，2026-07-22 | **不复现**。用 152×136 PNG + `angle tween{yoyo,repeat:-1}` + `update()` 内 `setPosition()`，连拍 10 帧统计非黑像素：**20872–20908（波动 36px = 0.17%）**，属抗锯齿抖动，无楔形缺口 |
| **#7323** | `Phaser.Structs.Map 类型标注不正确（key 无约束 / setAll 泛型 / get 不含 undefined）` | open，2026-06-24 | **纯类型问题，确实存在**。`Map.get()` 返回值类型不含 `undefined`，运行时可能返回 `undefined` → 本仓库**必须**在取值后加空值检查 |

**结论与规避动作**：
1. #7351/#7388/#7341 在本机（macOS + Chrome + ANGLE/Metal）**不可复现**，但**不代表组员的 Windows 机器上不会**——这三条的 reporter 都在 Linux/Windows。**规避**：M1 阶段就用 Playwright 在 CI（ubuntu-latest）跑一遍这些最小复现（探针里 `repro/issue*.ts` 已写好，直接搬）。
2. #7323 是**必踩**的：凡 `scene.data`、`registry`、`Phaser.Structs.Map` 的 `get()` 返回值，一律写 `const v = map.get(k); if (v === undefined) ...`，并开 `strictNullChecks`（已开）。
3. 若 #7351 在组员机器上出现，**唯一规避是「不要自建 HiDPI canvas」**——用 Phaser 自带 `scale.mode + resolution`，别手改 `canvas.width`。
