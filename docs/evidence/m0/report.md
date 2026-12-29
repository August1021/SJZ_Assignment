# M0-03 离线单文件验收报告

- 执行者：QA/Reviewer 子智能体 `qa2`（接手被 503 中断的 `qa`）
- 分支：`feat/m0-foundation`（未执行任何 git add/commit/push/checkout）
- 执行时间（UTC）：2026-12-29T17:10:54Z 起（本地时间 2026-12-30 01:10–01:12 Asia/Shanghai）
- 运行环境：macOS（darwin/arm64），Node `v24.24.0`，npm `10.9.7`，`tsc` 实测 `Version 7.0.2`
- 浏览器：本机 Google Chrome（`/Applications/Google Chrome.app`），Playwright `channel:'chrome'`，headless
  - 说明：本机 `~/Library/Caches/ms-playwright` 为空，未下载 bundled Chromium；CI 分支配置为 `CI=true` 时不传 `channel`（已用 `CI=true playwright test --list` 验证解析为 `[chromium-file-offline]`，CI workflow 有 `npx playwright install --with-deps chromium`）。

## 1. 交付物清单（QA 新增）

| 文件 | 作用 |
| --- | --- |
| `playwright.config.ts` | `testDir: e2e`，`outputDir: test-results`，`timeout: 60s`；本地非 CI 且有 Chrome 时用 `channel:'chrome'`，`CI` / `SJZ_PW_BUNDLED=1` 或 `PLAYWRIGHT_CHANNEL` 可切 bundled/指定 channel |
| `e2e/m0-offline.spec.ts` | 2 条真实 `file://` E2E：① 启动/尺寸/非空截图/DOM 外链与 performance 资源审计/0 console error/0 pageerror；② `ArrowRight` 移动一格与 `R` 复位状态断言 |
| `tools/run-e2e.mjs` | `npm run e2e` 入口：缺 `dist/game.html` 时自动执行一次 `npm run build`（`--no-build` 可关闭），直接以 `process.execPath` 调 `node_modules/@playwright/test/cli.js`（不走 npx 联网解析），透传参数与退出码/信号 |
| `docs/evidence/m0/m0-e2e.png` | E2E 初始画面证据截图（1440×900，约 189 KB；每次截图因信标呼吸动画相位略有字节浮动；同文件也写入 `tools/.artifacts/m0-e2e.png`） |
| `docs/evidence/m0/logs/*.log` | 本次验收各命令原始 stdout/stderr 与退出码记录 |

截图副本：`tools/.artifacts/m0-e2e.png`、`tools/.artifacts/m0-e2e-moved.png`（移动后）、`tools/.artifacts/m0-smoke.png`、`tools/.artifacts/m0-smoke-moved.png`。

## 2. 独立验收命令与实测结果

环境变量：仅对命令进程设置 `npm_config_cache=/tmp/sjz-npm-cache`（规避默认 `~/.npm` EPERM），未改全局 npm 配置、未改 `package.json` 依赖。

| 命令 | 退出码 | 实测结果摘要 | 原始日志 |
| --- | --- | --- | --- |
| `npm run typecheck` | 0 | `tsc --noEmit -p tsconfig.json` 与 `-p tsconfig.node.json` 双配置 0 error | `logs/typecheck.log` |
| `npm run lint` | 0 | oxlint：`Found 0 warnings and 0 errors`，40 files | `logs/lint.log` |
| `npm test` | 0 | Vitest 5.1.2：`tests/m0-config.test.ts` **8 passed (8)**，1 file passed | `logs/test.log` |
| `npm run build` | 0 | 先跑 typecheck 再 vite build；`vite-plugin-singlefile` 内联 `index-*.js`；产出 `dist/game.html 1,387.22 kB │ gzip: 364.76 kB` | `logs/build.log` |
| `npm run check:offline` | 0 | `dist/game.html: 1387227 bytes`，`inline script tags: 1`，`PASS — no external tag/import references detected` | `logs/check:offline.log` |
| `npm run smoke` | 0 | 真实 Chrome `file://`：canvas 960×640（CSS 960×640）、启动遮罩隐藏、出生 (14,10)、ArrowRight→(15,10)/(496,336)/steps=1、A 回退 (14,10)、R 复位；总请求仅 1 条 `file:///.../dist/game.html`；0 外链、0 失败请求、0 console.error（全部 console message 数也为 0）、0 pageerror | `logs/smoke.log` |
| `npm run e2e` | 0 | 2 passed (6.8s)（chrome-file-offline project）；单独首跑与自动 build 后再跑均 2/2 通过 | `logs/e2e.log`、`logs/e2e-autobuild.log` |
| `npm run format:check` | **1** | 12 个文件不合规（11 个并发任务中的源码文件 + `tools/.artifacts/smoke-summary.json`）；**QA 本次新增 3 个代码文件均已 Prettier 格式化且通过**。详见审查报告 P1-2 | `logs/format-check.log` |

补充 runner 边界验证：

- `mv dist /tmp/... && npm run e2e -- --no-build` → 预期 exit=1，输出 `[e2e] dist/game.html is missing...`（`logs/e2e-nobuild-missing.log`）。
- 缺 `dist` 直接 `npm run e2e` → 自动 `npm run build` 成功后 2 tests passed，exit=0（`logs/e2e-autobuild.log`）。
- `CI=true node node_modules/@playwright/test/cli.js test --list` → project 名为 `[chromium-file-offline]`，即 CI 下不带 `channel:'chrome'`（`logs/e2e-list-ci.log`）。

## 3. 产物哈希、体积与可复现性

- 路径：`dist/game.html`
- 字节数：**1,387,227 bytes**（≈1.323 MiB）
- SHA-256：`d8d2003956664ec41c684871a2cb336b3ad276734b76464dca803a34a58e2d0d`
- gzip 实测：`363,035 bytes`（≈354.5 KiB，远低于计划 §3.3 的 1.5 MB gzip 预算；Vite 报告 364.76 kB 为十进制 kB 压缩估计）
- 可复现性：删除 `dist` 后由 `npm run e2e` 触发全新 build，重建产物 SHA-256 与之前 **完全一致**（同为 `d8d20039...e2d0d`），且 smoke-summary.json 内记录哈希一致。

## 4. 离线 / 外链 / 控制台证据

- 静态扫描（脚本审计 `dist/game.html`）：
  - `<script>` 标签数 = 1，`<script src=...>` = 0；`<link href=...>` = 0；`<img src=...>` = 0；`@import` / `url(http...)` 外链 = 0。
  - 产物中 `http(s)://` 字符串字面量仅 4 处，归属 host 为 `phaser.io`（2 处）与 `www.w3.org`（2 处，XML/SVG namespace 或注释字符串），均非资源加载 URL；运行时实测 0 请求即证明未触发网络加载。
- 运行时网络（`npm run smoke` 与 E2E `page.on('request')` 双验证）：
  - 请求列表 = `["file:///Users/august/Desktop/WorkSpace/SJZ_Assignment/dist/game.html"]`（共 1 条）。
  - http(s) / ws 请求 = 0；WebSocket = 0；失败请求 = 0；`performance.getEntriesByType('resource')` 非 file/data/blob 项 = 0；DOM 中 `src`/`href` 外链 = 0。
- 控制台与异常：`console` 事件总数 0（`console.error` 0）、`pageerror` 0。

## 5. 交互与画面断言（`window.__SJZ_M0__` 探针）

- 初始快照：`{ready:true, scene:'M0Block', tileSize:32, cols:30, rows:20, start:{col:14,row:10}, player:{col:14,row:10,x:464,y:336,steps:0,lastDirection:null,moving:false}}`
- `ArrowRight` 后：`col=15, row=10, steps=1, lastDirection='right', moving=false, x=496, y=336`
- `r` 复位后：`col=14, row=10, x=464, y=336, steps=0, lastDirection=null, moving=false`
- 非空画面证据：整页 PNG 约 189 KB（>30,000 阈值）；单独 canvas 截图亦 >15,000 bytes。Reviewer 人工目视确认 `m0-e2e.png`：石墙/草地/木箱/发光信标等方块贴图清晰，青色玩家方块位于中央，中文 HUD（站位 14,10 · 步数 000、操作提示）完整渲染无乱码。

## 6. 未伪造 / 残余风险说明

- 本机未验证 Safari / Firefox / Edge（仅 Chrome channel headless）；WebGL 不可用时的降级提示未在本轮断网/关 GPU 条件下强测（`src/main.ts` 有 8 秒超时提示逻辑）。
- CI 的 bundled Chromium + Linux `ubuntu-latest` 实跑尚未在本地复现（本机无下载的 bundled 浏览器），但配置与 `npm run smoke` 采用同一套 channel 判定逻辑，CI 已先执行 `playwright install --with-deps chromium`。
- `format:check` 未全绿是本次验收唯一非零退出项，原因是其他并发子智能体正在编写的源码格式未统一；交由 Lead 统一执行 format（QA 未越权修改他人源码）。
- 独立审查结论与 P0/P1/P2 findings 见 [`../reviews/m0.md`](../reviews/m0.md)。
