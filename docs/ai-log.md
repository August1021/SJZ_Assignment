# AI Agent 开发记录

> 作业要求"通过 AI Agent 编写游戏"，本文件是过程证据。每次用 AI Agent 完成一项工作，就追加一条记录。
> 建议同时保留：关键对话截图或导出、人工修改的 diff。

## 记录模板

```
### YYYY-MM-DD ｜ 标题

- 使用工具/模型：
- 需求（输入 AI 的原话）：
- AI 产出：
- 人工修改：无 / 说明改了什么、为什么
- 验证方式：单元测试 / 浏览器试玩 / 截图
- 相关提交：
```

---

### 2026-12-02 ｜ 项目立项与技术选型

- 使用工具/模型：Claude Code（Claude Opus 5.5，multi-agent workflow：4 个并行研究员 + 1 个评审）
- 需求：为一个 2D 俯视角"搜打撤"课程作业游戏确定技术实现路径与游戏规则，产出起始开发文档。
- AI 产出：
  - `docs/DEVELOPMENT.md` v0.1：技术栈（Phaser 4.2.1 + TypeScript + Vite + Vitest + GitHub Pages）、目录结构、核心循环、操作表、局内规则、里程碑 M0–M6。
  - 并行调研：技术版本兼容性核查、系统数值设计、手感与素材管线、13 周排期与协作流程。
- 人工修改：小组确认截止日期约 2027-03-02，明确"打磨优先"，据此把里程碑从 6 个细化为按周排期。
- 验证方式：`npm view` 核实依赖版本；文档评审。
- 相关提交：`docs: 添加起始开发文档与 AI 开发日志`

---

### 2026-12-30 ｜ 开发执行计划与并行协作方案

- 使用工具/模型：DeepSeek Harness AI Agent（Lead；规划阶段，尚未启用子智能体）
- 需求（用户原话）：之后所有操作必须可追踪、可提交 GitHub；游戏采用 Minecraft 方块风格，无需任何外部依赖打开即玩，按全部文档开发；先拟定开发计划，再用子智能体集群开发，并告知需要开通的并发数。
- AI 产出：
  - `docs/plans/2026-12-30-development-plan.md` v1.0：执行口径、M0–M5 + 发布门、并发与角色槽位、追踪/提交规范、测试和风险。
  - `README.md`：增加开发执行计划入口与新一轮硬约束说明。
- 人工修改：无；新增的方块风格、离线单文件、可追踪交付约束来自用户。
- 验证方式：结合前序全量文档阅读交叉检查；`git diff` 与链接/路径核对；本阶段不改代码、不运行游戏测试。
- 相关提交：`docs: 添加开发执行计划与协作规范`（本次提交，见 `git log`）。

---

### 2026-12-30 ｜ M0 工程、方块美术与离线验收

- 使用工具/模型：DeepSeek Harness 子智能体集群（platform、art/art2、qa2、api-notes/Lead；core-rules、core-inventory、world、audio 同步启动的 M1 任务不包含在本 M0 提交中）
- 需求：按执行计划完成 M0：精确锁定工具链、建立 Vite+TS+Phaser 工程、单文件离线交付、方块风格程序化美术、E2E/离线验收与独立审查。
- AI 产出：
  - `platform`：package/lock、TS 严格配置、Vite singlefile、M0 方块场景、smoke；因超时由 Lead 中断，Lead 补齐 `tools/{lint,check-offline,clean}.mjs`、tests、CI 和收口。
  - `art` → `art2`：`src/gfx/**` 90 张程序化方块纹理 + 5 别名、`src/gfx/createBlockTextures.ts`、预览生成器与样张、`docs/art-direction.md`、`tests/gfx/**`（27 tests）；art 被 503 中断后由 art2 续完。
  - `qa2`：`playwright.config.ts`、`e2e/m0-offline.spec.ts`（2 条）、`tools/run-e2e.mjs`、`docs/evidence/m0/report.md`、`docs/evidence/reviews/m0.md` 与 logs/截图；qa 原实例被 503 中断后重启。
  - Lead：`docs/GDD.md`、`docs/notes/phaser4-api-notes.md`、CI workflow 草稿（保留本地，待 workflow scope）、README 更新与提交。
- 人工修改/Lead 修正：将 platform 未落盘的 lint/test 工具补齐；修复 check-offline 对 Phaser 运行时 canvas 的错误静态假设为检查挂载点；统一 Prettier；QA 的 P1-1/P1-2 修复（CI 加 E2E、prettier ignore 目录写法）已做在本地 workflow/tools 中。
- 验证方式：
  - `npm run typecheck` ✅；`npm run lint` ✅（0 warning/0 error）
  - M0 定向单测 35/35 ✅（m0-config 8 + gfx 27）
  - `npm run build` ✅ → `dist/game.html` 1,387,227 bytes
  - `npm run check:offline`、`npm run smoke`、`npm run e2e`（2 passed）✅
  - 后续 M1 core/map 引入后全量 `npm test` 213/213 通过（此数值属于后续任务状态，不在 M0 提交内）
- 屏障/例外：GitHub OAuth token 没有 `workflow` scope，推送含 CI workflow 的提交被 GitHub 拒绝；已从 M0 提交撤回 workflow 并推送其余 76 个文件到 `feat/m0-foundation`，CI 文件留在本地待授权后补交。
- 相关提交：`2dffb6e feat(m0): 建立离线单文件工程与方块美术基线`（分支 `feat/m0-foundation`，PR #2）。

---
