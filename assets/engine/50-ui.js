/* ============================================================================
 * ChemLab 3D 引擎 · 50-ui
 * 界面框架：顶栏控制、实验步骤（左）、参数/数据/公式/思考（右）、
 * 相机预设、状态提示、微观视窗、帮助
 * 全部为原生 DOM，无第三方 UI 库
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, h = CL.h;

  class UI {
    constructor(root, stage, o = {}) {
      this.root = root; this.stage = stage; this.bus = new CL.Emitter();
      const $ = (this.$ = (s) => root.querySelector(s));
      this.el = {
        main: $('#cl-main'), left: $('#cl-left'), right: $('#cl-right'), toast: $('#cl-toast'), hud: $('#cl-hud-top'), cams: $('#cl-cams'),
        tip: $('#cl-tip'), micro: $('#cl-micro-panel'), microView: $('#cl-micro-view'), microLabels: $('#cl-micro-labels'),
        microTitle: $('#cl-micro-title'), microCap: $('#cl-micro-cap'),
      };
      $('#cl-title').textContent = o.title || '';
      $('#cl-sub').textContent = o.subtitle || '';
      this.stepsDef = []; this.stepEls = []; this.current = -1;
      this.done = new Set(); this.revealed = new Set();
      this.auto = false; this._token = 0; this._autoRun = null;
      this.onStep = null;
      this.paramCtl = {}; this.readoutEl = {}; this.statusEl = {}; this.formulaById = {}; this.formulaEl = {};
      this.chartDef = null; this.chartData = []; this._chartT = 0;
      this.labelsOn = true; this.microOn = false;
      this._bind();
      this._buildTabs();
      this._applyResponsive();
      window.addEventListener('resize', () => this._applyResponsive());
    }
    on(evt, fn) { return this.bus.on(evt, fn); }

    /* ------------------------------ 顶栏与布局 ------------------------------ */
    _bind() {
      const $ = this.$, st = this.stage;
      const play = $('#cl-play');
      play.addEventListener('click', () => {
        st.paused = !st.paused;
        play.textContent = st.paused ? '▶' : '⏸';
        play.classList.toggle('is-on', st.paused);
      });
      $('#cl-speed').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        st.timeScale = +b.dataset.v;
        this._syncSpeed();
      });
      $('#cl-reset').addEventListener('click', () => this.bus.emit('reset'));
      const lb = $('#cl-labels');
      lb.addEventListener('click', () => {
        this.labelsOn = !this.labelsOn; st.labelsVisible = this.labelsOn;
        lb.classList.toggle('is-on', this.labelsOn);
      });
      $('#cl-micro').addEventListener('click', () => this.toggleMicro());
      $('#cl-micro-close').addEventListener('click', () => this.toggleMicro(false));
      $('#cl-quality').addEventListener('click', () => {
        const order = ['high', 'medium', 'low'];
        const q = order[(order.indexOf(st.quality) + 1) % 3];
        st.setQuality(q);
        this.toast('画质：' + { high: '高', medium: '中', low: '低' }[q] + (q === 'low' ? '（已关闭辉光）' : ''), 'info', 1300);
      });
      $('#cl-help').addEventListener('click', () => { $('#cl-help-overlay').hidden = false; });
      $('#cl-help-close').addEventListener('click', () => { $('#cl-help-overlay').hidden = true; });
      $('#cl-help-overlay').addEventListener('click', (e) => { if (e.target.id === 'cl-help-overlay') e.target.hidden = true; });
      $('#cl-toggle-left').addEventListener('click', () => this._setDrawer('left', !this.el.main.classList.contains('left-open')));
      $('#cl-toggle-right').addEventListener('click', () => this._setDrawer('right', !this.el.main.classList.contains('right-open')));
    }
    _setDrawer(side, open) {
      const m = this.el.main;
      m.classList.toggle(side + '-open', open);
      m.classList.toggle(side + '-closed', !open);
    }
    _applyResponsive() {
      const narrow = window.innerWidth <= 1024;
      if (narrow === this._narrow) return;
      this._narrow = narrow;
      this._setDrawer('left', !narrow);
      this._setDrawer('right', !narrow);
    }
    _syncSpeed() {
      this.$('#cl-speed').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === this.stage.timeScale));
    }
    /** 同步顶部按钮与引擎状态（重置后调用） */
    sync() {
      this._syncSpeed();
      const play = this.$('#cl-play');
      play.textContent = this.stage.paused ? '▶' : '⏸';
      play.classList.toggle('is-on', this.stage.paused);
    }

    _buildTabs() {
      const tabs = [{ id: 'params', label: '参数' }, { id: 'data', label: '数据' }, { id: 'formulas', label: '公式' }, { id: 'qa', label: '思考' }];
      const bar = h('div', { class: 'cl-tabs' });
      this.tabBody = h('div', { class: 'cl-tab-body' });
      this.tabBodies = {};
      for (const t of tabs) {
        bar.appendChild(h('button', { class: 'cl-tab', 'data-id': t.id, onclick: () => this.showTab(t.id) }, t.label));
        const pane = h('div', { hidden: true });
        this.tabBodies[t.id] = pane;
        this.tabBody.appendChild(pane);
      }
      this.el.right.append(bar, this.tabBody);
      this.showTab('params');
    }
    showTab(id) {
      this.el.right.querySelectorAll('.cl-tab').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
      for (const k in this.tabBodies) this.tabBodies[k].hidden = k !== id;
    }

    /* ------------------------------ 实验步骤 ------------------------------ */
    /** defs: [{ id, group, title, op, phen, why, eq:[方程式标记或公式 id], hold }] */
    steps(defs) {
      this.stepsDef = defs; this.stepEls = []; this.current = -1; this.done.clear(); this.revealed.clear();
      const L = this.el.left;
      L.innerHTML = '';
      this.autoBtn = h('button', { class: 'cl-btn cl-btn-sm cl-btn-primary', onclick: () => (this.auto ? this.stopAuto() : this.startAuto()) }, '▶ 自动演示');
      this.prog = h('i');
      const list = (this.stepList = h('ol', { class: 'cl-step-list' }));
      let group = null;
      defs.forEach((s, i) => {
        if (s.group && s.group !== group) { group = s.group; list.appendChild(h('li', { class: 'cl-step-group' }, group)); }
        const li = h('li', { class: 'cl-step', onclick: () => this.goto(i) }, h('span', { class: 'n' }, String(i + 1)), h('span', { class: 't' }, s.title));
        list.appendChild(li);
        this.stepEls.push(li);
      });
      this.card = h('div', { class: 'cl-step-card' });
      this.prevBtn = h('button', { class: 'cl-btn', onclick: () => this.prev() }, '← 上一步');
      this.nextBtn = h('button', { class: 'cl-btn cl-btn-primary', onclick: () => this.next() }, '下一步 →');
      L.append(h('div', { class: 'cl-steps-head' }, h('h2', null, '实验步骤'), this.autoBtn), h('div', { class: 'cl-progress' }, this.prog), list, this.card,
        h('div', { class: 'cl-step-nav' }, this.prevBtn, this.nextBtn));
      this._renderList(); this._renderCard();
    }
    _renderList() {
      this.stepEls.forEach((li, i) => {
        const done = this.done.has(i);
        li.classList.toggle('done', done);
        li.classList.toggle('current', i === this.current);
        li.querySelector('.n').textContent = done ? '✓' : String(i + 1);
      });
      this.prog.style.width = (this.stepsDef.length ? (this.done.size / this.stepsDef.length) * 100 : 0) + '%';
      const cur = this.stepEls[this.current];
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    }
    _renderCard() {
      const i = this.current, c = this.card;
      c.innerHTML = '';
      if (i < 0 || !this.stepsDef[i]) {
        c.appendChild(h('div', { class: 'cl-empty' }, '点击上方步骤开始实验，或点击“自动演示”按顺序播放。'));
        this.prevBtn.disabled = true;
        this.nextBtn.textContent = '下一步 →';
        return;
      }
      const s = this.stepsDef[i], revealed = this.revealed.has(i);
      const row = (k, text) => (text ? h('div', { class: 'cl-row' }, h('b', null, k), h('p', { html: text })) : null);
      const eqs = (s.eq || []).map((e) => (this.formulaById[e] ? this.formulaById[e].eq : e));
      c.append(
        h('div', { class: 'cl-card-title' }, h('span', { class: 'cl-badge' }, `步骤 ${i + 1}/${this.stepsDef.length}`), h('span', null, s.title)),
        row('操作', s.op),
        h('div', { class: 'cl-row cl-phen ' + (revealed ? 'revealed' : 'pending') }, h('b', null, '现象'), h('p', { html: revealed ? s.phen : '观察中……现象出现后会自动记录在这里' })),
        row('原理', s.why),
        eqs.length ? h('div', { class: 'cl-row' }, h('b', null, '方程'), h('div', { class: 'cl-eqs', html: eqs.map((e) => `<div>${CL.formula(e)}</div>`).join('') })) : null
      );
      c.scrollTop = 0;
      this.prevBtn.disabled = i === 0;
      this.nextBtn.textContent = i === this.stepsDef.length - 1 ? '↺ 重新开始' : '下一步 →';
    }
    /** 跳到第 i 步。实验方通过 ui.onStep(i, step) 接管进入步骤时的动作，可返回 Promise 表示步骤完成 */
    goto(i, o = {}) {
      if (!this.stepsDef.length) return;
      i = CL.clamp(i, 0, this.stepsDef.length - 1);
      const token = ++this._token;
      if (!o.auto) this._setAuto(false);
      this.current = i;
      this._renderList(); this._renderCard();
      const step = this.stepsDef[i];
      (async () => {
        const li = this.stepEls[i];
        li.classList.add('running');
        try { if (this.onStep) await this.onStep(i, step); } catch (e) { console.error(e); }
        if (token !== this._token) return;
        li.classList.remove('running');
        this.done.add(i); this.revealed.add(i);
        this._renderList(); this._renderCard();
        this.bus.emit('step-done', i, step);
        if (!this.auto) return;
        if (i >= this.stepsDef.length - 1) { this._setAuto(false); return; }
        const run = (this._autoRun = this.stage.uiRun());
        try { await run.wait(step.hold ?? 2.5); } catch (e) { return; }
        if (token === this._token && this.auto) this.goto(i + 1, { auto: true });
      })();
    }
    next() { if (this.current >= this.stepsDef.length - 1) this.goto(0); else this.goto(this.current + 1); }
    prev() { this.goto(Math.max(0, this.current - 1)); }
    startAuto() {
      if (!this.stepsDef.length) return;
      this._setAuto(true);
      this.goto(this.current < 0 || this.current >= this.stepsDef.length - 1 ? 0 : this.current, { auto: true });
    }
    stopAuto() { this._setAuto(false); this._token++; }
    _setAuto(on) {
      this.auto = on;
      if (this.autoBtn) this.autoBtn.textContent = on ? '⏸ 停止演示' : '▶ 自动演示';
      if (!on && this._autoRun) { this._autoRun.cancel(); this._autoRun = null; }
    }
    /** 揭示当前步骤的现象（可在动画进行到关键处时由实验方调用） */
    reveal(i = this.current) { if (i < 0) return; this.revealed.add(i); if (i === this.current) this._renderCard(); }
    /** 回到未开始状态 */
    resetSteps() {
      this._token++; this._setAuto(false);
      this.current = -1; this.done.clear(); this.revealed.clear();
      this._renderList(); this._renderCard();
      if (this.stepList) this.stepList.scrollTop = 0;
    }

    /* ------------------------------ 参数 ------------------------------ */
    /** groups: [{ title, items:[{id,type:'slider'|'toggle'|'select'|'buttons'|'note', ...}] }] */
    params(groups) {
      const pane = this.tabBodies.params;
      pane.innerHTML = '';
      for (const g of groups) {
        const box = h('div', { class: 'cl-group' }, g.title ? h('h3', null, g.title) : null);
        for (const it of g.items) box.appendChild(this._field(it));
        pane.appendChild(box);
      }
    }
    _field(it) {
      const wrap = h('div', { class: 'cl-field' });
      const emit = (v) => this.bus.emit('param', it.id, v, it);
      const ctl = (this.paramCtl[it.id] = { hint: null });
      if (it.type === 'slider') {
        const val = h('span', { class: 'v' });
        const fmtV = (v) => `${CL.fmt(v, it.digits ?? 1)} ${it.unit || ''}`;
        const input = h('input', { type: 'range', min: it.min, max: it.max, step: it.step ?? 1, value: it.value });
        input.addEventListener('input', () => { const v = +input.value; val.textContent = fmtV(v); emit(v); });
        val.textContent = fmtV(+it.value);
        wrap.append(h('div', { class: 'cl-field-top' }, h('span', null, it.label), val), input);
        ctl.set = (v) => { input.value = v; val.textContent = fmtV(+v); };
        ctl.get = () => +input.value;
      } else if (it.type === 'toggle') {
        const input = h('input', { type: 'checkbox' });
        input.checked = !!it.value;
        input.addEventListener('change', () => emit(input.checked));
        wrap.appendChild(h('div', { class: 'cl-inline' }, h('span', null, it.label), h('label', { class: 'cl-switch' }, input, h('span'))));
        ctl.set = (v) => { input.checked = !!v; };
        ctl.get = () => input.checked;
      } else if (it.type === 'select') {
        const seg = h('div', { class: 'cl-seg' });
        const btns = it.options.map((op) => {
          const b = h('button', { class: op.value === it.value ? 'on' : '', onclick: () => { btns.forEach((x) => x.classList.remove('on')); b.classList.add('on'); emit(op.value); } }, op.label);
          seg.appendChild(b);
          return b;
        });
        wrap.append(h('div', { class: 'cl-field-top' }, h('span', null, it.label)), seg);
        ctl.set = (v) => btns.forEach((b, i) => b.classList.toggle('on', it.options[i].value === v));
        ctl.get = () => { const i = btns.findIndex((b) => b.classList.contains('on')); return it.options[Math.max(0, i)].value; };
      } else if (it.type === 'buttons') {
        wrap.appendChild(h('div', { class: 'cl-field-top' }, h('span', null, it.label)));
        const row = h('div', { class: 'cl-btn-row' });
        for (const b of it.buttons) row.appendChild(h('button', { class: 'cl-btn cl-btn-sm', onclick: () => this.bus.emit('param', b.id || it.id, b.value, b) }, b.label));
        wrap.appendChild(row);
      } else if (it.type === 'note') {
        wrap.appendChild(h('div', { class: 'cl-hint', html: it.label }));
      }
      if (it.hint) {
        ctl.hint = h('div', { class: 'cl-hint' + (it.hintKind ? ' ' + it.hintKind : ''), html: it.hint });
        wrap.appendChild(ctl.hint);
      }
      return wrap;
    }
    /** 以程序方式设置控件值（不触发 param 事件） */
    setParam(id, v) { const c = this.paramCtl[id]; if (c && c.set) c.set(v); }
    getParam(id) { const c = this.paramCtl[id]; return c && c.get ? c.get() : undefined; }
    setHint(id, html, kind) {
      const c = this.paramCtl[id];
      if (!c || !c.hint) return;
      c.hint.innerHTML = html || '';
      c.hint.className = 'cl-hint' + (kind ? ' ' + kind : '');
    }

    /* ------------------------------ 数据 ------------------------------ */
    /** groups: [{ title, items:[{id,label,unit,wide}] }] */
    readouts(groups) {
      const pane = this.tabBodies.data;
      pane.innerHTML = '';
      for (const g of groups) {
        const box = h('div', { class: 'cl-group' }, g.title ? h('h3', null, g.title) : null);
        const grid = h('div', { class: 'cl-readouts' });
        for (const it of g.items) {
          const v = h('span', { class: 'v' }, '—');
          const boxEl = h('div', { class: 'cl-readout' + (it.wide ? ' wide' : '') }, h('div', { class: 'k' }, it.label), h('div', null, v, it.unit ? h('small', null, it.unit) : null));
          this.readoutEl[it.id] = { box: boxEl, v, text: '—', kind: '', wide: !!it.wide };
          grid.appendChild(boxEl);
        }
        box.appendChild(grid);
        pane.appendChild(box);
      }
      this.chartBox = h('div', { class: 'cl-chart', hidden: true });
      pane.appendChild(this.chartBox);
    }
    setReadout(id, text, kind = '') {
      const r = this.readoutEl[id];
      if (!r) return;
      if (r.text !== text) { r.text = text; r.v.textContent = text; }
      if (r.kind !== kind) { r.kind = kind; r.box.className = 'cl-readout' + (kind ? ' ' + kind : '') + (r.wide ? ' wide' : ''); }
    }
    /** def: { title, xLabel, yLabel, series:[{name,color}] } */
    chart(def) {
      this.chartDef = def; this.chartData = [];
      this.chartBox.innerHTML = '';
      this.chartBox.hidden = false;
      this.chartBox.append(h('div', { class: 't' }, def.title), (this.chartCanvas = h('canvas')));
    }
    clearChart() { this.chartData = []; this._drawChart(); }
    pushChart(x, ys, force) {
      const now = performance.now();
      if (!force && now - this._chartT < 180) return;
      this._chartT = now;
      this.chartData.push({ x, ys });
      if (this.chartData.length > 900) this.chartData.shift();
      this._drawChart();
    }
    _drawChart() {
      const cv = this.chartCanvas, def = this.chartDef;
      if (!cv || !def) return;
      const dpr = Math.min(2, global.devicePixelRatio || 1), w = cv.clientWidth || 300, hgt = cv.clientHeight || 150;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, hgt);
      const m = { l: 38, r: 10, t: 10, b: 22 }, pw = w - m.l - m.r, ph = hgt - m.t - m.b, d = this.chartData;
      let x0 = 0, x1 = 10, y1 = 1;
      if (d.length) {
        x0 = d[0].x; x1 = Math.max(x0 + 1, d[d.length - 1].x);
        for (const p of d) for (const v of p.ys) if (v > y1) y1 = v;
      }
      y1 *= 1.1;
      const X = (x) => m.l + ((x - x0) / (x1 - x0)) * pw, Y = (y) => m.t + ph - (y / y1) * ph;
      g.strokeStyle = '#e6eaee'; g.lineWidth = 1; g.fillStyle = '#8b96a3'; g.font = '10.5px sans-serif';
      for (let i = 0; i <= 4; i++) {
        const y = m.t + (ph * i) / 4, v = y1 * (1 - i / 4);
        g.beginPath(); g.moveTo(m.l, y); g.lineTo(w - m.r, y); g.stroke();
        g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(CL.fmt(v, v >= 100 ? 0 : 1), m.l - 5, y);
      }
      g.textAlign = 'center'; g.textBaseline = 'top';
      for (let i = 0; i <= 4; i++) { const x = m.l + (pw * i) / 4; g.fillText(CL.fmt(x0 + ((x1 - x0) * i) / 4, 0) + (i === 4 ? ' ' + (def.xLabel || '') : ''), x, m.t + ph + 5); }
      g.save(); g.translate(10, m.t + ph / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(def.yLabel || '', 0, 0); g.restore();
      def.series.forEach((s, si) => {
        g.strokeStyle = s.color; g.lineWidth = 1.8; g.lineJoin = 'round';
        g.beginPath();
        d.forEach((p, i) => { const x = X(p.x), y = Y(p.ys[si] || 0); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.stroke();
      });
      let lx = m.l + 4;
      def.series.forEach((s) => {
        g.fillStyle = s.color; g.fillRect(lx, m.t + 3, 10, 3);
        g.fillStyle = '#52606d'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(s.name, lx + 14, m.t - 1);
        lx += 26 + g.measureText(s.name).width;
      });
    }

    /* ------------------------------ 方程式 ------------------------------ */
    /** list: [{ id, cat, eq, note, micro:true|false }] */
    formulas(list) {
      this.formulaById = {}; this.formulaEl = {};
      const pane = this.tabBodies.formulas;
      pane.innerHTML = '';
      const cats = [];
      for (const f of list) { if (!cats.includes(f.cat)) cats.push(f.cat); this.formulaById[f.id] = f; }
      for (const cat of cats) {
        const box = h('div', { class: 'cl-group' }, h('h3', null, cat));
        for (const f of list.filter((x) => x.cat === cat)) {
          const el = h('div', { class: 'cl-f', onclick: () => this.bus.emit('formula', f) },
            h('div', { class: 'cl-f-eq', html: CL.formula(f.eq) }),
            f.note ? h('div', { class: 'cl-f-note', html: f.note }) : null,
            h('div', { class: 'cl-f-actions' },
              f.micro !== false ? h('button', { class: 'cl-btn cl-btn-sm', onclick: (e) => { e.stopPropagation(); this.bus.emit('micro', f); } }, '微观过程') : null,
              h('button', { class: 'cl-btn cl-btn-sm', onclick: (e) => { e.stopPropagation(); this.bus.emit('formula', f); } }, '定位装置')));
          this.formulaEl[f.id] = el;
          box.appendChild(el);
        }
        pane.appendChild(box);
      }
      if (this.current >= 0) this._renderCard();
    }
    highlightFormula(id) {
      for (const k in this.formulaEl) this.formulaEl[k].classList.toggle('on', k === id);
      if (id && this.formulaEl[id]) this.formulaEl[id].scrollIntoView({ block: 'nearest' });
    }

    /* ------------------------------ 思考题 ------------------------------ */
    qa(list) {
      const pane = this.tabBodies.qa;
      pane.innerHTML = '';
      pane.appendChild(h('div', { class: 'cl-empty' }, '点击问题展开答案。'));
      for (const q of list) {
        pane.appendChild(h('div', { class: 'cl-qa', onclick: (e) => e.currentTarget.classList.toggle('open') },
          h('div', { class: 'q' }, h('span', { html: q.q })), h('div', { class: 'a', html: q.a })));
      }
    }

    /* ------------------------------ 舞台叠加层 ------------------------------ */
    /** 相机预设：[{id,label}]，点击时触发 camera 事件 */
    cameras(list) {
      this.el.cams.innerHTML = '';
      for (const c of list) this.el.cams.appendChild(h('button', { 'data-id': c.id, onclick: () => this.bus.emit('camera', c.id) }, c.label));
    }
    setCam(id) { this.el.cams.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id)); }
    tip(text) { this.el.tip.textContent = text; }
    /** 画面左上角的常驻状态标签 */
    status(id, text, kind = '') {
      let el = this.statusEl[id];
      if (!el) { el = this.statusEl[id] = h('div', { class: 'cl-chip' }, h('i'), h('span')); this.el.hud.appendChild(el); }
      el.className = 'cl-chip ' + kind;
      el.lastChild.textContent = text;
    }
    clearStatus(id) { const el = this.statusEl[id]; if (el) { el.remove(); delete this.statusEl[id]; } }
    toast(html, kind = 'info', ms = 2600) {
      const t = this.el.toast;
      t.className = 'cl-toast show ' + kind;
      t.innerHTML = html;
      clearTimeout(this._tt);
      this._tt = setTimeout(() => t.classList.remove('show'), ms);
    }
    /** 微观视窗开关 */
    toggleMicro(force) {
      this.microOn = force ?? !this.microOn;
      this.el.micro.hidden = !this.microOn;
      this.$('#cl-micro').classList.toggle('is-on', this.microOn);
      if (this.stage.inset) this.stage.inset.visible = this.microOn;
      this.bus.emit('micro-toggle', this.microOn);
    }
    microShow(title, cap) {
      this.el.microTitle.innerHTML = title;
      this.el.microCap.innerHTML = cap;
      if (!this.microOn) this.toggleMicro(true);
    }
  }
  CL.UI = UI;

  /* ------------------------------ 启动入口 ------------------------------ */
  CL.startExperiment = function (o = {}) {
    const canvas = document.getElementById('cl-canvas');
    let stage;
    try {
      stage = new CL.Stage(canvas, {
        container: document.getElementById('cl-stage'), labelLayer: document.getElementById('cl-label-layer'),
        quality: o.quality || 'high', bloom: o.bloom !== false, fov: o.fov, background: o.background,
      });
    } catch (e) {
      const f = document.getElementById('cl-fatal');
      f.hidden = false;
      f.innerHTML = '无法初始化 WebGL2 渲染环境。<br>请使用较新版本的 Chrome / Edge / Firefox，并确认浏览器已开启硬件加速。';
      throw e;
    }
    CL.stage = stage;
    stage.setQuality(o.quality || 'high');
    const ui = new CL.UI(document.getElementById('app'), stage, o);
    stage.start();
    return { stage, ui };
  };
})(window);
