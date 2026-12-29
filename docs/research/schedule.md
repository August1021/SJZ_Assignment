我读完了 `docs/DEVELOPMENT.md`（182 行，v0.1），并在 `/tmp/sjz-probe-producer/` 里实际试装了工具链、跑通了「TS 类型检查 + Vitest + Vite 构建」，也查证了几个会直接改排期节奏的事实。项目文件我一行没动。

---

# 0. 先摆事实：这 4 条已实测/查证，直接影响排期

| # | 事实 | 证据 | 对排期的影响 |
|---|---|---|---|
| F1 | **TypeScript 7 与 typescript-eslint 不兼容**，`npm i` 直接 ERESOLVE 失败 | 实测：`typescript-eslint@8.74.0` 的 peer 是 `typescript >=4.8.4 <6.1.0`；`typescript@7.0.2` 被排除 → [issue #13196](https://github.com/typescript-eslint/typescript-eslint/issues/13196) 已被 **closed as not_planned**；同 #12720 / #12518 同样 not_planned | 必须在 W01 定死 Lint 方案，否则第 2 周 AI 生成的代码就没有静态检查兜底 |
| F2 | **可行替代方案已实测通过**：`oxlint@1.96.0`（Rust，无需 TS 类型）+ `tsc --noEmit`（TS 7.0.2）双轨 | 实测：`oxlint` 0.3s 扫完 `src/ tests/`，能抓到 `no-new` 等规则；`tsc -p tsconfig.json --noEmit` 用 7.0.2 检查 Phaser 4.2.1 代码 **退出码 0** | W01 直接照做，不用纠结 |
| F3 | **Phaser 4.2.1 + TS 7.0.2 类型是干净的**，但 v4 与 v3 差异巨大，AI 会系统性写错 | 实测：`getWorldPoint(5,5)` 在 v4 要求 `Vector2`（TS2345），v3 教程里是数字；[v3→v4 迁移技能文档](https://github.com/phaserjs/phaser/blob/master/skills/v3-to-v4-migration/SKILL.md) 列出 `BitmapMask`/`GeometryMask`/preFX-postFX/`Mesh`/`Plane`/`Phaser.Point` 全部移除或改型；**Canvas 渲染器在 v4 已废弃** | 战争迷雾/视野遮罩方案必须在 W02 做 spike 验证，这是最大的单点技术风险 |
| F4 | Phaser 4 有 **4 个已开的渲染层 bug** 正好命中我们的需求 | [#7351](https://github.com/phaserjs/phaser/issues/7351) HiDPI+zoom 画面全白、[#7388](https://github.com/phaserjs/phaser/issues/7388) `Container.getWorldPoint` 抛异常、[#7341](https://github.com/phaserjs/phaser/issues/7341) 角度补间导致 sprite 批渲染错乱、[#7323](https://github.com/phaserjs/phaser/issues/7323) `Container.addMask` 在 WebGL 下 FPS 骤降 | 排期里必须留「技术债/绕坑清扫」时段，不能排满 |

其它核实到的具体数字（可直接写进文档）：

- **工具链版本全对得上**：`vite@8.4.1` 要求 Node `^20.19||>=22.12`；`vitest@5.1.2` 要求 `^22.12||^24||>=26`；`eslint@10.16.0` 要求 `^20.19||^22.13||>=24`；`lint-staged@17.6.3` 要求 `>=22.22.1` —— 本机 **22.22.2 刚好过线**，别再降级 Node。
- **构建体积实测**：Vite 8.4.1（内部已换 rolldown 1.3.4）打包 Phaser 全量 → `1,368 kB / gzip 357 kB`，构建 210ms。可接受，但会在 CI 里触发 >500kB 警告，需要顺手拆 chunk。
- **GitHub Actions 当前大版本**（查 API latest）：`checkout@v7.0.1`、`setup-node@v7.2.0`、`configure-pages@v6.0.0`、`upload-pages-artifact@v5.0.0`、`deploy-pages@v5.0.1`、`upload-artifact@v7.0.2`。
- **Pages 限制**（官方文档）：单站 ≤1 GB、软带宽 100 GB/月、构建 10 分钟超时、GitHub Actions 工作流发布**不受**10 次/小时限制；public 仓库 Actions 标准 runner **免费**。
- **仓库必须设 public**：GitHub Free 的「required PR reviewers / protected branches」只在 **public 仓库**免费；private 仓库要 Pro。作业本来就要公开源码，直接 public。
- **Claude Code 会话记录默认只留 30 天**（`~/.claude/projects/`，`cleanupPeriodDays` 可调）→ **AI 过程证据必须每周导出，不能等最后**。这是最容易翻车的一条。
- **春节推算**：2027 年除夕 = **2 月 5 日（周五）**，正月初一 = **2 月 6 日（周六）**。国务院 2027 年放假通知截至今天（2026-12-02）尚未发布，按 2024 年修订的《全国年节及纪念日放假办法》（春节法定 4 天 + 调休，通常 8 天）推算，**按 2/5–2/12 黑障、2/13 复工**排。W01 时必须去官网核一次，若变成 2/6–2/13，排期只需平移 1 天，不影响结构。
- **另一个比春节更大的坑：期末周**。国内高校期末一般 12 月下旬–1 月上旬，这正好压在垂直切片的收口期（W04–W05）。这是我下面容量模型里最主要的一次降速。

---

# 1. 排期总表（13 个完整周，周三开工 → 次周二收口）

今天是周三，所以按 **周三→次周二** 切周，正好 13 个整周，一天不浪费。每个 Sprint 在**周二晚 20:00 演示当前可玩包、复盘、选下周任务**，周三开新 Sprint。

| 周 | 起止（周三–周二） | 主题 | 阶段 | 门禁（Gate） |
|---|---|---|---|---|
| W01 | 12/02–12/08 | **S0 立项冻结 + 脚手架** | A 地基 | **G0**：Pages 链接能玩到"一个会动的小方块" |
| W02 | 12/09–12/15 | **S1 能动能打 + 技术 spike** | A 地基 | G1：3 个 v4 spike 有结论，坑清单落文档 |
| W03 | 12/16–12/22 | **S2 搜刮 + 网格背包** | B 垂直切片 | — |
| W04 | 12/23–12/29 | **S3 撤离/结算/存档 + 敌人 FSM v1** | B 垂直切片（期末周，降速 50%） | — |
| W05 | 12/30–01/05 | **S4 VS 收口 + 内部试玩 R1** | B 垂直切片 | **G2 垂直切片通过**（含元旦） |
| W06 | 01/06–01/12 | **S5 敌人 AI 深化 + 战争迷雾 + 听觉** | C 深度 | G3：一局能被 AI 打死，死亡丢物资 |
| W07 | 01/13–01/19 | **S6 局外循环（仓库/整备/商人/保底）** | C 深度 | G4：刷新存档在，能买装备再进图 |
| W08 | 01/20–01/26 | **S7 地图与内容量产 + 性能预算** | C 深度 | — |
| W09 | 01/27–02/02 | **S8 功能完备 + 外测 R2 + 性能审计** | C 深度 | **G5 功能冻结（feature freeze）** |
| W10 | 02/03–02/09 | **春节前收口 + 黑障**（2/3–2/4 工作日，2/5 起放假） | D 收敛 | 只许打 tag，不加功能 |
| W11 | 02/10–02/16 | **复工缓冲 + 反馈分诊 + 修复**（2/13 起可用） | D 收敛 | **G6 内容冻结（content freeze）** 2/16 23:59 |
| W12 | 02/17–02/23 | **内测 R3 + bug 清零 + 兼容矩阵** | E 交付 | G7：p0/p1 bug = 0 |
| W13 | 02/24–03/02 | **提交准备 + 终审 + 提交** | E 交付 | G8：**3/01 完成提交**（留 1 天缓冲） |

**给主 Agent 的合并建议**：原文档第 4 节的 M0–M6 保留名字但重挂日期，新增 M7（RC）与 M8（提交），并把「M6 可选」降级为 **stretch，只在 W08 结束前 P0/P1 全清且剩余容量 >20% 时才做**。

---

# 2. 分期细化：目标 / 交付物 / 验收标准

### A 阶段：地基（W01–W02）

**W01 · S0 立项冻结（最关键的一周，别省）**

目标：把所有"以后会返工"的决策一次性拍死。

交付物：
1. `docs/GDD.md` v1.0，含三栏表：**MUST（必须做）/ SHOULD（有余力做）/ CUT（明确砍掉，写清理由）**。第 6 节 4 个待确认问题全部落定（名称、美术风格、单局时长、截止日）。
2. 原创性审查记录 `docs/originality.md`：游戏名/地图名/物品名/敌人名逐条列出，每条附「检索来源 + 是否撞名」。**全文禁止出现"三角洲/塔科夫/暗区"等字样**，连代码注释和 commit message 都不许。
3. 工程：`npm create @phaserjs/game` 模板或手搭；锁定**精确版本**（`phaser@4.2.1 vite@8.4.1 vitest@5.1.2 typescript@7.0.2`，不加 `^`）；`package.json` 加 `"type": "module"`（我实测不加会报 vite.config.ts 被当 CJS 加载的警告）。
4. CI/部署：`.github/workflows/deploy.yml`（checkout@v7.0.1 / setup-node@v7.2.0 / configure-pages@v6.0.0 / upload-pages-artifact@v5.0.0 / deploy-pages@v5.0.1），`vite.config.ts` 里 `base: './'`。PR 额外跑一个 `build.yml` 产出 dist artifact 供下载预览。
5. Lint 双轨（按 F1/F2）：`oxlint`（`categories: {correctness: error, suspicious: warn}`）+ `tsc --noEmit` 进 CI。**不要装 typescript-eslint**。
6. 治理：Issues 模板 4 个（bug / feature / spike / playtest-feedback）、PR 模板、label 体系、GitHub Projects 看板（字段见 §5）、`CODEOWNERS`。
7. `docs/ai-log/` 目录 + 日志模板（见 §6）、`docs/ops.md`（部署与回滚手册）。
8. 素材规范 `docs/art-direction.md`：调色板 ≤12 色、线宽 2px、禁用外链 CDN 字体（自托管或系统字体栈）、所有图形必须由 `src/gfx/*.ts` 的生成函数产出。

验收（G0，全部满足才算过）：
- `npm ci && npm run build` 在干净 clone 上成功；
- PR 修改 main 必须过 CI 才能合；
- Pages 公网链接可访问，**从校园网和手机热点各打开一次**；
- 新人照 `docs/ops.md` 能在 15 分钟内跑起来。

> 这一周只产出"一个会动的小方块"是正常的。**不要**为了"看起来有进度"提前写玩法——W01 省下的每一小时，会在 W09 变成 3 小时返工。

**W02 · S1 能动能打 + 技术 spike**

目标：角色手感成型 + 把 3 个高风险技术问题提前试错。

三个 spike（每个 4 小时上限，只求结论不求成品）：
- **S-a 战争迷雾 + 视野锥**：对比「RenderTexture 遮罩」「Filter 遮罩」「纯几何扇形绘制」三条路，各测帧率与代码量。已知 [#7323](https://github.com/phaserjs/phaser/issues/7323) `Container.addMask` 在 WebGL 下掉帧明显，必须实测。
- **S-b HiDPI 缩放**：验证 [#7351](https://github.com/phaserjs/phaser/issues/7351)（zoom≠1 且 devicePixelRatio>1 时画面全白）在 4.2.1 是否复现，决定 canvas 用 CSS 缩放还是真实分辨率。
- **S-c 对象池 + 子弹批渲染**：200 颗同屏子弹的实际帧时（目标 p95 帧时 ≤16.7ms）。

交付物：`docs/spike/` 三份结论（结论 + 复现步骤 + 选定方案 + 退路）；`PlayerController`（WASD + 鼠标朝向 + Shift 冲刺体力）；相机跟随 + 死区；墙体碰撞（Arcade static group）；射击 + 换弹 + 子弹池；地图数据格式 `src/data/maps/*.ts`（tile 二维数组 + 实体列表，**不写死坐标**）。

验收（G1）：能打死木桩敌人；连续射击 60 秒无内存增长（DevTools Memory 快照）；`docs/spike/README.md` 里每个方案都有帧率数字。

### B 阶段：垂直切片（W03–W05）

**W03 · S2 搜刮 + 网格背包**（逻辑与 UI 分离的第一场硬仗）

- `src/core/inventory.ts`（纯逻辑，不 import phaser）：6×4 网格、任意尺寸物品、旋转、自动整理、越界/重叠判定、总价值与负重计算。
- `src/data/items.ts` 物品表（白/绿/蓝/紫/金 五档，含尺寸、价值、堆叠上限）、`src/data/lootTables.ts` 掉落表（**带权重 + 保底规则**）。
- `src/core/rng.ts`：mulberry32 之类的**可播种随机数**——这是让掉落测试可复现的前提，必须最先写。
- 容器交互：E 键 + 读条 1–3 秒 + 受击打断 + 搜刮进度条。
- 背包 UI：Tab 打开、拖拽、右键使用、与容器双向拖拽。
- **Vitest 必须覆盖**：背包放置的 8 类边界用例、掉落表 10 万次抽样的频次分布断言（容差 ±5%）。

**W04 · S3 撤离 + 结算 + 存档 + 敌人 FSM v1**（期末周，只承诺 50% 任务量）

- 撤离点（3–4 个，随机开 2–3 个）+ 8 秒读条 + 离开中断。
- 局内 10 分钟倒计时；`ResultScene`（撤离成功/阵亡/超时三种结算）。
- `src/core/save.ts`：`localStorage` + **`version` 字段 + `migrate()`**（第一版就写，后面改结构不痛）。
- 敌人 FSM v1（游荡者）：巡逻 → 警觉 → 交战 → 搜索 → 巡逻，纯逻辑写成 `src/core/ai/fsm.ts` 的状态转移表，可单测。
- **本周承诺砍到 50%**：期末周，只保证 main 随时可玩。

**W05 · S4 VS 收口 + 内部试玩 R1**

见 §3 的 VS 标准。这一周只做"把碎的东西缝成完整一局"，不加新系统。

### C 阶段：深度（W06–W09）

| 周 | 目标 | 关键交付物 | 验收 |
|---|---|---|---|
| **W06** S5 | 敌人体系成型 | 守卫（听枪声调查）、精英（Boss，护甲+高价值掉落）；视野锥 + 听觉半径；敌人射击（带精度惩罚）；枪声传播系统 | 玩家在不知情下会被打死；死亡后除安全箱全丢；FSM 单测覆盖全部状态转移 |
| **W07** S6 | 局外闭环 | `BaseScene` 仓库（网格）/整备/商人（买卖价差）/保底套装；经济单测 | 刷新存档仍在；破产时能领保底装再进图；买卖价差 ≥ 15% 防刷钱 |
| **W08** S7 | 内容与地图 | 主地图三区（外围野区/中部建筑群/核心区）+ **手工设计的掩体与视线阻断**；容器布点；撤离点布点；`?perf=1` 帧时采样器 | 地图可通过 `docs/maps/` 的 JSON 热替换；一局可稳定产出的高价值物品有上限 |
| **W09** S8 | **功能完备 + 外测 R2** | 音效（自生成或 CC0）；新手引导（3 步提示）；数值 v1 全表；性能审计报告 | **G5 功能冻结**：此后只修 bug 不加大功能 |

### D 阶段：收敛（W10–W11）

- **W10（2/3–2/9）**：2/3–2/4 只做「打 tag `v0.9.0` + 写清假期任务清单（可选、不强制）」；2/5 起黑障。**任何人不得承诺假期交付**。
- **W11（2/10–2/16）**：2/13 复工第一天做「环境恢复 + issue 体检 + R2 反馈分诊会（3 小时，全员）」，按 §4 的规则把反馈转成 issue 并排优先级；2/14–2/16 集中修复。**2/16 23:59 G6 内容冻结**：之后只允许「修复类」提交，任何新增内容、新美术、新物品都要 PM 签字且必须有等价删除。

### E 阶段：交付（W12–W13）

- **W12**：内测 R3（对外，含"评审画像"）+ 三大浏览器兼容矩阵 + `p0/p1` 清零。冻结后的改动规则：PR 标题必须以 `fix:` 开头，且 PR 模板里勾选"不影响内容，仅修复"。
- **W13**：最终回归 + 材料整合 + 演示视频剪辑 + **3/01 提交** + 3/02 只做监控不提交（除非发现阻塞级问题）。

**W13 详细日程（建议直接照抄）**：
| 日期 | 事项 |
|---|---|
| 2/24 周三 | 全量手动回归（1 人主跑 + 1 人复核）；冻结 `v1.0.0` 分支 |
| 2/25 周四 | 演示视频录屏（按脚本 5 段），不剪辑 |
| 2/26 周五 | 文档定稿：README / GDD / AI 使用报告 / 试玩报告 / CREDITS |
| 2/27 周六 | 视频剪辑 + 上传；材料清单逐项打勾 |
| 2/28 周日 | **预提交**（把提交物放到指定位置/平台，不点最终提交） |
| 3/01 周一 | 复核预提交物 → 正式提交 |
| 3/02 周二 | 只监控：确认链接可访问、视频可播放 |

---

# 3. 垂直切片（Vertical Slice）：放在 W01–W05，W05 末过门禁

**为什么是 W05 而不是更晚**：VS 的意义是「在还有 60% 时间的时候，证明整条链路能跑通」。如果 W09 才发现"撤离读条和结算界面串不起来"，就只剩 3 周补救。W05 末 = 总工期的 **38%**，是这个项目合理的上限。

**VS 的定义（一个 3 分钟就能玩完的完整闭环）**：
> 玩家从基地出发 → 带手枪和 20 发子弹进图 → 在一间房里搜到 2 个容器 → 遇到 1 个游荡者并交火 → 走到 1 个撤离点读条 8 秒 → 撤离成功，物品进仓库 → 刷新浏览器，东西还在。

**VS 硬标准（G2，8 条全中才算过）**：
1. **公网可玩**：Pages 链接，不是本地 `npm run dev`。"我这儿能跑"不算；
2. 3 分钟闭环**零控制台报错**（`window.onerror` 与 Phaser 事件都挂上，白屏/红色错误一律算不通过）；
3. 帧率 **p95 帧时 ≤ 20ms**（1080p，集显），即打斗时不掉到 50fps 以下；
4. 存档刷新不丢（含版本字段）；
5. 三种结束态都走得通：撤离成功 / 阵亡 / 超时，各有结算界面；
6. **至少 4 名组员各自独立完整玩通 1 局**（旁听不作数）；
7. 所有玩法数值都在 `src/data/*.ts` 里，改数值不需要改逻辑代码；
8. `src/core/` 覆盖率 ≥ 60%（VS 阶段不要求 80%，但背包/伤害/掉落这三个必须先到 80%）。

**VS 期间明确不做**：第二张地图、Boss、投掷物、特殊撤离点、音乐、像素美术、新手引导。这些全部进 W06 之后的 backlog。

---

# 4. 试玩测试计划：3 轮正式 + 每 Sprint 的"组内狗粮"

### 4.1 轮次安排

| 轮 | 时间 | 找谁 | 人数×局数 | 唯一要回答的问题 |
|---|---|---|---|---|
| **R0 狗粮**（非正式） | 每个 Sprint 末（W02 起） | 组员互玩 | 全员 1 局 | 「这周的东西有没有把上一周搞坏」 |
| **R1 内部** | W05 末（1/03–1/05） | 组内 4–6 人 + 2 名非组员同学 | 8 人 × 3 局 | 「完整循环能不能跑通？卡在哪？」 |
| **R2 外测** | W09（1/29–1/31） | 8–12 人，**至少 3 人从没玩过搜打撤品类** | 10 人 × 3 局 | 「好不好玩？新手第一局能不能活明白？」 |
| **R3 内测（评审画像）** | W12（2/19–2/21） | 10–15 人，其中 5 人是「不玩 FPS 的人」（老师/文科同学/家长） | 每人 1–2 局 | 「完全不会玩的人，前 60 秒会不会懵？会不会白屏？」 |

> R3 的重点不是乐趣，是**评审视角**：评审只会打开链接玩 3 分钟。前 60 秒决定印象分。

### 4.2 数据采集：没有后端怎么办

静态站无服务器，所以**遥测必须本地化 + 手动导出**。方案：

1. `src/core/telemetry.ts`：把事件写入 `localStorage` 环形缓冲（保留最近 50 局），事件类型固定 12 种：
   `raid_start / raid_end(reason) / first_enemy_seen / first_shot / player_death(x,y,t,killerType) / container_opened / extract_start / extract_abort / extract_success / item_collected(rarity,value) / error(堆栈) / frame_p95`。
2. 局末结算界面加一个 **[导出诊断数据]** 按钮：把 JSON 复制到剪贴板 + 同时下载 `.json`。测试者把这段粘贴进问卷的最后一个文本框。
3. `?debug=1`：在整张地图缩略图上叠加**死亡热点**（用 Phaser Graphics 画半透明红点，透明度按密度累加）——截图就能直接进报告。
4. `?test=1`：固定随机种子、屏蔽动画、跳过新手引导，供自动化冒烟用。
5. `?perf=1`：屏幕角落常驻 p50/p95 帧时与活动对象数，测试者截图即可。

聚合脚本 `scripts/aggregate-telemetry.mjs`（W06 前写完，别到最后才做）：把收到的所有 JSON 合并成 CSV + 一张汇总表。

### 4.3 要收集的具体指标（每轮都算，做成趋势表）

| 指标 | 定义 | 设计目标 | 不达标意味着 |
|---|---|---|---|
| 局时中位数 | `raid_end - raid_start` | **9–11 分钟** | <7min：内容太少/地图太小；>13min：撤离点太难找 |
| 首次撤离成功率 | 新手第 1 局成功撤离占比 | **25–50%** | >70%：没有风险感；<15%：太难，挫败 |
| 熟练撤离成功率 | 第 3 局及以后 | **55–70%** | — |
| 首次遇敌时间 | `first_enemy_seen - raid_start` | 60–180 秒 | <30s：开局太挤；>4min：开局太闷 |
| 死亡热点 | 死亡坐标核密度（`?debug=1` 截图） | 分布分散，无单一"屠宰场" | 集中在某处 = 该区域设计失败 |
| 每局容器数 | `container_opened` 计数 | 6–12 | <4：搜刮感不足 |
| 背包占用率 | 带出物占用格 / 总格 | 55–80% | <40%：格子太大；>95%：装不下=烦躁 |
| 报错数 | `error` 事件 / 总会话 | **0** | 任何一条都要查 |
| p95 帧时 | `?perf=1` 采样 | ≤16.7ms（60fps） | >25ms 必须优化 |

### 4.4 问卷（每轮同一份，5 分钟填完）

前 6 题 1–5 分李克特 + 3 道开放题：
1. 我知道自己该干什么（目标清晰度）
2. 我死得"服气"（死亡归因合理性）
3. 搜到东西的时候有爽感
4. 撤离读条那 8 秒我紧张了（**这是本类型最核心的情绪指标，单独看**）
5. 操作很跟手
6. 我还想再玩一局
7. 最让你难受的一刻是什么？（必答）
8. 哪个东西你完全没看懂？（必答）
9. 你的浏览器/系统/屏幕尺寸

### 4.5 反馈 → 任务：分诊规则（照这个执行，不要开会吵）

1. **每轮测完 24 小时内**开 60 分钟分诊会，用这条公式打分：`优先分 = 影响人数(1–5) × 严重度(1–5) × 可复现(1/0)`。
2. 硬规则：
   - 被 **≥2 名独立测试者**提到的同一问题 → 自动升为 **P1**；
   - 任何报错/白屏/存不下去 → **P0，当日修**；
   - 只被 1 人提到且属主观偏好 → P3，进 `idea/` 泳道，W09 前不评审；
   - 「需要加一个新系统才能解决」的反馈 → **一律 Won't Fix**（这是范围膨胀的主要入口）。
3. 每条反馈必须写成 issue，模板强制 5 个字段：**复现步骤 / 期望 / 实际 / 证据（截图或 sessionId）/ 影响人数**。缺证据的直接关。
4. **每条 issue 必须能在 1 个 Sprint 内关闭**。估不出 1 Sprint 能做完的，就是该拆或者该砍。
5. 每轮结束更新 `docs/playtest/R{n}.md`：原始数据表 + 三条结论 + 下轮要验证的假设。这份文档是 AI 使用报告里最有说服力的东西。

---

# 5. 小组协作：分支 / PR / 看板 / 节奏

### 5.1 分支与 PR

- **trunk-based**：`main` 永远可运行、永远可部署。功能分支 `feat/<issue号>-<短名>`，寿命 **≤3 天**（挂久了必冲突）。
- `main` 保护（public 仓库免费可得）：禁止直接 push、禁止 force push、要求 PR、要求 1 个 approval、要求 CI 绿。
- PR 规则：
  - **改动 ≤400 行**（AI 批量生成的代码经常上千行 → 拆成"生成"和"接线"两个 PR）；
  - PR 模板 6 项：改了什么 / 为什么 / 怎么验证（命令 + 截图/GIF） / AI 参与度（无/辅助/主体） / 风险与回滚方式 / 对应 issue 号；
  - 评审轮值，**24 小时内必须有人看**（超过 24h 由 PM 指派，避免 PR 挂死）；
  - 涉及 `src/core/` 的 PR 必须有 CODEOWNER 的 approval；涉及 `src/data/` 的由单人维护（防止数值表冲突）。
- 提交信息：Conventional Commits + 中文描述，`feat: 添加撤离点读条`。每 Sprint 末打 tag `sprint-N`，W09 打 `v0.9.0`，W13 打 `v1.0.0`。

### 5.2 Issue 与 GitHub Projects

看板列（带 WIP 限制，防止并行过载）：`Backlog → Ready → In Progress（每人 ≤2）→ Review → Playtest → Done`
字段：`Status / Iteration（每周一档 W01–W13）/ Priority（P0–P3）/ Area（core·ai·map·ui·meta·art·audio·ops·docs）/ Estimate（S=2h M=4h L=8h）/ Owner`
保存视图：`我的本周`（`assignee:@me iteration:@current`）、`阻塞`（`label:blocked`）、`待评审`（`review-requested:@me`）、`Roadmap`（按 milestone 的 timeline 布局）。

内置自动化直接用默认的：issue/PR 关闭 → Status=Done；PR 合并 → Done。

### 5.3 每周节奏（固定不变，别每次重新商量）

| 时间 | 事项 | 时长 |
|---|---|---|
| 周二 20:00 | **Sprint Review**：演示当前 Pages 上的包（不是本地）→ 15 分钟 Retro（只写"继续做/停止做/开始做"各 1 条）→ Planning（从 Ready 里挑，**只承诺 70% 容量**） | 60min |
| 每日 22:00 前 | 群里 3 行打卡：昨天完成 / 今天做 / 卡在哪 | 2min |
| 周四 | PM 只看两件事：CI 是否绿、P0 是否清零 | 15min |
| 周五 | 素材/文档同步：本周 AI 日志导出、截图入库、CHANGELOG 追加 | 20min |

### 5.4 容量模型（把"来不及"提前量化）

假设 6 人 × 每周 10 人时 = **60 人时/周**，13 周名义 780 人时。按实际课程节奏折算：

| 阶段 | 周 | 系数 | 有效人时 |
|---|---|---|---|
| A+B 满速 | W01–W03 | 1.0 | 180 |
| 期末周 | W04–W05 | 0.5 | 60 |
| 寒假远程 | W06–W09 | 0.85 | 204 |
| 春节 | W10 | 0.1 | 6 |
| 复工 | W11 | 0.5 | 30 |
| E 交付 | W12–W13 | 0.9 | 108 |
| **合计** | 13 周 | — | **588 人时** |

用这个数去卡 backlog：**总估点（S=1, M=2, L=4 点）不超过 588 ÷ 4h ≈ 147 个 S 点**，再乘 70% 承诺率 → **实际只排 ~100 个 S 点**。任何新增需求必须从 backlog 里删掉等量的东西（one-in-one-out）。

---

# 6. "通过 AI Agent 编写"的过程证据（这门课的分）

### 6.1 AI 开发日志模板（`docs/ai-log/YYYY-MM-DD.md`，一天一条，别攒）

```markdown
## 2026-12-16 · #42 背包网格放置判定

- **工具/模型**：Claude Code (Opus 5.x) / 会话 ID: <uuid>
- **需求原文**：实现 6×4 网格背包，物品可旋转、自动整理，非法放置返回原因码
- **提示词要点**：附上 src/core/inventory.ts 现有类型；要求纯函数、不 import phaser、先写测试
- **AI 产出**：src/core/inventory.ts (218 行) + tests/inventory.test.ts (9 例)
- **人工修改**：① 越界判定漏了旋转后尺寸互换（左旋后 w/h 要对调）② 自动整理用了 O(n²) 扫描，改成一次排序
- **验证**：vitest 9/9 通过；浏览器实测拖拽 12 次无异常；覆盖率 91%
- **结论**：部分采纳 → 采纳 80%，自己重写 `findPlacement()`
- **用时**：AI 生成 6min / 人工修改 40min
```

必备字段：**日期 / issue 号 / 工具与模型 / 提示词要点 / 产出摘要与行数 / 人工修改点（具体到哪个函数）/ 验证方式 / 采纳结论 / 用时拆分**。
最后两个字段（结论、AI 时间 vs 人工时间）是加分项里的关键——它证明"人是主导，AI 是工具"，而不是"AI 写完就交"。

### 6.2 必须保留的 5 类证据

| 证据 | 怎么留 | 频率 | 归档位置 |
|---|---|---|---|
| **AI 日志** | 上面那个模板 | 每天 | `docs/ai-log/` |
| **原始会话记录** | Claude Code 存 `~/.claude/projects/`，**默认 30 天就删**（`cleanupPeriodDays` 可调大）。每周五导出 `.jsonl` 压缩存一份 | 每周五 | `docs/ai-transcripts/`（脱敏后）或私有云盘 |
| **提示词库** | 按类归档（脚手架/玩法/调试/美术/测试），每条标注效果自评 1–5 分和踩过的坑 | 持续 | `docs/prompts/` |
| **人工修改记录** | 靠 git：AI 生成的 commit 在 trailer 里写 `AI-assisted: yes`，人工修复的写 `fix: 修正AI生成的越界判定`，用 `git log --grep` 就能出统计 | 持续 | git history |
| **截图/录屏** | 每个里程碑 60–90 秒录屏 + 5 张关键截图 | 每门禁 | `docs/screencasts/M*.mp4` |
| **反例**（强烈建议） | 记录 AI 写错并被回滚的方案。例如"AI 按 Phaser 3 写了 BitmapMask，v4 已移除，回滚重写" | 每周至少 1 条 | AI 日志里的 `结论：弃用` |

### 6.3 提交材料清单（W13 逐项打勾）

1. **可玩链接**：GitHub Pages 链接 + **单文件离线版 `game.html`**（用 `vite-plugin-singlefile@2.3.4` 打包，评审双击就能玩，避开校园网/公司网挡 Pages 的风险）；
2. **源码仓库**（public，带完整 git 历史 + 13 个 sprint tag）；
3. **演示视频 3–5 分钟**，脚本化分镜：
   - 0:00–0:20 一句话是什么 + 操作说明
   - 0:20–2:30 完整一局（**必须包含一次"贪还是撤"的犹豫**，这是本类型的高光时刻）
   - 2:30–3:10 局外循环（仓库/整备/商人）
   - 3:10–3:40 AI 使用过程（日志截图、提示词、人工修改对比）
   - 3:40–4:10 试玩数据（撤离成功率/局时/死亡热点图）
   - 4:10–4:30 结论与后续计划
4. **设计文档**：`GDD.md` + 数值表（Excel/CSV 导出）+ 掉落表；
5. **AI 使用报告**（3–5 页）：工具与模型清单、**AI 生成代码占比**（`git log --grep="AI-assisted"` 统计）、典型成功案例 2 个 + 典型失败案例 2 个、提示词方法论、反思；
6. **试玩报告**：R1/R2/R3 三轮数据表 + 结论；
7. **`CREDITS.md`**：每个素材的来源与许可（CC0/OFL/自生成），字体来源；
8. **`README.md`**：30 秒上手、操作表、浏览器要求（Chrome/Edge 最新、Safari ≥17、Firefox ESR）、已知问题。

---

# 7. 风险登记表（13 条，按「概率×影响」降序）

P=概率，I=影响，1–5 分。

| # | 风险 | P | I | 对策 | 触发信号 | 负责人 |
|---|---|---|---|---|---|---|
| R1 | **范围膨胀**（越加越想做） | 5 | 5 | GDD 三栏（MUST/SHOULD/CUT）；W09 功能冻结硬门禁；新想法只进 `idea/` 泳道且 W09 前不评审；one-in-one-out | 有人在 W06 之后说"我们可以再加个…" | PM |
| R2 | **成员时间冲突**（期末周 + 春节 + 实习） | 5 | 5 | 容量模型只承诺 70%；W04–W05 已按 50% 排；`core/`、地图数据设 AB 角；降速期只保证"main 可玩" | 连续 2 天打卡缺失 | PM |
| R3 | **AI 生成代码质量**（幻觉 API、重复实现、静默错） | 5 | 4 | PR ≤400 行必读 diff；`src/core/` 必须先写测试后合；`oxlint + tsc --noEmit` 双轨；每周五 2 小时技术债清扫 | 同一功能出现两套实现；PR review 里"这段看不出为什么这么写" | 技术负责人 |
| R4 | **Phaser 4 新版本坑 / AI 混用 v3 API** | 4 | 4 | 锁死 4.2.1 不升级；W02 三个 spike；**把 `node_modules/phaser/skills/` 直接指给 AI**（v4 有 28 个官方 agent skill 和专门的 v3→v4 迁移文档）；代码里出现 `BitmapMask`/`GeometryMask`/`preFX`/`Mesh`/`Phaser.Point` 一律 review 打回 | 生成的代码里出现 v3 专有名词 | 技术负责人 |
| R5 | **数值失衡**（太难/太简单/某武器支配） | 4 | 4 | 全数据驱动 + `?debug` 热调面板；每轮试玩后表格回归；目标区间写死（新手撤离 25–50%，局时中位 9–11min）；写脚本模拟 1000 局看经济收敛 | 撤离成功率偏离目标区间 >15 个百分点 | 数值负责人 |
| R6 | **性能**（迷雾+视野锥+多敌人+子弹） | 3 | 5 | 硬预算：60fps@1080p 集显、子弹池 ≤200、敌人 ≤20、粒子 ≤500；`?perf=1` 常驻采样；W05/W09 各一次性能审计；已知 [#7323](https://github.com/phaserjs/phaser/issues/7323) mask 掉帧要先验证 | p95 帧时 >25ms 连续两次 | 技术负责人 |
| R7 | **浏览器兼容**（Safari WebGL、音频解锁、老集显 WebGL 失败、Canvas 已废弃） | 3 | 4 | 明确支持矩阵；WebGL 不可用时显示**友好提示页而不是白屏**；音频首次点击解锁；字体自托管不用外链 CDN；每周五在 Safari 跑一次冒烟 | R3 出现"打开是黑的" | 前端 |
| R8 | **美术不统一**（几何/像素混搭、风格漂移） | 4 | 3 | `docs/art-direction.md`：≤12 色调色板、线宽 2px、16px 像素网格；所有图形由 `src/gfx/*.ts` 函数产出，禁止散落魔法数字；素材必进 CREDITS | reviewer 说不出"这是同一个游戏" | 美术 |
| R9 | **工具链不兼容**（TS7 × typescript-eslint） | 5（已确认）| 2 | 已定方案：oxlint + `tsc --noEmit`；**不要装 typescript-eslint**；或 `typescript@6.0.3` 主依赖 + `npm i -D ts7@npm:typescript@7.0.2` 别名跑类型检查 | `npm i` ERESOLVE | 技术负责人 |
| R10 | **AI 过程证据丢失** | 4 | 4 | Claude Code 会话默认 30 天删除 → **每周五强制导出**；`cleanupPeriodDays` 调到 180；AI 日志当天写不拖延 | 周五导出时发现上周空白 | PM |
| R11 | **存档/数据迁移导致丢档或崩溃** | 3 | 3 | 存档带 `version` + `migrate()` + 单测；损坏存档自动备份后重置；R2/R3 每人换浏览器测一次 | 测试者反馈"刷新后东西没了" | core owner |
| R12 | **Pages / CI 故障**（构建超时、base 路径、权限） | 3 | 3 | base 用相对路径 `./`；锁 actions 大版本；PR 里附 dist artifact；**备好单文件离线版兜底**；发布留 24h 缓冲 | CI 连续两次红 | ops |
| R13 | **原创性/侵权争议** | 2 | 5 | 全文（含代码注释、commit、视频字幕）禁用现有游戏名称；只用 CC0/OFL/自生成素材；`CREDITS.md` 逐条列来源与许可；W01 做撞名检索并归档 | 任何提交物里出现品类游戏名 | PM |

---

# 8. 测试策略

### 8.1 必须有单元测试的（`src/core/`，覆盖率门槛 80%）

| 模块 | 必测内容 |
|---|---|
| `damage.ts` | 护甲减伤、耐久扣减与归零失效、伤害下限、无护甲路径 |
| `inventory.ts` | 放置合法性（越界/重叠/旋转后尺寸对调）、自动整理、负重与总价值、堆叠上限 |
| `lootTable.ts` | 10 万次抽样的频次分布（±5% 容差）、保底规则、空表防御 |
| `save.ts` | v1→v2 迁移、损坏 JSON 的恢复、字段缺失默认值 |
| `ai/fsm.ts` | 全部状态转移路径（表驱动测试）+ 非法转移不崩溃 |
| `extract.ts` | 读条计时、离区中断、多人/多撤离点判定 |
| `economy.ts` | 买卖价差、破产保底触发、负资产防护 |
| `rng.ts` | 同 seed 同序列（这是所有可复现测试的地基） |
| 弹道数学 | 扩散角、命中判定、穿透衰减 |

**不测**：渲染、输入手感、音频。别在这些上花时间——覆盖率只在 `core/` 上算，全仓覆盖率不设门槛（别为了数字写垃圾测试）。

前置：W03 必须先把 `src/core/rng.ts`（mulberry32 之类）写好，否则掉落表的断言根本不可复现。

### 8.2 冒烟（Playwright 1.65.2，CI 里跑 Chromium）

3 条 E2E，全部靠 `?test=1` 的 debug 钩子（`window.__GAME_DEBUG__` 暴露 `teleport(x,y)` / `giveItem(id)` / `getState()`，**只在 test 构建里挂载**）：
1. **能进图**：打开 → 点击开始 → 3 秒内出现 HUD（血量/弹药/倒计时）→ 截图；
2. **能撤离**：传送至撤离点 → 触发读条 → 等待成功 → 断言结算界面出现"撤离成功" → 断言存档里有带出物品；
3. **存档持久化**：reload 后断言仓库物品数不变。

细节：
- CI 里 Phaser 走 WebGL，若初始化失败（无头环境常见）给 Chromium 加 `--enable-unsafe-swiftshader`（或 `--use-gl=angle --use-angle=swiftshader`）；
- **不做像素级截图对比**（美术会一直变，会天天红）。截图只存档供人看；
- 失败自动上传 trace + 截图 + 控制台日志（`upload-artifact@v7.0.2`）。

### 8.3 手动回归清单（`docs/qa/regression.md`，每 Sprint 末 10 分钟跑一遍）

约 40 项，分 6 组，每项只写「操作 → 期望」：
- **移动**：WASD 八向 / 撞墙不穿 / 冲刺耗体力 / 松开即停
- **战斗**：射击 / 换弹（R，含弹匣内余弹保存）/ 切枪（1-2）/ 受击闪红 / 死亡结算
- **交互**：E 搜刮读条 / 受击打断 / Tab 背包打开时不误射击 / 拖拽物品 / 右键使用 / 医疗包读条中不能开枪
- **局内规则**：倒计时正常 / 撤离读条 8 秒 / 离开区域中断 / 超时判负 / 死亡丢物资但安全箱保留
- **局外**：仓库拖拽 / 整备 / 买卖 / 保底装 / 刷新存档
- **窗口与输入**：窗口缩放 / Alt-Tab 回来能继续 / 鼠标移出画布 / 音量 / 暂停

### 8.4 发布前检查表（W13，逐项打勾才算可提交）

1. CI 全绿；`tsc --noEmit` 与 `oxlint` 零 error
2. `src/core/` 覆盖率 ≥ 80%
3. E2E 3 条通过
4. 三大浏览器手动冒烟（Chrome / Safari / Firefox）各 1 局
5. Pages 首屏可交互 < 5 秒（冷缓存，手机 4G 一次）
6. 首包 gzip < 1.5 MB（当前 Phaser 全量已 357KB gzip，还有余量）
7. 全程零 `console.error`、零 404 资源
8. 页面无任何第三方请求（字体/统计/CDN 一律不许）
9. 支持矩阵外的浏览器 WebGL 不可用 → 有友好提示页
10. README / CREDITS / 操作说明齐全且与实际一致
11. 单文件离线版 `game.html` 双击可玩
12. 版本号 + `v1.0.0` tag + 演示视频链接就位

---

# 9. W01 必须拍板的 7 个决策（否则后面每周都会重复吵）

1. **游戏正式名称**（+ 撞名检索结果归档）
2. **美术路线**：纯几何极简 / 16px 像素 / 混合（**推荐纯几何**——AI 生成的一致性强，且 W08 前不会成为瓶颈）
3. **单局时长**：维持 10 分钟（试玩数据显示偏离 9–11 分钟再调）
4. **Lint 方案**：oxlint + tsc（按 F1/F2 结论，直接定，不要再试 typescript-eslint）
5. **仓库可见性**：public（拿免费的分支保护和 Actions）
6. **组员分工与 AB 角**：谁是 core owner / 地图 / 美术 / 数值 / ops
7. **每周会议时间**：周二 20:00（Sprint 收口），雷打不动

---

## 附：我今天实测/查证的命令存档（可复现）

```bash
# 1. 工具链实测（在 /tmp/sjz-probe-producer 内，未触碰项目目录）
npm i -D phaser@4.2.1 typescript@6.0.3 ts7@npm:typescript@7.0.2 \
        vite@8.4.1 vitest@5.1.2 eslint@10.16.0 @playwright/test@1.65.2   # ✅ 135 包
npm i -D typescript-eslint@8.74.0   # ❌ ERESOLVE: peer typescript <6.1.0
npx tsc --version                   # 7.0.2（别名 ts7）
npx tsc -p tsconfig.json --noEmit   # ✅ 含 Phaser 4.2.1 类型，退出码 0
npx vitest run                      # ✅ 2/2 通过，165ms
npx vite build                      # ✅ 1,368 kB / gzip 357 kB, 210ms
npx oxlint src tests                # ✅ 1.96.0，0.3s，能报 eslint(no-new)

# 2. v4 API 差异实测
# this.add.container(10,10).getWorldPoint(5,5)  → TS2345: 需要 Vector2（v3 可传两个数字）

# 3. Phaser 自带的 AI 技能包（喂给 Claude Code 直接用）
ls node_modules/phaser/skills   # 28 个子目录，含 v3-to-v4-migration / physics-arcade / scenes ...
```

**来源**：[Phaser releases](https://github.com/phaserjs/phaser/releases) · [Phaser v3→v4 迁移技能文档](https://github.com/phaserjs/phaser/blob/master/skills/v3-to-v4-migration/SKILL.md) · [phaser#7323](https://github.com/phaserjs/phaser/issues/7323) · [phaser#7341](https://github.com/phaserjs/phaser/issues/7341) · [phaser#7351](https://github.com/phaserjs/phaser/issues/7351) · [phaser#7388](https://github.com/phaserjs/phaser/issues/7388) · [typescript-eslint#13196](https://github.com/typescript-eslint/typescript-eslint/issues/13196) · [GitHub Pages 使用限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [GitHub 各套餐功能对比](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) · [Claude Code 数据保留（本机会话默认 30 天）](https://code.claude.com/docs/en/data-usage) · [GitHub Projects 内置自动化](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations)

**未完成核实项**（需 W01 人工确认）：2027 年国务院节假日安排通知（截至今日未发布，`www.gov.cn` 在我这侧被网络策略拦截），排期按「除夕 2/5、春节 8 天、2/13 复工」假设编制。