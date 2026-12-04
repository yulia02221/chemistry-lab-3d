# 编写一个新的 3D 化学实验

目标：每个实验是一个 `assets/experiments/<id>/experiment.js`（加一个 `meta.json`），用 `scripts/build_experiment.py` 合成单文件 HTML。
完整范例：`assets/experiments/chlorine/experiment.js`（约 930 行）。引擎 API 见 `references/engine-api.md`。

- [目录与构建](#目录与构建)
- [experiment.js 的固定结构](#experimentjs-的固定结构)
- [步骤与状态基线](#步骤与状态基线)
- [仿真与画面同步](#仿真与画面同步)
- [写实与可读性](#写实与可读性)
- [公式、思考题、微观](#公式思考题微观)
- [自动化验证](#自动化验证)
- [常见坑](#常见坑)

## 目录与构建

```text
assets/
  engine/*.js            引擎（不要在实验里改）
  template/shell.html    页面骨架（含占位符 {{TITLE}} {{SUBTITLE}} /*__CSS__*/ /*__THREE__*/ /*__ENGINE__*/ /*__EXPERIMENT__*/）
  template/style.css
  vendor/three.iife.min.js
  experiments/<id>/experiment.js, meta.json
scripts/build_experiment.py
```

```powershell
python scripts/build_experiment.py assets/experiments/<id> --out <输出.html>
```

- `meta.json`：`{ id, title, subtitle, grade, duration, tags, steps, formulas, entry }`；`title`/`subtitle` 用于页面标题。
- 输出是自包含的单文件（three + 引擎 + 实验全部内联，约 1 MB），可离线双击打开。
- 直接传入 `experiment.js` 路径时必须同时给 `--title` / `--subtitle`。

## experiment.js 的固定结构

```js
(function () {
  'use strict';
  const CL = window.ChemLab, T = THREE, A = CL.app, M = CL.mat, V = A.V3;
  const { clamp, lerp, fmt } = CL;
  const { stage, ui } = CL.startExperiment({ title: '…', subtitle: '…', background: 0x151a20 });
  const scene = stage.scene, LIFT = A.LIFT;

  // 1 场景：台面、墙、阴影
  // 2 装置建模：按 x 坐标表摆放器皿（A.place / A.xxx），导管用 A.glassTube（局部折线顶点）
  // 3 效果：粒子（smoke / bub）、气泡发生器、气流 Flow、火焰 Flame
  // 4 仿真状态 S + simulate(dt)
  // 5 sync(dt, realDt, time)：把状态写到画面（液面、气体、气流、火焰、读数、状态标签）
  // 6 相机预设 goCam、标签 stage.addLabel、拾取 stage.makePickable + stage.onPick
  // 7 微观视窗：new CL.Micro() + stage.setInset(ui.el.microView, micro.scene, micro.camera)
  // 8 ui.formulas / ui.qa / ui.params / ui.readouts / ui.chart / ui.cameras
  // 9 步骤 STEPS + ui.steps + ui.onStep；状态基线 setBaseline；ui.on('reset')
  // 10 stage.onUpdate(...); setBaseline(-1); goCam('all', 0); window.__lab = {...}; window.__ready = true;
})();
```

- 坐标：米，台面 y=0；把工位 x 坐标集中成一张表（`X = { gen: -0.5, … }`），全景宽度 ≤1.6 m。
- 玻璃器皿的局部坐标约定见 `engine-api.md`（分液漏斗 y=0 在活塞轴线，漏斗 y=0 在斗口，燃烧匙/滴管尖嘴在原点）。
- 不用时的玻璃导管平放在台面上（`rotation.z = Math.PI / 2`），软管端点用 `localToWorld` 算世界坐标。

## 步骤与状态基线

步骤定义：

```js
const STEPS = [
  { id: 'seal', group: '一、制备', title: '检查气密性', op: '…', phen: '…', why: '…', eq: [], hold: 2.5,
    micro: undefined,                       // 进入步骤时自动播放的微观反应键；null 表示关闭
    async run() { /* 用 run 的 tween/wait 编排动画 */ } },
  …
];
ui.steps(STEPS);
```

运行器（每次进入步骤都新建一个 `simRun`，跳步时旧的被取消）：

```js
let run = null;
const begin = () => { if (run) run.cancel(); run = stage.simRun(); return run; };
const tw = (dur, fn, easing) => run.tween(dur, fn, easing);
const wait = (d) => run.wait(d);
const mv = (obj, to, dur = 0.8, easing) => { const p0 = obj.position.clone(), p1 = V(...to); return tw(dur, (k) => obj.position.lerpVectors(p0, p1, k), easing || CL.ease.inOut); };
async function until(cond, max = 60) { let t = 0; while (!cond() && t < max) { await run.wait(0.1); t += 0.1; } return cond(); }

ui.onStep = (i, step) => new Promise((resolve) => {
  begin();
  setBaseline(i);                       // 幂等：把整个场景直接摆到第 i 步开始时的状态
  run.go(async () => {
    try { if (step.micro !== undefined) showMicro(step.micro); await step.run(); }
    catch (e) { if (e !== CL.CANCEL) console.error('[step ' + i + '] ' + (e && e.stack ? e.stack : e)); }
    finally { resolve(); }
  });
});
ui.on('reset', () => { if (run) { run.cancel(); run = null; } setBaseline(-1); ui.resetSteps(); ui.sync(); ui.toggleMicro(false); goCam('all', 0.8); });
```

**状态基线（关键）**：用户可以点任意一步、也可以随时重置，所以 `setBaseline(i)` 必须不依赖动画历史，直接算出第 i 步开始时的全部状态：

- 仿真量按步骤直接赋值（如 `if (i >= 3) S.nCl2 = VDEAD / VMOL`），不要靠“跑到那一步”。
- 每个可变的物体都提供一个 `init()`（步骤开始时）和 `final()`（步骤完成后），基线里按 `i` 与步骤序号比较来调用。
- 隐藏的粒子、临时物体、气泡发生器、状态标签、图表都要在基线里清掉。
- `reset` 时还要 `ui.resetSteps(); ui.sync()`，把按钮文案、步骤列表、顶栏状态复位。

## 仿真与画面同步

- `stage.onUpdate((dt, realDt, time) => { if (dt > 0) simulate(dt); sync(dt, realDt, time); })`：`dt` 是仿真秒（受暂停/倍速影响），`realDt` 是真实秒。
- `simulate(dt)` 只改状态 `S`，不碰画面；`sync` 把 `S` 映射到液面、气体充盈、气流强度、气泡速率、火焰、读数、状态标签。
- 每帧都要 `update` 的对象：`GasVolume.update(time)`、`Particles.update(dt)`、`BubbleEmitter.update(dt)`、`Flow.update(dt)`、`Flame.update(time)`、`micro.update(realDt)`。
- 状态标签用去重封装，避免每帧重排 DOM：
  ```js
  const _status = {};
  const setStatus = (id, text, kind) => { const k = text + '|' + kind; if (_status[id] !== k) { _status[id] = k; ui.status(id, text, kind); } };
  ```
- 相机预设：`CAMS = { id: { box: [[minx,miny,minz],[maxx,maxy,maxz]], dir:[x,y,z], margin } }`，`goCam(id)` 调 `stage.viewBox` 并 `ui.setCam(id)`。
- 全景时隐藏密集的小标签（相机距离 ≥1.3 m 时 `setVisible(false)`）。
- 参数分支要覆盖真实实验里的错误操作（如关闭活塞、稀盐酸、尾气不吸收、插管倒吸），并给出状态标签/提示，而不是静默。

## 写实与可读性

- 颜色取真实物质的颜色：氯气黄绿 `0xb9d23c`，I₂ 遇淀粉蓝 `0x2244cc`，CuCl₂ 溶液蓝绿，FeCl₃ 溶液棕黄，AgCl 白色。
- 气体用 `container.gas({ color, density })` 自下而上充盈；浓度变化用 `setFill / setDensity / setColor`。
- 火焰类型与现象对应：钠黄焰、铜绿、氢气苍白；金属燃烧时同步生成白烟/棕黄烟/棕褐烟粒子和固体产物。
- 第二盏灯等辅助火焰的 `lightPower` ≤0.05，否则暖光会把气体染色。
- 现象出现的时刻调 `ui.reveal(i)` 或在 `run` 结束后由 UI 自动揭示；步骤卡里 `op`（操作）、`phen`（现象）、`why`（原理）、`eq`（方程式）都要写学生能看懂的话。

## 公式、思考题、微观

```js
ui.formulas([{ id: 'gen', cat: '制备', eq: 'MnO_2 + 4HCl{(浓)} ->[△] MnCl_2 + Cl_2↑ + 2H_2O', note: '…', micro: 'gen', cam: 'gen' }]);
ui.on('formula', (f) => { ui.highlightFormula(f.id); if (f.cam) goCam(f.cam); });
ui.on('micro', (f) => { if (f.micro) showMicro(f.micro, CL.formula(f.eq)); });
ui.qa([{ q: '…', a: '…' }]);
```

- `eq` 用 `CL.formula` 标记语法；`micro: false` 的条目不显示“微观过程”按钮。
- 新的微观反应：在 `assets/engine/60-micro.js` 的 `CL.MICRO.molecules` / `reactions` 里补充分子与原子映射（原子序号按 molecules 列表顺序、原子在分子内顺序全局编号）。

## 自动化验证

无头 Edge（软件渲染）跑全流程并截图：

```powershell
# 1 构建
python scripts/build_experiment.py assets/experiments/<id> --out <tmp>/dist/<id>.html
# 2 运行（需要 puppeteer-core 与本机 Edge/Chrome）
$env:W="1400"; $env:H="860"
node run.mjs <tmp>/dist/<id>.html <steps.json> <outDir>
```

- `steps.json` 是动作数组：`{ wait: ms }`、`{ eval: "表达式" }`、`{ shot: "name.png" }`、`{ click: "css 选择器" }`、`{ key: "…" }`。
- 无头软件渲染约 3 fps；把 `stage.timeScale` 调到 6~12 再跑（每帧仿真推进 ≤0.05 s × timeScale）。
- 判定标准：全流程 + 重置后 `errors: 0`；再逐张看截图确认现象与颜色。
- 参数分支测试：`ui.setParam(id, v)` 不触发事件，要再 `ui.bus.emit('param', id, v)`。
- 页面卡死（加载超时、console 不刷新）时用 CDP `Debugger.pause` 定位同步死循环。
- 暴露 `window.__lab`（状态与关键对象）和 `window.__ready = true` 供脚本读取。

## 常见坑

| 现象 | 原因 / 处理 |
|---|---|
| 跳步或重置后画面残留 | 某个状态没写进 `setBaseline`；气体 `setFill` 之类要无条件设置 |
| 标签整体偏移 | shell.html 里 id 重复（标签层与顶栏按钮同名） |
| 玻璃底出现放射状条纹 | 器皿底面与台面共面 → 用 `A.place`（`A.LIFT`） |
| 粉末/球冠看不见 | 从上方看到的是内凹面 → 材质 `side: THREE.DoubleSide` |
| 浅色陶瓷被主光烤成一片白 | 换更暗的材质色（`M.ceramic(0x8f8b84)`） |
| 试纸/布条颜色被气体冲淡 | 变色时降低瓶内气体 `fill` 与 `density`，并用更饱和的颜色 |
| 画面过曝 | 烟雾粒子 alpha 过高、火焰 `lightPower` 过大、辉光阈值过低 |
| 微观视窗不显示 | `ui.el.micro` 取到了同名的顶栏按钮（id 冲突） |
| 步骤卡里公式不渲染 | `eq` 里写了未注册的公式 id，或标记未闭合 |
