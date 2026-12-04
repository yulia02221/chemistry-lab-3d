/* ============================================================================
 * ChemLab 3D 引擎 · 00-core
 * 命名空间、数学工具、调度器（Run）、化学式渲染、DOM 小工具
 * 依赖：全局 THREE（预构建 IIFE 包）
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = (global.ChemLab = global.ChemLab || {});
  const T = global.THREE;
  CL.T = T;
  CL.VERSION = '1.0.0';

  /* ------------------------------ 数学工具 ------------------------------ */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  /** 与帧率无关的指数趋近：cur 以速率 lambda 靠近 target */
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  const ease = {
    linear: (t) => t,
    in: (t) => t * t * t,
    out: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    sine: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
    back: (t) => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
  };
  /** 可复现的伪随机数（mulberry32），用于摆放颗粒等需要确定性的地方 */
  const rng = (seed = 1) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  Object.assign(CL, { clamp, lerp, smoothstep, damp, ease, rng });

  /* ------------------------------ 调度器 Run ------------------------------
   * Run 管理一组按时间推进的补间/等待/回调。取消时所有挂起的 Promise 都被
   * reject(CANCEL)，从而让 `await` 序列立刻中断（配合 run.go 使用）。
   * ---------------------------------------------------------------------- */
  const CANCEL = Symbol('ChemLab.CANCEL');
  class Run {
    constructor() { this.items = []; this.dead = false; }
    get active() { return this.items.length > 0; }
    /** 在 dur 秒内把 k 从 0 推到 1（easing 之后），每帧调用 fn(k) */
    tween(dur, fn, easing) {
      if (this.dead) return Promise.reject(CANCEL);
      return new Promise((resolve, reject) => {
        if (dur <= 0) { fn(1, 1); resolve(); return; }
        this.items.push({ t0: null, dur, fn, easing: easing || ease.inOut, resolve, reject });
      });
    }
    wait(dur) { return this.tween(dur, () => {}, ease.linear); }
    call(fn) {
      if (this.dead) return Promise.reject(CANCEL);
      return new Promise((resolve) => resolve(fn()));
    }
    update(time) {
      if (this.dead) return;
      const items = this.items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.t0 === null) it.t0 = time;
        const k = clamp((time - it.t0) / it.dur);
        try { it.fn(it.easing(k), k); } catch (e) { console.error(e); }
        if (k >= 1) it.done = true;
      }
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].done) { const it = items[i]; items.splice(i, 1); it.resolve(); }
      }
    }
    cancel() {
      if (this.dead) return;
      this.dead = true;
      const items = this.items.splice(0);
      for (const it of items) it.reject(CANCEL);
    }
    /** 执行一个 async 序列；被取消时安静退出 */
    go(fn) {
      (async () => {
        try { await fn(this); } catch (e) { if (e !== CANCEL) console.error(e); }
      })();
    }
  }
  CL.Run = Run;
  CL.CANCEL = CANCEL;

  /* ------------------------------ 化学式渲染 ------------------------------
   * 标记语法：
   *   H_2O            下标          Cl^- / Fe^{3+}   上标（电荷）
   *   ->              反应箭头      ->[△]            箭头上方标条件
   *   <=>             可逆反应      <=>[光照]        可逆反应 + 条件
   *   {(浓)} {(g)}    状态/浓度标注  ↑ ↓ 直接书写
   * ---------------------------------------------------------------------- */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESC[c]);
  const ARROW_SVG =
    '<svg class="cl-arrow" viewBox="0 0 44 12" width="44" height="12" aria-hidden="true">' +
    '<path d="M1 6.2H41M36 2.6L42.5 6.2L36 9.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const REV_SVG =
    '<svg class="cl-arrow" viewBox="0 0 44 14" width="44" height="14" aria-hidden="true">' +
    '<path d="M1 4.6H41M36 1.6L42 4.6M43 9.6H3M8 12.6L2 9.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function formula(src) {
    let out = '', i = 0;
    const arrow = (cond, rev) =>
      '<span class="cl-rxn">' + (cond ? '<span class="cl-rxn-cond">' + esc(cond) + '</span>' : '') + (rev ? REV_SVG : ARROW_SVG) + '</span>';
    while (i < src.length) {
      const c = src[i];
      if ((c === '_' || c === '^') && (src[i + 1] === '{' ? src.indexOf('}', i + 1) > 0 : /[0-9+\-−]/.test(src[i + 1] || ''))) {
        let body = '', j = i + 1;
        if (src[j] === '{') { const k = src.indexOf('}', j); body = src.slice(j + 1, k); i = k + 1; }
        else { while (j < src.length && /[0-9+\-−]/.test(src[j])) body += src[j++]; i = j; }
        const tag = c === '_' ? 'sub' : 'sup';
        out += '<' + tag + '>' + esc(body) + '</' + tag + '>';
      } else if (c === '-' && src[i + 1] === '>') {
        let j = i + 2, cond = '';
        if (src[j] === '[' && src.indexOf(']', j) > 0) { const k = src.indexOf(']', j); cond = src.slice(j + 1, k); j = k + 1; }
        out += arrow(cond, false); i = j;
      } else if (src.slice(i, i + 3) === '<=>') {
        let j = i + 3, cond = '';
        if (src[j] === '[' && src.indexOf(']', j) > 0) { const k = src.indexOf(']', j); cond = src.slice(j + 1, k); j = k + 1; }
        out += arrow(cond, true); i = j;
      } else if (c === '{' && src[i + 1] === '(' && src.indexOf(')}', i) > 0) {
        const k = src.indexOf(')}', i);
        out += '<span class="cl-state">(' + esc(src.slice(i + 2, k)) + ')</span>';
        i = k + 2;
      } else {
        let j = i;
        if ('_^-<={'.includes(c)) j = i + 1;                 // 孤立标记：按普通字符输出，避免原地打转
        else while (j < src.length && !'_^-<={'.includes(src[j])) j++;
        out += esc(src.slice(i, j));
        i = j;
      }
    }
    return out;
  }
  CL.formula = formula;
  CL.esc = esc;

  /* ------------------------------ DOM 小工具 ------------------------------ */
  /** h('div', {class:'x', onclick:fn, html:'...'}, child, 'text') */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  CL.h = h;

  /** 数值格式化：固定小数位，自动去掉多余的 0 */
  const fmt = (x, digits = 2) => {
    if (!isFinite(x)) return '—';
    const s = Number(x).toFixed(digits);
    return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  };
  CL.fmt = fmt;

  /** 简易事件总线 */
  class Emitter {
    constructor() { this._h = {}; }
    on(evt, fn) { (this._h[evt] = this._h[evt] || []).push(fn); return () => this.off(evt, fn); }
    off(evt, fn) { const a = this._h[evt]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
    emit(evt, ...args) { (this._h[evt] || []).forEach((fn) => fn(...args)); }
  }
  CL.Emitter = Emitter;
})(window);
