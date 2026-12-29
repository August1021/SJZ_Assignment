# SJZ（开发代号）

一个 2D 俯视角、单机「搜刮—战斗—撤离」浏览器游戏。原创方块/体素观感美术，最终产物是**单个离线 HTML，双击即玩、运行期零外部依赖**。

> 正式中文名待定；新的用户可见文案统一使用代号 `SJZ`。仅借鉴方块视觉语言，不使用任何现有游戏的名称、素材或音效。

## 当前状态：v1.1.0 内容扩展版

- **五张随机地图**：雾林营地 D1（40×30，6 敌无精英）/ 断桥补给站 D2（48×34）/ 旧城封锁区 D3（72×48，1 精英）/ 地下泵站 D4（56×42，1 精英）/ 天穹枢纽 D5（72×48，2 精英）。基地顶部直接选图，`settings.selectedMapId` 持久化。
- **每局不背板**：`buildRaidMap(mapId, seed)` 按种子随机出生点（≥3 候选）、敌人种类/位置/巡逻、容器位置与品质、4–5 个撤离候选、门/锁箱/门卡缓存位置；同 `(mapId, seed)` 可复现，且所有关键目标经 BFS 校验可达。
- **难度下调 + 新手保护**：旧敌视距/听距/血量/伤害/护甲/射速下调；开局 60 秒感知宽容（视距 ×0.8、听距 ×0.55，伤害不变）；D1 仅 6 名拾荒者/游荡者，无精英。
- **内容**：69 个物品定义（新增 50）：13 武器、5 弹药、6 护甲、5 医疗、19 纯卖/贵重、6 收藏品（旧城拾遗）、11 枪械配件、2 门卡 + 撬锁片。旧 3 武器与旧 6 张掉落表保留。
- **枪匠**：5 槽（瞄具/枪口/弹匣/握把/枪托）安装/替换/卸下，实时预览伤害、弹匣、散布、射速间隔、换弹、射程、噪音；配件在模拟中生效（含霰弹多弹丸、噪音倍率）；带配件武器/已装配件不可出售，失败会随初始武器一并丢失。
- **门禁探索**：刷卡门（门卡不消耗，查背包+安全箱）；撬锁门/锁箱按住 E 2.4 秒，成功才扣撬锁片，松开/离开/受击中断不扣；`keycache_*` 保底门卡；门会阻挡移动、子弹、LOS、手雷与敌人寻路。
- **收藏图鉴**：收藏品仅在撤离成功（或失败时仍带出安全箱）后记录；基地图鉴显示 `n/6`、已发现详情与未发现来源提示。
- **体验与交付**：2D 俯视角、32px 原创方块风、110 张实体程序化纹理 + 5 别名、Web Audio 合成音效、单文件离线 `dist/game.html`（约 1.72 MB，gzip 460 KB），`file://` 0 外链 / 0 console.error。

v1.1.0 的完整验证、偏差与已知限制见 [v1.1 验收报告](docs/evidence/v1.1/report.md)；数据/地图/UX 设计见 [v1.1 设计](docs/design/v1.1/README.md)。

## 快速开始

环境：Node `^22.12.0 || ^24.0.0 || >=26.0.0`（本机验证 Node 24.24.0；CI 目标 22.22.2），npm 10+。

```bash
npm ci              # 按 lockfile 安装（依赖需要联网，游戏运行不需要）
npm run dev         # 本地开发（Vite）
npm run build       # typecheck + 产出 dist/game.html 单文件
npm run e2e         # Playwright：旧流程 3 条 + v1.1 选图/枪匠/门禁/收藏 4 条，共 7 条
npm run smoke       # 真机 Chrome file:// 冒烟 + 截图（m1-base / raid / inventory）
npm run test        # Vitest：27 files / 336 tests（核心规则、v1.1 数据/地图/门锁/配件、模拟、纹理、音效）
npm run coverage    # 覆盖率（core 96.65% lines / data 92.54% / sim 88.28%；全仓 72.24%）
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
| `E` | 交互：搜刮容器（按住）/ 刷门卡（按一下）/ 撬锁（按住 2.4s）/ 在开放撤离区内开始 8 秒读条 |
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
- [v1.1.0 验收报告](docs/evidence/v1.1/report.md) · [v1.1 设计总览](docs/design/v1.1/README.md) · [v1.0.0 发布报告](docs/evidence/release/report.md)
- [M1 验收报告](docs/evidence/m1/report.md) · [M1 独立审查](docs/evidence/reviews/m1.md)
- [CI 暂存说明](docs/ops/README.md)：`workflow` scope 受限时的工作流受控副本
- [AI 开发记录](docs/ai-log.md)：过程证据（工具/任务/验证/提交）
- [技术核查](docs/research/tech.md) · [打磨调研](docs/research/polish.md) · [13 周排期](docs/research/schedule.md)（调研原文，部分建议已被执行计划/用户约束覆盖）

> 修改规则：所有改动必须可通过 `git diff` 追踪；子智能体只写指定范围，由 Lead 统一审查、测试、commit、push。每个任务在 AI 开发日志/证据中留有记录。
