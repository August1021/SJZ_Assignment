# SJZ（开发代号）

一个 2D 俯视角、单机「搜刮—战斗—撤离」浏览器游戏。原创方块/体素观感美术，最终产物是**单个离线 HTML，双击即玩、运行期零外部依赖**。

> 正式中文名待定；新的用户可见文案统一使用代号 `SJZ`。仅借鉴方块视觉语言，不使用任何现有游戏的名称、素材或音效。

## 当前状态：v1.0.0 可玩版本（M0–M5 能力整合验收）

- **从基地到撤离**：基地整备/商店 → 进入封锁区 → 移动射击 → 搜刮容器/拖入背包 → 打敌人 → 8 秒撤离 → 结算入库 → 刷新仍保留存档。
- **世界与内容**：72×48 格主地图（西侧野区 / 中部建筑群 / 东侧核心区）、18 个容器、12 个敌人（游荡者/守卫/精英）、4 个候选撤离点每局随机开放 2–3 个。
- **规则**：6×4 背包 + 2×1 安全箱、五档掉落、护甲减伤/耐久、医疗读条、手雷、换弹与切枪、守卫/听觉/视野锥 FSM、死亡/超时失去背包与初始装备、安全箱保留、可播种随机。
- **局外**：12×8 仓库、整备、买卖、防刷钱、保底基础装、版本化 localStorage 存档与损坏恢复。
- **体验**：DOM 基地/HUD/背包/结算 + Phaser 场景、原创程序化纹理（90 张 + 5 别名）、Web Audio 合成音效、3 步新手引导、暂停/操作说明/静音。
- **交付**：`npm run build` 产出 **`dist/game.html`**（约 1.64 MB），所有脚本/样式/纹理/字体在文件内；`file://` 实测 0 外链、0 console error、0 未捕获异常。

v1.0.0 将 M0–M5 的能力整合为可玩版本：完整局（10 分钟）、三类敌人、全物品/医疗/投掷物、三终局、局外循环、3 步教学、音频与可访问性。M6 optional（第二张地图/特殊撤离点/完整 Boss）本版不做。发布验证、已知限制与残余风险见 [release 报告](docs/evidence/release/report.md) 与 [CHANGELOG](CHANGELOG.md)。

## 快速开始

环境：Node `^22.12.0 || ^24.0.0 || >=26.0.0`（本机验证 Node 24.24.0；CI 目标 22.22.2），npm 10+。

```bash
npm ci              # 按 lockfile 安装（依赖需要联网，游戏运行不需要）
npm run dev         # 本地开发（Vite）
npm run build       # typecheck + 产出 dist/game.html 单文件
npm run e2e         # Playwright：基地→行动→搜刮→撤离→刷新存档 等 3 条
npm run smoke       # 真机 Chrome file:// 冒烟 + 截图（m1-base / raid / inventory）
npm run test        # Vitest：核心规则、模拟、地图、渲染辅助、纹理、音效
npm run coverage    # 覆盖率（核心逻辑 87% lines）
npm run perf        # 8s 主动输入帧时采样（headless Chrome）
npm run verify      # typecheck + oxlint + prettier + test + build + 静态离线检查
npm run verify:full # verify + e2e + smoke
```

离线试玩：双击 `dist/game.html`（先 `npm run build`）。`dist/` 是构建产物，不提交仓库。

## 操作

| 输入 | 功能 |
|---|---|
| `W A S D` | 移动（八方向） |
| 鼠标移动 / 左键 | 瞄准 / 射击 |
| `R` | 换弹 |
| `Shift` | 冲刺，消耗体力 |
| `E` | 搜刮容器（按住）；在开放撤离区内按一下开始 8 秒读条 |
| `Tab` | 打开/关闭背包、安全箱与容器面板（暂停） |
| `1` / `2` | 主武器 / 手枪 |
| `3` / `4` | 使用医疗品 / 投掷手雷 |
| `Esc` | 暂停/继续 / 操作说明 |
| `跳过`（新手引导） | 关闭引导提示 |

## 文档

- [开发执行计划](docs/plans/2026-12-30-development-plan.md)：方块风格/离线单文件约束、里程碑、并发协作与追踪流程
- [GDD](docs/GDD.md)：当前设计基线、规则、数值与 MUST/SHOULD/CUT
- [开发文档 v0.1](docs/DEVELOPMENT.md)：最初技术路线、原始规则、M0–M6 里程碑
- [美术规范](docs/art-direction.md)：16 色色板、32px 网格、key 命名与原创性红线
- [Phaser 4.2 API 速查](docs/notes/phaser4-api-notes.md)：v4 签名与踩坑
- [CHANGELOG](CHANGELOG.md) · [CREDITS / 原创性](CREDITS.md) · [原创性说明](docs/originality.md)
- [v1.0.0 发布报告](docs/evidence/release/report.md) · [M1 验收报告](docs/evidence/m1/report.md) · [M1 独立审查](docs/evidence/reviews/m1.md)
- [CI 暂存说明](docs/ops/README.md)：`workflow` scope 受限时的工作流受控副本
- [AI 开发记录](docs/ai-log.md)：过程证据（工具/任务/验证/提交）
- [技术核查](docs/research/tech.md) · [打磨调研](docs/research/polish.md) · [13 周排期](docs/research/schedule.md)（调研原文，部分建议已被执行计划/用户约束覆盖）

> 修改规则：所有改动必须可通过 `git diff` 追踪；子智能体只写指定范围，由 Lead 统一审查、测试、commit、push。每个任务在 AI 开发日志/证据中留有记录。
