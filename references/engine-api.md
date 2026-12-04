# ChemLab 3D 引擎 API

引擎是 7 个按数字前缀加载的 IIFE 脚本，全部挂在全局 `window.ChemLab`（下文简称 `CL`）上；`THREE` 是全局的 three.js r187（只支持 WebGL2）。
工作示例：`assets/experiments/chlorine/experiment.js`。

- [启动](#启动)
- [00-core 工具](#00-core-工具)
- [10-stage 舞台](#10-stage-舞台)
- [20-materials 材质](#20-materials-材质)
- [30-apparatus 器材](#30-apparatus-器材)
- [40-effects 现象](#40-effects-现象)
- [50-ui 界面](#50-ui-界面)
- [60-micro 微观视窗](#60-micro-微观视窗)
- [尺寸约定与易错点](#尺寸约定与易错点)

## 启动

```js
const { stage, ui } = CL.startExperiment({
  title: '实验名称', subtitle: '副标题',
  quality: 'high',          // 'high' | 'medium' | 'low'（low 关闭辉光）
  bloom: true, fov: 34, background: 0x151a20,
});
```

- 必须在 `experiment.js` 最开头调用：它会设置 `CL.stage`，之后创建的玻璃器皿才能自动注册透明排序。
- WebGL2 初始化失败时显示 `#cl-fatal` 提示并抛出异常。
- 渲染器：sRGB 输出、NeutralToneMapping、PCFShadowMap、EffectComposer（RenderPass → UnrealBloomPass → OutputPass）。

## 00-core 工具

| 名称 | 说明 |
|---|---|
| `CL.T` | `THREE` |
| `CL.clamp(x, a=0, b=1)` `CL.lerp(a,b,t)` `CL.smoothstep(a,b,x)` `CL.damp(cur,target,lambda,dt)` | 数值工具 |
| `CL.ease` | `{ linear, in, out, inOut, sine, back }` |
| `CL.rng(seed=1)` | 可复现随机数函数 |
| `CL.fmt(x, digits=2)` | 数字格式化 |
| `CL.esc(s)` | HTML 转义 |
| `CL.h(tag, props, ...children)` | 创建 DOM 元素（`props.html` 写 innerHTML，`onclick` 等事件直接写） |
| `CL.Emitter` | 事件总线：`on(evt, fn)`、`emit(evt, ...args)` |
| `CL.Run` | 动画调度器：`tween(dur, fn(k, kRaw), easing)`、`wait(dur)`、`call(fn)`、`cancel()`、`go(async fn)`；`get active` |
| `CL.CANCEL` | 取消时 reject 的哨兵值；`catch (e) { if (e !== CL.CANCEL) console.error(e); }` |
| `CL.formula(src)` | 化学式标记 → HTML |

`CL.formula` 标记语法（孤立标记按普通字符输出，不会死循环）：

| 写法 | 效果 |
|---|---|
| `H_2O` / `Fe^{3+}` / `Cl^-` | 下标 / 上标（`{}` 包裹或连续的数字、`+`、`-`） |
| `->` / `->[△]` / `->[通电]` | 反应箭头，箭头上方标条件 |
| `<=>` / `<=>[光照]` | 可逆箭头 |
| `{(浓)}` `{(g)}` | 状态/浓度标注 |
| `↑` `↓` | 直接书写 |

## 10-stage 舞台

`stage`（`CL.Stage` 实例）常用成员：

| 成员 | 说明 |
|---|---|
| `scene` `camera` `controls` `renderer` | three.js 对象；`controls` 为 OrbitControls（minDistance 0.18，maxDistance 6） |
| `time` / `realTime` | 仿真秒（受暂停与倍速影响）/ 真实秒 |
| `timeScale` `paused` | 倍速（顶栏 0.5×/1×/2×/4× 会改它）与暂停 |
| `width` `height` `pixelRatio` `quality` `bloomOn` | 画布状态 |
| `labelsVisible` | 顶栏“标签”按钮控制 |
| `onPick(info, hit, hover)` | 点击/悬停回调；`info` 为 `makePickable` 传入的对象，点空白时 `info=null` |
| `inset` | `setInset` 之后为 `{ el, scene, camera, visible }` |
| `uiRun()` / `simRun()` | 返回 `CL.Run`：前者按真实时间（相机、UI 动画），后者按仿真时间（实验过程） |
| `onUpdate(fn(dt, realDt, time))` | 每帧回调，返回取消函数 |
| `focus(target, pos, dur=1.0)` | 平滑移动相机并看向目标（用户拖动会自动打断） |
| `viewBox(box, { dir, margin=1.12, center, dur=1.0 })` | 沿 `dir` 后退到刚好容纳包围盒 |
| `Stage.boxOf(...objs)` | 若干物体的合并包围盒（静态方法） |
| `registerGlass(unit)` / `unregisterGlass(unit)` | 玻璃单元透明排序（器皿构造时自动注册） |
| `addLabel({ text, pos | object+offset, dy=16, cls, onClick, alwaysOnTop })` | 3D 标签，返回 `{ el, setText, setVisible, remove }` |
| `makePickable(obj, info)` | 让物体可点击 |
| `setInset(el, scene, camera)` | 画中画（微观视窗） |
| `setQuality('high'|'medium'|'low')` | 画质 |
| `start()` / `stop()` | 渲染循环 |

## 20-materials 材质

`CL.mat`（M）：

- **玻璃**：`glass(side, { base, edge, env, fresPow })`、`glassObject(geometry, o)`（返回 `{ group, back, front }`，前后壁分层参与排序）、`frostedGlass(o)`
- **液体**：`liquid({ color, opacity })`、`liquidSurface({ color, opacity })`
- **通用**：`metal(color, roughness=0.3, metalness=1)`、`chrome()`、`paint(color=0x3c4858)`、`rubber(color=0x4b2b23)`、`latex(color=0xc58a3a)`、`ceramic(color=0xf1efe9)`、`plastic(color=0xe8eaed)`、`paper(color)`、`cloth(color=0xc23b3b)`、`powder(color=0x1b1a19)`、`wood(repX,repY)`、`bench(repX=4,repY=2)`、`tileWall(repX,repY,base)`、`emissive(color,intensity=1)`、`blobShadow(opacity=0.35)`
- **程序纹理**：`canvasTex(w,h,draw,o)`、`tileTexture`、`benchTexture`、`woodTexture`、`gauzeTexture`、`clothTexture`、`noiseTexture`

## 30-apparatus 器材

`CL.app`（A）。单位为米。

### 几何工具

`fillet(pts, rad, n=5)`、`arc(cy, R, a0, a1, n=16)`、`lathe(pts, segs=48)`、`path(points, bend=0.014)`（折线 → 圆角曲线）、`V3(x,y,z)`、`toV3(p)`（数组或 Vector3）、`profiles`（各器皿的内外轮廓）。

### 玻璃容器

| 工厂 | 默认尺寸 | 局部坐标 |
|---|---|---|
| `flask({ R=0.0425, neckR=0.017, neckLen=0.07 })` | 圆底烧瓶 | y=0 为球底最低点 |
| `beaker({ r=0.035, h=0.095 })` | 烧杯 | y=0 为底 |
| `gasBottle({ r=0.036, h=0.105, mouthR=0.027 })` | 集气瓶 | y=0 为底 |
| `washBottle({ h=0.125, mouthR=0.019 })` | 洗气瓶 | y=0 为底 |
| `testTube({ r=0.01, len=0.15 })` | 试管 | y=0 为管底 |
| `sepFunnel({...})` | 分液漏斗 | y=0 为活塞轴线；茎尖 y≈-0.055；顶 ≈0.106 |
| `funnel({ r=0.03, coneH=0.035, stemLen=0.06 })` | 漏斗 | y=0 为斗口 |
| `lampBody({ r=0.038, h=0.058 })` | 酒精灯灯壶 | y=0 为底 |

`GlassContainer`（所有容器共用）：

- 字段：`group`、`glass`、`yMin`、`yMax`、`topY`、`maxVolume`（m³）、`name`
- 方法：`radiusAt(y)`、`volumeAt(y)`、`heightForVolume(v)`、`addContent(obj, subOrder)`、`liquid(o)`、`gas(o)`

`Liquid`（`container.liquid({ color, opacity, level, meniscus, gap })`）：

- `setLevel(y)`、`setFraction(f)`、`setVolume(v)`、`level`、`volume`、`setColor(color, opacity)`、`dispose()`
- 体积为 0（液面 ≤ 底 + 0.2 mm）时自动隐藏。

### 导管与连接件

| 函数 | 说明 |
|---|---|
| `glassTube(points, { r=0.0038, bend=0.014, glass })` | 弯折玻璃导管（折线顶点，局部坐标）；`mesh.userData.curve` 为 THREE 曲线 |
| `rubberTube(points, { r=0.0045, segs=48, color })` | 乳胶管（平滑曲线） |
| `flexTube({ r=0.0045, segs=40, color })` | 可弯曲软管，返回 `{ mesh, update(from, to, sag=0.05, bow=0) }`（端点为世界坐标） |
| `sleeve(pos, dir, len=0.022, r=0.0054)` | 橡胶连接套管 |
| `stopper({ rTop=0.02, rBot=0.017, h=0.022, color })` | 橡胶塞 |

### 铁架台与夹具

| 函数 | 说明 |
|---|---|
| `ironStand({ rodH=0.62, baseW=0.2, baseD=0.15, color })` | 返回 `{ group, rodH }`；立杆在 group 原点 |
| `clamp({ from, to, radius })` | 十字夹 + 夹臂（`radius` 给出时带夹爪）；`from` 在立杆上，`to` 为被夹物体中心 |
| `ring({ from, to, radius })` | 铁圈 + 十字夹 |
| `gauze(size=0.125)` | 石棉网：`children[0]` 为金属网，`children[1]` 为陶土圆片 |

### 其他

| 函数 | 说明 |
|---|---|
| `alcoholLamp()` | 返回 `{ group, body, wickTop }`；火焰放在 `wickTop` 附近 |
| `glassPlate(size=0.076)` | 毛玻璃片 |
| `combustionSpoon(len=0.16)` | 燃烧匙：匙杯在原点，匙杆沿 +y |
| `dropper({ liquid, color })` | 胶头滴管：尖嘴在原点，沿 +y；返回 `{ group, liquid }` |
| `strip({ w=0.014, h=0.06, cloth, color, wave=70, amp=0.0012 })` | 竖直纸条/布条：上端在原点，向下延伸 |
| `blobShadow(rx=0.05, rz=rx, opacity=0.35)` | 接触阴影（移动时改 `position.x/z`） |
| `place(obj, x, z, y=A.LIFT)` | 摆到台面 |
| `A.LIFT = 0.0008` | 器皿抬高量，避免底面与台面 z-fighting |

## 40-effects 现象

`CL.fx`（E）：

### GasVolume（`container.gas({ color, density=0.5, yMin, yMax, topFade })`）

与容器同形的体积着色器：自下而上充盈，正面更浓，带流动噪声。

- `setFill(f)`（0..1，≤0.003 自动隐藏）、`setBounds(y0, y1)`、`setDensity(d)`、`setColor(c)`、`update(time)`、`fill`、`mesh`

### Particles（`new E.Particles({ max, style:'soft'|'bubble', additive, renderOrder })`）

世界坐标粒子系统；**需要自己 `scene.add(ps.points)` 或按实验约定挂载，并每帧 `update(dt)`**。

- `spawn({ pos, vel, life, size, size1, color, color1, alpha, alpha1, gravity, drag, turb, fadeIn, bound:{ cx, cz, r | fn(y), y0, y1 }, killY })`
- `update(dt)`、`clear()`

### BubbleEmitter（`new E.BubbleEmitter(ps, { origin, parent, rate, spread=0.004, rise=0.05, speed=0.16, size=0.0045, color, alpha })`）

- `rate` 设为每秒气泡数；`origin` 在 `parent` 局部坐标中；每帧 `update(dt)`。

### Flow（`new E.Flow({ sample:(t,out)=>void, length, count=24, size=0.0075, speed=0.2, radius=0.0016, color, renderOrder })`）

导管中的气流粒子。`sample(t, out)` 把 0..1 的曲线参数映射到世界坐标；`setRate(0..1)`、`setCurve(sample, length)`、每帧 `update(dt)`。

### Flame（`new E.Flame({ type, height=0.05, radius=0.013, light=true, lightPower=0.11, power=1 })`）

- `type`：`'alcohol' | 'bunsen' | 'hydrogen' | 'pale' | 'sodium' | 'copper' | 'iron'`
- `group`（`power ≤ 0.01` 时隐藏）、`setPower(p)`、每帧 `update(time)`
- 自带点光源：颜色随火焰类型；`lightPower` 过大会把相邻器皿烤白，第二盏灯建议 ≤0.05。

## 50-ui 界面

`ui`（`CL.UI`）：

| 方法 | 说明 |
|---|---|
| `on(evt, fn)` | 订阅事件；`ui.bus.emit(...)` 手动触发 |
| `steps(defs)` | 步骤列表；`defs: [{ id, group, title, op, phen, why, eq:[公式标记或公式 id], hold }]` |
| `ui.onStep = async (i, step) => {}` | 进入步骤时调用，返回 Promise 表示步骤完成；步骤完成后自动揭示现象并发出 `step-done` |
| `goto(i)` `next()` `prev()` | 跳步；`goto` 会取消上一步仍在运行的 `Run`（以 `CL.CANCEL` reject） |
| `startAuto()` / `stopAuto()` | 自动演示（每步完成后等待 `hold` 秒） |
| `reveal(i=current)` | 提前揭示现象 |
| `resetSteps()` | 回到未开始状态 |
| `params(groups)` | `groups: [{ title, items:[...] }]`，`item.type`：`slider`（`id,label,min,max,step,value,unit,digits,hint,hintKind`）、`toggle`、`select`（`options:[{label,value}]`）、`buttons`（`buttons:[{label,id,value}]`）、`note` |
| `on('param', (id, v, item) => {})` | 参数变化事件 |
| `setParam(id, v)` / `getParam(id)` / `setHint(id, html, kind)` | **setParam 不触发 param 事件** |
| `readouts(groups)` + `setReadout(id, text, kind)` | 数据面板：`groups:[{ title, items:[{ id, label, unit, wide }] }]`；`kind` 为 `''`/`good`/`warn`/`bad` |
| `chart({ title, xLabel, yLabel, series:[{name,color}] })` + `pushChart(x, ys, force)` + `clearChart()` | 折线图（节流 180 ms，最多 900 点） |
| `formulas(list)` | `list: [{ id, cat, eq, note, micro, cam }]`；`micro !== false` 时显示“微观过程”按钮 |
| `highlightFormula(id)` | 高亮并滚动到某条公式 |
| `qa(list)` | 思考题：`[{ q, a }]`，点击展开 |
| `cameras(list)` + `setCam(id)` | 相机预设：`[{ id, label }]` |
| `status(id, text, kind)` / `clearStatus(id)` | 画面左上角常驻状态标签 |
| `toast(html, kind='info', ms=2600)` | 浮动提示 |
| `tip(text)` | 舞台底部操作提示 |
| `toggleMicro(force)` / `microShow(title, cap)` | 微观视窗 |
| `showTab(id)` | 切换右侧标签页（`params`/`data`/`formulas`/`qa`） |
| `sync()` | 重置后同步顶栏按钮 |

事件：`param`、`formula`（点击公式或“定位装置”）、`micro`（点击“微观过程”）、`camera`、`reset`、`step-done`、`micro-toggle`。

## 60-micro 微观视窗

```js
const micro = new CL.Micro();
micro.setLabelLayer(document.getElementById('cl-micro-labels'));
stage.setInset(document.getElementById('cl-micro-view'), micro.scene, micro.camera);
micro.play('gen');            // CL.MICRO.reactions 的键
// 每帧：micro.update(dt)
```

`CL.MICRO` 数据库：

- `elements`：`{ color, r, metal? }`（H O Cl Na Cu Fe K I Ag Mn N S C Zn）
- `molecules`：`{ label, atoms:[[元素, x, y, z], ...], bonds:[[i, j], ...] }`（MnO2 HCl MnCl2 Cl2 H2O HClO NaOH NaCl NaClO Na Cu Fe CuCl2 FeCl3 H2 KI KCl I2 Ag Cl AgCl O2）
- `reactions`：`{ reactants:[分子名...], products:[分子名...], map:[[反应物原子序号, 生成物原子序号], ...] }`（gen water naoh na cu fe h2 ki agcl hcld）；原子序号按 molecules 列表顺序、原子在分子内的顺序全局编号。

## 尺寸约定与易错点

- 场景单位为米，实验台面 y=0；全景宽度控制在 1.6 m 内，否则全景里仪器太小。
- 器皿底面与台面共面会 z-fighting → 用 `A.place`（已含 `A.LIFT`）。
- 透射玻璃内部看不到其他透明物体 → 引擎用自定义菲涅尔玻璃 + 三层排序（后壁 → 内容物 → 前壁），内容物必须用 `container.addContent` / `liquid()` / `gas()` 加入。
- 从上方看到球冠内凹面时材质要 `side: THREE.DoubleSide`。
- three r187 已移除 `PCFSoftShadowMap`。
- `file://` 下 ES module import map 不可用 → 引擎与 three 打成全局 IIFE。
- shell.html 中的 id 不能与顶栏按钮重复（`cl-labels`、`cl-micro` 曾因此出 bug）。
