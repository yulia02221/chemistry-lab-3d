/* ============================================================================
 * ChemLab 3D 引擎 · 10-stage
 * 舞台：WebGL2 渲染器、相机与轨道控制、程序化环境光照、灯光与阴影、
 *       辉光后期、渲染循环、玻璃器皿的透明排序、3D 锚定标签、拾取
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, T = global.THREE;
  const { clamp, ease } = CL;

  /* 程序化实验室环境（仅用于生成反射贴图，不出现在画面里） */
  function makeLabEnvironment(renderer) {
    const s = new T.Scene();
    const basic = (color, k = 1) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: T.DoubleSide });
    const room = new T.Mesh(new T.BoxGeometry(14, 7, 14), new T.MeshBasicMaterial({ color: 0x9aa1a8, side: T.BackSide }));
    room.position.y = 3;
    s.add(room);
    const floor = new T.Mesh(new T.PlaneGeometry(14, 14), basic(0x34373a));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.48; s.add(floor);
    const panel = (w, hgt, color, k, pos, look) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, hgt), basic(color, k));
      m.position.copy(pos); m.lookAt(look); s.add(m);
    };
    const V = (x, y, z) => new T.Vector3(x, y, z);
    panel(6.0, 0.55, 0xffffff, 10, V(0, 2.9, 0.5), V(0, 0, 0.5));           // 通风橱顶部长条灯
    panel(1.8, 1.3, 0xfff0dd, 5.5, V(-3.4, 2.1, 3.2), V(0, 0.3, 0));         // 左前柔光箱（暖）
    panel(1.5, 1.1, 0xe2eeff, 3.6, V(3.6, 1.9, 2.8), V(0, 0.3, 0));          // 右前柔光箱（冷）
    panel(2.2, 1.7, 0xd8e8ff, 2.6, V(-6.8, 2.2, -1.0), V(0, 1, 0));          // 左侧窗
    panel(9, 3.4, 0xf3f5f6, 1.15, V(0, 1.8, -6.9), V(0, 1.8, 0));            // 背后白瓷砖墙
    const pmrem = new T.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(s, 0.035, 0.1, 40).texture;
    pmrem.dispose();
    s.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return tex;
  }

  const QUALITY = {
    high: { pixelRatio: 2, shadow: 2048, bloom: true },
    medium: { pixelRatio: 1.5, shadow: 1024, bloom: true },
    low: { pixelRatio: 1, shadow: 1024, bloom: false },
  };

  class Stage {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {object} opts { container, labelLayer, quality, bloom, fov, background }
     */
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.opts = Object.assign({ quality: 'high', bloom: true, fov: 34, background: 0xe6eaed, maxDistance: 6 }, opts);
      this.container = opts.container || canvas.parentElement;
      this.labelLayer = opts.labelLayer || null;

      const renderer = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }));
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFShadowMap;

      this.scene = new T.Scene();
      this.scene.background = new T.Color(this.opts.background);
      this.scene.environment = makeLabEnvironment(renderer);
      this.scene.environmentIntensity = 0.85;

      this.camera = new T.PerspectiveCamera(this.opts.fov, 1, 0.03, 60);
      this.camera.position.set(0.1, 0.7, 2.4);
      const controls = (this.controls = new T.OrbitControls(this.camera, canvas));
      controls.target.set(0.1, 0.16, 0);
      controls.enableDamping = true;
      controls.dampingFactor = 0.09;
      controls.minDistance = 0.18;
      controls.maxDistance = this.opts.maxDistance;
      controls.maxPolarAngle = Math.PI * 0.497;
      controls.zoomSpeed = 0.9;
      controls.rotateSpeed = 0.75;
      controls.addEventListener('start', () => { if (this._camRun) this._camRun.cancel(); });

      this._setupLights();
      this._setupPost();

      /* 时间：realTime 走真实秒；time 走仿真秒（受暂停与倍速影响） */
      this.realTime = 0; this.time = 0; this.timeScale = 1; this.paused = false;
      this.uiRuns = new Set(); this.simRuns = new Set();
      this.updaters = []; this.glassUnits = []; this.labels = []; this.pickables = [];
      this.labelsVisible = true;
      this.onPick = null;
      this.inset = null;
      this._last = performance.now();
      this._tmpV = new T.Vector3();

      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.container);
      this.resize();
      this._setupPicking();
    }

    _setupLights() {
      const s = this.scene;
      this.hemi = new T.HemisphereLight(0xffffff, 0x8b9097, 0.5);
      s.add(this.hemi);
      const key = (this.keyLight = new T.DirectionalLight(0xfff2e0, 2.3));
      key.position.set(-1.5, 2.7, 2.3);
      key.target.position.set(0.15, 0.1, 0);
      key.castShadow = true;
      const sc = key.shadow.camera;
      sc.left = -1.5; sc.right = 1.5; sc.top = 1.1; sc.bottom = -0.9; sc.near = 0.5; sc.far = 8;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
      s.add(key, key.target);
      const fill = (this.fillLight = new T.DirectionalLight(0xdbe8ff, 0.65));
      fill.position.set(2.4, 1.7, 1.9);
      s.add(fill);
    }

    _setupPost() {
      const r = this.renderer;
      const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
      this.composer = new T.EffectComposer(r, rt);
      this.composer.addPass(new T.RenderPass(this.scene, this.camera));
      this.bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.2, 0.5, 0.96);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new T.OutputPass());
    }

    setQuality(q) {
      const cfg = QUALITY[q] || QUALITY.high;
      this.quality = q;
      this.pixelRatio = Math.min(global.devicePixelRatio || 1, cfg.pixelRatio);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.bloomOn = cfg.bloom && this.opts.bloom;
      const key = this.keyLight;
      if (key.shadow.mapSize.x !== cfg.shadow) {
        key.shadow.mapSize.set(cfg.shadow, cfg.shadow);
        if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      }
      this.resize();
    }

    resize() {
      const w = Math.max(2, this.container.clientWidth), hgt = Math.max(2, this.container.clientHeight);
      this.width = w; this.height = hgt;
      if (!this.pixelRatio) { this.quality = this.quality || this.opts.quality; this.pixelRatio = Math.min(global.devicePixelRatio || 1, (QUALITY[this.quality] || QUALITY.high).pixelRatio); this.renderer.setPixelRatio(this.pixelRatio); this.bloomOn = (QUALITY[this.quality] || QUALITY.high).bloom && this.opts.bloom; }
      this.renderer.setSize(w, hgt, false);
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(w, hgt);
      this.camera.aspect = w / hgt;
      this.camera.updateProjectionMatrix();
      if (this.onResize) this.onResize(w, hgt);
    }

    /* ------------------------------ 运行 ------------------------------ */
    start() {
      this.renderer.setAnimationLoop((now) => this._frame(now));
    }
    stop() { this.renderer.setAnimationLoop(null); }

    /** 真实时间调度（相机运动、UI 动画）：不受暂停和倍速影响 */
    uiRun() { const r = new CL.Run(); this.uiRuns.add(r); return r; }
    /** 仿真时间调度（实验过程动画）：受暂停和倍速影响 */
    simRun() { const r = new CL.Run(); this.simRuns.add(r); return r; }
    /** 注册每帧回调 fn(dt, realDt, time)；返回取消函数 */
    onUpdate(fn) { this.updaters.push(fn); return () => { const i = this.updaters.indexOf(fn); if (i >= 0) this.updaters.splice(i, 1); }; }

    _frame(now) {
      const realDt = Math.min(0.05, Math.max(0, (now - this._last) / 1000));
      this._last = now;
      this.realTime += realDt;
      const dt = this.paused ? 0 : realDt * this.timeScale;
      this.time += dt;
      this.controls.update();
      for (const r of this.uiRuns) r.update(this.realTime);
      for (const r of this.simRuns) r.update(this.time);
      for (const fn of this.updaters) fn(dt, realDt, this.time);
      this._sortGlass();
      this._updateLabels();
      this._render();
    }

    _render() {
      const r = this.renderer;
      if (this.bloomOn) this.composer.render();
      else r.render(this.scene, this.camera);
      const ins = this.inset;
      if (ins && ins.visible) {
        const c = this.container.getBoundingClientRect(), b = ins.el.getBoundingClientRect();
        const x = b.left - c.left, y = b.top - c.top, w = b.width, hgt = b.height;
        if (w > 4 && hgt > 4) {
          const by = this.height - y - hgt;
          r.setScissorTest(true);
          r.setScissor(x, by, w, hgt);
          r.setViewport(x, by, w, hgt);
          ins.camera.aspect = w / hgt;
          ins.camera.updateProjectionMatrix();
          r.render(ins.scene, ins.camera);
          r.setScissorTest(false);
          r.setViewport(0, 0, this.width, this.height);
        }
      }
    }

    /* ------------------------------ 相机 ------------------------------ */
    /** 平滑移动相机到指定位置并看向目标点 */
    focus(target, pos, dur = 1.0) {
      if (this._camRun) this._camRun.cancel();
      const t0 = this.controls.target.clone(), p0 = this.camera.position.clone();
      const t1 = target.clone(), p1 = pos.clone();
      const run = (this._camRun = this.uiRun());
      return run.tween(dur, (k) => {
        this.controls.target.lerpVectors(t0, t1, k);
        this.camera.position.lerpVectors(p0, p1, k);
      }, ease.inOut).catch(() => {});
    }

    /** 让相机沿 dir 方向后退到刚好容纳 box（自动适配画布宽高比） */
    viewBox(box, o = {}) {
      const dir = (o.dir || new T.Vector3(0.12, 0.32, 1)).clone().normalize();
      const margin = o.margin ?? 1.12;
      const center = box.getCenter(new T.Vector3());
      if (o.center) center.copy(o.center);
      const fwd = dir.clone().negate();
      const right = new T.Vector3().crossVectors(fwd, new T.Vector3(0, 1, 0)).normalize();
      const up = new T.Vector3().crossVectors(right, fwd).normalize();
      const tv = Math.tan((this.camera.fov * Math.PI) / 360);
      const th = tv * this.camera.aspect;
      let d = 0;
      for (let i = 0; i < 8; i++) {
        const c = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
        const x = Math.abs(c.dot(right)), y = Math.abs(c.dot(up)), z = c.dot(dir);
        d = Math.max(d, x / th + z, y / tv + z);
      }
      d = Math.max(d * margin, this.controls.minDistance);
      return this.focus(center, center.clone().addScaledVector(dir, d), o.dur ?? 1.0);
    }

    /* ------------------------------ 玻璃透明排序 ------------------------------
     * 每个玻璃器皿单元拆成「后壁 → 内容物 → 前壁」三层；每帧按单元到相机的
     * 距离从远到近分配 renderOrder，保证前后遮挡关系正确。
     * ---------------------------------------------------------------------- */
    registerGlass(unit) { this.glassUnits.push(unit); return unit; }
    unregisterGlass(unit) { const i = this.glassUnits.indexOf(unit); if (i >= 0) this.glassUnits.splice(i, 1); }
    _sortGlass() {
      const cam = this.camera.position, v = this._tmpV;
      const units = this.glassUnits;
      for (const u of units) {
        u.anchor.getWorldPosition(v);
        u._d = v.distanceToSquared(cam);
      }
      units.sort((a, b) => b._d - a._d);
      for (let i = 0; i < units.length; i++) {
        const base = 10 + i * 10, u = units[i];
        for (const o of u.back) o.renderOrder = base;
        for (const o of u.mid) o.renderOrder = base + 1 + (o.userData.subOrder || 0);
        for (const o of u.front) o.renderOrder = base + 2;
      }
    }

    /* ------------------------------ 标签 ------------------------------ */
    addLabel(o) {
      if (!this.labelLayer) return null;
      const el = CL.h('div', { class: 'cl-label ' + (o.cls || '') }, o.text || '');
      if (o.onClick) { el.classList.add('is-clickable'); el.addEventListener('click', o.onClick); }
      this.labelLayer.appendChild(el);
      const L = {
        el, pos: o.pos ? o.pos.clone() : new T.Vector3(), object: o.object || null, offset: o.offset ? o.offset.clone() : null,
        dy: o.dy ?? 16, visible: true, alwaysOnTop: !!o.alwaysOnTop,
        setText(t) { el.textContent = t; },
        setVisible(v) { L.visible = v; },
        remove() { el.remove(); const i = this.labels.indexOf(L); if (i >= 0) this.labels.splice(i, 1); },
      };
      this.labels.push(L);
      return L;
    }
    _updateLabels() {
      if (!this.labelLayer) return;
      const v = this._tmpV, w = this.width, hgt = this.height;
      for (const L of this.labels) {
        const el = L.el;
        if (L.object) { L.object.getWorldPosition(v); if (L.offset) v.add(L.offset); } else v.copy(L.pos);
        v.project(this.camera);
        const show = this.labelsVisible && L.visible && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        if (show !== L._shown) { L._shown = show; el.style.display = show ? '' : 'none'; }
        if (!show) continue;
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * hgt;
        el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,calc(-100% - ${L.dy}px))`;
        el.style.zIndex = L.alwaysOnTop ? 5 : 1;
      }
    }

    /* ------------------------------ 拾取 ------------------------------ */
    _setupPicking() {
      const cv = this.canvas, rc = (this.raycaster = new T.Raycaster());
      let down = null, lastHover = 0;
      const pick = (e) => {
        const b = cv.getBoundingClientRect();
        const ndc = new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
        rc.setFromCamera(ndc, this.camera);
        const hits = rc.intersectObjects(this.pickables, true);
        for (const hit of hits) {
          let o = hit.object;
          while (o && !o.userData.pick) o = o.parent;
          if (o) return { info: o.userData.pick, object: o, point: hit.point };
        }
        return null;
      };
      cv.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
      cv.addEventListener('pointerup', (e) => {
        if (!down) return;
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        down = null;
        if (dx * dx + dy * dy > 36) return;
        const hit = pick(e);
        if (hit && this.onPick) this.onPick(hit.info, hit, false);
        else if (!hit && this.onPick) this.onPick(null, null, false);
      });
      cv.addEventListener('pointermove', (e) => {
        const now = performance.now();
        if (now - lastHover < 60) return;
        lastHover = now;
        const hit = pick(e);
        cv.style.cursor = hit ? 'pointer' : 'grab';
        if (this.onPick) this.onPick(hit ? hit.info : null, hit, true);
      });
    }

    /** 让物体可被点击：info 会传给 stage.onPick */
    makePickable(obj, info) { obj.userData.pick = info; this.pickables.push(obj); return obj; }

    /* ------------------------------ 画中画（微观视窗） ------------------------------ */
    setInset(el, scene, camera) {
      this.inset = el ? { el, scene, camera, visible: true } : null;
    }

    /** 若干物体的合并包围盒 */
    static boxOf(...objs) {
      const box = new T.Box3();
      for (const o of objs.flat()) {
        if (!o) continue;
        o.updateWorldMatrix(true, true);
        box.expandByObject(o);
      }
      return box;
    }
  }

  CL.Stage = Stage;
})(window);
