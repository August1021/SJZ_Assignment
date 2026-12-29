# Credits / 原创性声明

## 项目

**SJZ**（正式中文名待定）— 2D 俯视角「搜刮—战斗—撤离」网页游戏。
来源：本仓库 `August1021/SJZ_Assignment`，2026-12-30 的 v1.0.0。

- 设计、规则、数值、地图、界面、文案：本项目原创。
- 代码：由 Lead 与 DeepSeek Harness 子智能体（core-inventory、core-rules、world、audio、simulation、scene2、frontend2、reviewer1 等）协作，Lead 审查、集成、测试；过程见 [docs/ai-log.md](docs/ai-log.md)。
- 美术：全部为运行时/构建期的程序化像素绘制（`src/gfx/**`），90 张纹理 + 5 个别名，使用 32px 网格与 16 色色板；没有使用任何第三方图像素材。
- 音效：全部由 Web Audio 振荡器/噪声/包络本地合成（`src/audio/SoundFX.ts`）；没有音频文件或第三方采样。
- 字体：系统中文字体/等宽字体栈；没有打包或外链字体。
- 地图/名称/物品/敌人命名：本项目原创；不使用任何现有游戏的名称、Logo、官方贴图或音效。
- 视觉语言：原创的方块/体素感 2D 俯视美术，色板与命名规范见 [docs/art-direction.md](docs/art-direction.md)、[docs/originality.md](docs/originality.md)。

## 运行依赖

游戏运行不需要安装、联网或任何外部服务：最终交付是自包含的 `dist/game.html`，Phaser 代码已内联。

| 组件                         | 版本  | 用途              | 许可 |
| ---------------------------- | ----- | ----------------- | ---- |
| [Phaser](https://phaser.io/) | 4.2.1 | 2D 渲染/场景/输入 | MIT  |

## 开发依赖（不进入运行时逻辑）

| 组件                          | 版本    | 用途                    |
| ----------------------------- | ------- | ----------------------- |
| TypeScript                    | 7.0.2   | 严格类型检查            |
| Vite                          | 8.4.1   | 开发服务器与生产构建    |
| vite-plugin-singlefile        | 2.3.4   | 单文件内联              |
| Vitest / @vitest/coverage-v8  | 5.1.2   | 单元与集成测试 / 覆盖率 |
| Playwright (@playwright/test) | 1.65.2  | file:// E2E 与 smoke    |
| oxlint                        | 1.96.0  | Lint                    |
| Prettier                      | 3.10.1  | 格式化                  |
| @types/node                   | 22.20.7 | Node 类型               |

各依赖按其各自的开源许可分发；本仓库不重新分发第三方素材。

## 证据与致谢

- 项目执行计划、GDD、技术调研与美术规范见 `docs/`。
- M0/M1 验收、独立审查、AI 开发日志与截图见 `docs/evidence/` 与 `docs/ai-log.md`。
- 感谢所有参与协作的子智能体与审查者；所有改动均由 Lead 唯一写入 Git，并保留可追溯提交。
