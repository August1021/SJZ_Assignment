# 原创性与素材来源

v1.0.0 的交付物是 `dist/game.html` 单文件。以下为可复核的来源声明与扫描口径。

## 来源清单

| 类别 | 来源 | 证据 |
|---|---|---|
| 游戏名称/文案 | 本项目原创，使用开发代号 `SJZ`；正式中文名待定 | `index.html`、`src/ui/**`、`docs/GDD.md` |
| 方块纹理与图标 | 运行时程序化像素绘制 | `src/gfx/art/**`、`src/gfx/createBlockTextures.ts`；90 张 key + 5 别名（`tests/gfx/catalog.test.ts`） |
| 地图/场景 | 本项目手写 ASCII 地图 + 程序化拼装 | `src/data/map.ts`、`src/render/**` |
| UI | 本项目 CSS/DOM 设计（16 色色板） | `src/ui/styles.css`、`docs/art-direction.md` |
| 音效 | Web Audio 合成（振荡器/噪声/包络） | `src/audio/SoundFX.ts`、`tests/audio.test.ts` |
| 字体 | 系统字体栈，无外部字体文件 | `src/ui/styles.css` 的 `--font-*` |
| 运行依赖 | Phaser 4.2.1（MIT），已内联进单文件 | `package.json`、`vite.config.ts` |
| 第三方图片/音频文件 | **无** | 仓库无 `*.png/*.jpg/*.mp3/*.ogg` 游戏素材；`src/art/preview/*.png` 仅开发预览样张，不进入运行包 |
| 外链资源 | **无** | `npm run check:offline` + E2E/smoke 的请求监听（只有 `file://` 主文档） |

## 与现有游戏的关系

- 视觉语言受“方块/体素沙盒”类型启发，但贴图、角色、命名、数值、UI 与地图均为本项目重新设计；
- 不使用任何现有游戏的名称、Logo、官方贴图、音效或文本；
- 用户可见文案只使用 `SJZ` 与自有术语（封锁区、游荡者、守卫、精英、铆钉手枪、山岩步枪、蜂鸟冲锋枪、破片罐等）；
- 构建产物中不出现受限品牌名（`tools/check-offline.mjs` 与发布检查可复核）。

## 可复核命令

```bash
# 运行包中不应出现第三方游戏名 / 外链脚本
grep -ci "minecraft" dist/game.html   # 期望 0
npm run check:offline                 # 期望 PASS: no external tag/import references
npm run e2e                           # 请求列表仅 file:// 主文档
```

> 注：文档/注释允许说明“方块风格”的来由；约束针对游戏名称、Logo、官方素材与用户可见品牌。

## AI 参与

代码、数据、文案与美术生成器在 DeepSeek Harness 中由 Lead 与子智能体协作产生，人工修改与验证已记入 `docs/ai-log.md` 与 `docs/evidence/**`。没有从外部素材库抓取或剽窃内容。
