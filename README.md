# SJZ（开发代号）

一个 2D 俯视角、单机「搜刮—战斗—撤离」浏览器游戏。原创方块/体素观感美术，最终产物是**单个离线 HTML，双击即玩、运行期零外部依赖**。

> 正式中文名待定；新的用户可见文案统一使用代号 `SJZ`。仅借鉴方块视觉语言，不使用任何现有游戏的名称、素材或音效。

## 当前状态：M0 工程与离线骨架

- 技术栈：Phaser 4.2.1 + TypeScript 7.0.2 + Vite 8.4.1 + Vitest 5.1.2（精确锁定，无 `^`）。
- `npm run build` 产出 **`dist/game.html`**：脚本/样式/贴图/字体全部内联，`file://` 打开即可运行。
- M0 场景：30×20 方块地图、程序化草/土/石/金属/木箱/墙体、玩家方块 WASD 移动、离线探针（后续 M1 会替换为完整搜打撤玩法）。
- 方块美术库：90 张具体纹理 + 5 别名，全部程序生成；文档与样张见 [`docs/art-direction.md`](docs/art-direction.md) 与 `src/art/preview/`。
- M0 门禁：typecheck / lint / 110+ 单元与纹理测试 / 生产构建 / 静态离线检查 / `file://` 真机 Chrome smoke / Playwright E2E 均有脚本。

## 快速开始

环境：Node `^22.12.0 || ^24.0.0 || >=26.0.0`（本机验证 Node 24.24.0；CI 用 22.22.2），npm 10+。

```bash
npm ci             # 按 lockfile 安装（依赖需要联网，运行时不需要）
npm run dev        # 本地开发（Vite）
npm run build      # typecheck + 产出 dist/game.html 单文件
npm test           # Vitest 纯逻辑 / 美术 / 音频等测试
npm run e2e        # Playwright 离线 file:// E2E
npm run smoke      # 真机 Chrome file:// 冒烟 + 截图
npm run verify     # typecheck + lint + format:check + test + build + check:offline
npm run verify:full # verify + e2e + smoke
```

离线试玩：直接双击 `dist/game.html`（首次需先 `npm run build`），或用任意静态服务器。`dist/` 是构建产物，不提交仓库。

## 操作（M0 场景）

- `WASD` / 方向键：移动方块；`R`：复位（**M1 起 `R` 将改为换弹**，见 GDD 操作表）。
- M1 完整操作：WASD 移动、鼠标瞄准/射击、R 换弹、Shift 冲刺、E 交互、Tab 背包、1/2 切枪、3/4 医疗/投掷物。

## 文档

- [开发执行计划](docs/plans/2026-12-30-development-plan.md)：方块风格与离线单文件约束、里程碑、并发协作与追踪流程
- [GDD](docs/GDD.md)：当前设计基线、规则、数值与 MUST/SHOULD/CUT
- [开发文档 v0.1](docs/DEVELOPMENT.md)：技术路线、原始规则、M0–M6 里程碑
- [美术规范](docs/art-direction.md)：16 色色板、32px 网格、key 命名、原创性红线
- [Phaser 4.2 API 速查](docs/notes/phaser4-api-notes.md)：v4 签名与踩坑
- [AI 开发记录](docs/ai-log.md)：过程证据（含本轮模型/任务/提交）
- [技术核查](docs/research/tech.md) · [打磨调研](docs/research/polish.md) · [13 周排期](docs/research/schedule.md)（调研原文，部分结论已被执行计划/用户新约束覆盖）

> 修改规则：所有改动必须可通过 `git diff` 追踪；子智能体只写指定范围，由 Lead 统一审查、测试、commit、push。每个任务在 AI 开发日志/证据中留有记录。
