---
name: chemistry-lab-3d
description: 用 three.js + WebGL2 搭建 3D 可交互、可演示、可调参数的化学实验页面（单文件 HTML，可离线打开）。当用户要求制作、修改或演示 3D 化学实验、虚拟化学实验室、实验装置仿真（如氯气制备与性质验证），或需要把某个化学实验做成可交互网页时使用。
---

# Chemistry Lab 3D

用 ChemLab 3D 引擎（three.js r187 + WebGL2）把一个化学实验做成单文件 HTML：写实材质的 3D 装置、分步演示、参数可调、仿真数据、方程式面板、思考题和微观球棍动画。

## 资源

| 路径 | 用途 |
|---|---|
| `assets/engine/*.js` | 引擎：舞台、材质、器材、现象、界面、微观视窗（7 个脚本，按文件名顺序加载） |
| `assets/template/` | 页面骨架 `shell.html` 与 `style.css` |
| `assets/vendor/three.iife.min.js` | 打包好的 three.js（全局 `THREE`） |
| `assets/experiments/<id>/` | 每个实验一个 `experiment.js` + `meta.json` |
| `scripts/build_experiment.py` | 把引擎与实验合成单文件 HTML |
| `references/engine-api.md` | 引擎 API（写实验前必读） |
| `references/experiment-guide.md` | 编写新实验的结构、步骤基线、验证方法、常见坑 |
| `references/chlorine.md` | 氯气实验的装置、步骤、仿真模型、方程式与教学要点 |

## 工作流

### 1. 明确实验内容

先确定：装置与仪器、实验步骤（每步的操作/现象/原理/方程式）、可调参数及错误操作分支、涉及的方程式、思考题。有不确定的化学事实先查证再写进页面。

### 2. 构建已有实验

```powershell
python scripts/build_experiment.py assets/experiments/<id> --out <输出.html>
```

已有实验：`chlorine`（氯气的实验室制备与性质验证）。构建前先读 `references/chlorine.md`。

### 3. 新增或修改实验

1. 读 `references/engine-api.md` 与 `references/experiment-guide.md`。
2. 以 `assets/experiments/chlorine/experiment.js` 为范例写 `assets/experiments/<新id>/experiment.js` 和 `meta.json`。
3. 需要新的微观反应时，在 `assets/engine/60-micro.js` 的 `CL.MICRO` 中补充分子与原子映射。
4. 构建后按 `references/experiment-guide.md` 的“自动化验证”跑全流程 + 重置 + 参数分支，要求 `errors: 0`，并逐张查看截图确认现象。

### 4. 交付

- 把构建出的 HTML 复制到用户指定目录（未指定时放当前项目目录），文件名用实验中文名或实验 id。
- 用户要在线链接时发布为在线页面并把链接连同本地文件一起交付。
- 交付时说明：实验内容、步骤数、可调参数、已验证范围。

## 约定

- 场景单位为米，台面 y=0；全景宽度 ≤1.6 m。
- 颜色与现象按真实物质取色；每个步骤都要有“操作 / 现象 / 原理 / 方程”。
- 每个可变状态都要写进状态基线 `setBaseline(i)`，保证跳步和重置后画面正确。
- 错误操作（泄漏、倒吸、压强升高、试剂不对）要给出可见的警告，而不是静默。
- 实验脚本末尾暴露 `window.__lab` 与 `window.__ready = true`，便于自动化验证。
