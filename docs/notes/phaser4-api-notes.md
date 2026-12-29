# Phaser 4.2.1 API 速查（M0 核查）

> 来源：`node_modules/phaser/types/phaser.d.ts`（Phaser 4.2.1）与现有 M0 实测。
> 状态：类型/签名经过本机 `tsc 7.0.2` 验证；未在运行中验证的会标注。M1 场景请以现有 `src/scenes/M0BlockScene.ts` 为可运行范例。
> 结论：**不要套用 Phaser 3 教程记忆**；以下是 v4.2.1 的实际签名。

## 1. 启动、缩放、场景

- 现有主入口已通过实测：`new Phaser.Game({ type: Phaser.AUTO, parent:'game', width:960, height:640, pixelArt:true, antialias:false, roundPixels:true, banner:false, disableContextMenu:true, audio:{noAudio:true}, scale:{mode:Phaser.Scale.FIT, autoCenter:Phaser.Scale.CENTER_BOTH, expandParent:false}, scene:[...] })`。
- 场景类继承 `Phaser.Scene`；`constructor(key?: string)`；`init(data)` / `preload()` / `create(data)` / `update(time, delta)`。
- `this.scene.start(key, data?)` 停止当前场景并启动目标；`this.scene.launch(key,data?)` 并行；`this.scene.stop(key?)`；`this.scene.pause(key?)` / `resume(key?)`；也可 `this.scene.restart(data?)`。
- v4 配置里 `pixelArt`、`antialias`、`roundPixels` 属于 GameConfig 顶层；类型检查已通过。

## 2. 输入

- 键盘：`this.input.keyboard?.addKeys('W,A,S,D,SHIFT,R,E,TAB,ONE,TWO,THREE,FOUR,ESC')` 返回以组合名为 key 的对象（类型是 `object`，需自己用 interface 断言或以 `keydown` 事件）。
  - `addKeys(keys: object | string, enableCapture?: boolean, emitOnRepeat?: boolean): object`（d.ts L84886）。
  - `Phaser.Input.Keyboard.Key` 有 `isDown: boolean`、`justDown` / `justUp` 等（L85023 起）；常用轮询 `key.isDown`。
  - 推荐同时监听 `this.input.keyboard.on('keydown-W', ...)` 处理一次性按键（开包、切枪、R、E），用 `keydown` 事件对象。
- 指针：`this.input.activePointer`（Phaser.Input.Pointer）有 `x/y`（屏幕）与 `worldX/worldY`；d.ts L86032 明确：**worldX/worldY 只在最近的 input 事件处理器里可靠，轮询时先调用 `pointer.updateWorldPoint(camera)`**。
  - 或每帧：`const p = this.cameras.main.getWorldPoint(pointer.x, pointer.y)` → `Phaser.Math.Vector2(x,y)`。Camera Overlay 的方法签名（L3357）：`getWorldPoint<O extends Vector2>(x:number, y:number, output?:O): O`。
  - **雷区**：GameObject / Container 的 `getWorldPoint(point?: Vector2)` 只接受 Vector2（不是 `(x,y)` 数字！L14418）；只有 Camera/Overlay 的 `getWorldPoint` 接受 x,y。
  - 鼠标左键轮询：`pointer.leftButtonDown()` 或 pointer.isDown；可在 `this.input.on('pointerdown', ...)` 设置状态。区分 pointer 事件与 UI 按钮命中（DOM overlay 会先拦截）。
  - `this.input.mouse?.disableContextMenu()` 或 config `disableContextMenu:true`（M0 已配）。
  - 窗口失焦：`this.game.events.on(Phaser.Core.Events.BLUR, ...)` 可清空输入，或 `window.blur` 监听。

## 3. 渲染：纹理、图像、Graphics

- 美术注册：`import { createBlockTextures } from '../gfx'; createBlockTextures(this)`（M0-02 实现，使用 `this.textures.createCanvas(key,w,h)` + `CanvasTexture.putData` + `refresh` + `setFilter(1)`）。
  - TextureManager.exists(key) / createCanvas(key,w?,h?)（L135409）。
  - 过滤：`texture.setFilter(Phaser.Textures.FilterMode.NEAREST)`（L135182）。
- 图像：`this.add.image(x,y,key)`；`setOrigin(0,0)` / `setOrigin(0.5)`；`setDepth(n)`；`setScale`；`setTint(color)`；`setVisible`；`setAlpha`；`setPosition`/`setRotation`；`destroy()`。
- Graphics：`this.add.graphics()`；`fillStyle(color,alpha)`、`fillRect`、`lineStyle`、`strokeRect`、`fillCircle`、`beginPath`、`moveTo`、`lineTo`、`strokePath`、`clear()`、`destroy()`；`generateTexture(key,width?,height?)`（L29837）会创建可复用纹理。
- **不要用** v3 的 `preFX/postFX`（d.ts 无命中）、`BitmapMask`/`GeometryMask` 按旧法；需要遮罩视觉时用每格/Canvas 自绘或 `camera.filters.internal.addMask(textureKey)`（v4 类型注释）。
- RenderTexture / DynamicTexture 仅在需要时使用；M0-M1 推荐：地图用静态 `this.add.image`（数量上千可接受）或一次性 `Graphics.generateTexture` 预渲染背景；动态实体用 image 对象复用；迷雾用 Graphics 每 ~80ms `clear()` 重画矩形，不每帧重建对象。
- 截图/测试只用正常页面和 DOM，不依赖 Phaser 内部渲染细节。

## 4. 相机

- `this.cameras.main`：`startFollow(targetObjectOrPoint, roundPixels?, lerpX?, lerpY?, offsetX?, offsetY?)`（L4148）。万一要跟随纯坐标对象：`this.cameras.main.startFollow({ x, y } as ..., true, 0.12, 0.12)` 可行取决于对象 x/y 更新；更稳是 `this.cameras.main.centerOn(x,y)` 每帧或 `scrollX/scrollY` 手算平滑。
- `setBounds(x,y,w,h)`；`setZoom(1)`；`setRoundPixels(true)`（或全局配置）；`centerOn(x,y)`；`flash(duration?,r,g,b,force?,callback?)`（L4002）；`shake(duration?,intensity?,force?,callback?)`（L4014）。
- `camera.worldView` 是当前世界视野矩形（含 x/y/width/height）；用于将 world 坐标转屏幕：`(wx - camera.worldView.x) * camera.zoom` 等（若画 DOM/Canvas 叠层）。可用 `camera.getWorldPoint` 反向。
- HiDPI：不要手改 `canvas.width`；用 Phaser Scale + 整数倍像素缩放。`M0` 实测 canvas 960×640 CSS 显示即可。

## 5. 文本与字体

- `this.add.text(x,y,text,{ fontFamily, fontSize, color, align, wordWrap:{width}, lineSpacing, padding, resolution })`；返回 `Phaser.GameObjects.Text`；`setText`、`setOrigin`、`setDepth`、`setStyle`、`setColor`。
- 中文系统字体栈：`"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif`；M0 实测中文渲染正常。若要自托管像素字体，必须内联（单文件约束），在 `document.fonts.load` 完成后再量文本（M5 可选）。
- 由于 HUD 用 DOM overlay，通常不需要大量 Phaser Text；Canvas 内主要画世界。

## 6. 音频

- 项目的 `src/audio/SoundFX.ts` 是独立 Web Audio 合成器（不依赖 Phaser 的 SoundManager）。在首个 pointerdown/keydown 时调用 `soundfx.unlock()`；事件直接 `soundfx.play('shot_pistol')`。
- Phaser 配置里 `audio:{noAudio:true}` 可继续保留，避免无手势启动告警。

## 7. 对象池与性能建议

- 子弹：建议纯逻辑数组（Simulation 管理活跃列表），Scene 用可复用的 `Phaser.GameObjects.Image` 或少量 Graphics；不要在 `update` 里每帧 `add.image()`/`destroy()`。Sim 已限制活动 ≤200。
- 敌方/玩家用 `this.add.image(...).setOrigin(0.5)` 并每帧按 sim x/y/angle 更新；显示后使用 `setTexture(playerTextureKey(facing, moving))`（帧集见 `src/gfx/catalog.ts`）。
- 地面：建议只创建一次静态 sprites；如地图 72×48 约 3456 张，Phaser 可承受；如需更好性能，可先渲染到 RenderTexture/Canvas texture（可选，不作为 M1 前置）。
- 渲染循环：`update(_time, delta)` 中 `const dt = Math.min(delta, 50)`；sim 内按 25ms 子步处理；暂停/背包打开时设置 `sim.paused = true`，仍保留渲染（可按 `sim.getSnapshot()`）。
- DOM overlay 的 pointer 事件可能挡住 canvas 的 pointermove/aim；HUD 层默认 `pointer-events:none`，按钮单独 `pointer-events:auto`。创建后需同步 Phaser 的 pointer 状态。

## 8. 调试钩子

- M0 现有 `window.__SJZ_M0__` 为无条件只读探针（M0 验收用）；M1 起请改成 `?test=1` 守卫的 `window.__SJZ_DEBUG__`，暴露 `snapshot()`、`teleport(x,y)`、`giveItem(itemId,count)`、`winRaid()` / `endRaid()` 等仅测试用方法。
- E2E 不要依赖截图像素级对比；用 DOM/data-state 与 `window.__SJZ_DEBUG__.getState()` 断言。

## 9. 已确认雷区清单

- `gameObject.getWorldPoint(5,5)` 是 TS2345；需 `new Phaser.Math.Vector2(5,5)`。
- `pointer.worldX/worldY` 轮询前调用 `pointer.updateWorldPoint(this.cameras.main)` 或 `camera.getWorldPoint(pointer.x,pointer.y)`。
- `Phaser.Structs.Map#get` 类型不含 undefined但运行时可能 undefined，取值后判空（tech.md #7323）。
- Canvas 在 v4 已废弃；用 `Phaser.AUTO`，不要强制 `Phaser.CANVAS`。
- 资源全部运行期生成/内联：不要在 src 出现外部 `fetch`/URL 链接。
