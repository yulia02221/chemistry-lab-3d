/* ============================================================================
 * ChemLab 3D 引擎 · 60-micro
 * 微观视窗：用球棍模型演示反应前后原子的重新组合（原子种类、数目不变）
 * 数据格式见文件末尾 CL.MICRO
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, T = global.THREE;
  const { lerp, smoothstep, clamp } = CL;
  const UP = new T.Vector3(0, 1, 0);

  class Micro {
    constructor() {
      this.scene = new T.Scene();
      this.scene.background = new T.Color(0x10151c);
      this.camera = new T.PerspectiveCamera(28, 1.6, 0.1, 100);
      this.camera.position.set(0, 0.9, 12);
      this.camera.lookAt(0, 0, 0);
      const st = CL.stage;
      if (st) { this.scene.environment = st.scene.environment; this.scene.environmentIntensity = 0.75; }
      this.scene.add(new T.HemisphereLight(0xffffff, 0x334455, 0.9));
      const d = new T.DirectionalLight(0xffffff, 2.2);
      d.position.set(-4, 6, 8);
      this.scene.add(d);
      this.root = new T.Group();
      this.scene.add(this.root);
      this.atoms = []; this.bonds = []; this.labels = [];
      this.labelLayer = null;
      this.rx = null; this.t = 0; this.period = 7.5;
      this._v = new T.Vector3(); this._d = new T.Vector3();
      this.sphereGeo = new T.SphereGeometry(1, 28, 20);
      this.bondGeo = new T.CylinderGeometry(1, 1, 1, 14, 1, true);
    }
    setLabelLayer(el) { this.labelLayer = el; }
    clear() {
      for (const a of this.atoms) { this.root.remove(a.mesh); a.mesh.material.dispose(); }
      for (const b of this.bonds) { this.root.remove(b.mesh); b.mesh.material.dispose(); }
      for (const l of this.labels) l.el.remove();
      this.atoms = []; this.bonds = []; this.labels = []; this.rx = null;
    }
    /** 播放指定反应（CL.MICRO.reactions 的键） */
    play(id) {
      const rx = CL.MICRO.reactions[id];
      if (!rx) return false;
      this.clear();
      const DB = CL.MICRO, R = rx.reactants.map((n) => DB.molecules[n]), P = rx.products.map((n) => DB.molecules[n]);
      const tilt = new T.Euler(0.35, -0.3, 0);
      const layout = (mols) => {
        const half = mols.map((m) => m.atoms.reduce((w, a) => Math.max(w, Math.abs(a[1]) + DB.elements[a[0]].r), 0.3));
        const gap = 0.55;
        const total = half.reduce((s, v) => s + v * 2, 0) + gap * (mols.length - 1);
        let x = -total / 2;
        const centers = half.map((hw) => { const c = x + hw; x += hw * 2 + gap; return c; });
        return { centers, total };
      };
      const LR = layout(R), LP = layout(P);
      const toP = {}; (rx.map || []).forEach(([r, p]) => { toP[r] = p; });
      const nR = R.reduce((s, m) => s + m.atoms.length, 0);
      const mk = (el) => new T.MeshStandardMaterial({ color: el.color, roughness: el.metal ? 0.32 : 0.28, metalness: el.metal ? 0.55 : 0 });
      const build = (mols, centers, kind) => {
        const start = this.atoms.length, molAtoms = [];
        mols.forEach((m, mi) => {
          const list = [];
          m.atoms.forEach((a) => {
            const el = DB.elements[a[0]], local = new T.Vector3(a[1], a[2], a[3]).applyEuler(tilt);
            const mesh = new T.Mesh(this.sphereGeo, mk(el));
            this.root.add(mesh);
            const atom = { el: a[0], r: el.r, mesh, kind, mi, local };
            if (kind === 'R') { atom.x0 = centers[mi] + local.x; atom.y0 = local.y; atom.z0 = local.z; atom.xc = centers[mi] * 0.3 + local.x * 0.85; atom.yc = local.y * 0.85 + (mi % 2 ? 0.25 : -0.25); atom.zc = local.z * 0.85 + (mi % 3) * 0.3 - 0.3; }
            else { atom.x1 = centers[mi] + local.x; atom.y1 = local.y; atom.z1 = local.z; }
            this.atoms.push(atom); list.push(atom);
          });
          molAtoms.push(list);
          if (this.labelLayer) {
            const el = CL.h('div', { class: 'cl-mlabel', html: CL.formula(m.label || m.name) });
            this.labelLayer.appendChild(el);
            this.labels.push({ el, kind, mi, atoms: list });
          }
        });
        mols.forEach((m, mi) => m.bonds.forEach((b) => {
          const mat = new T.MeshStandardMaterial({ color: 0xcfd6dd, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0, depthWrite: false });
          const mesh = new T.Mesh(this.bondGeo, mat);
          this.root.add(mesh);
          this.bonds.push({ mesh, kind, a: molAtoms[mi][b[0]], b: molAtoms[mi][b[1]] });
        }));
        return start;
      };
      build(R, LR.centers, 'R');
      build(P, LP.centers, 'P');
      // 原子映射：反应物原子 → 生成物原子
      this.atoms.forEach((a, i) => {
        if (a.kind !== 'R') return;
        const p = this.atoms[nR + toP[i]];
        if (p) { a.x1 = p.x1; a.y1 = p.y1; a.z1 = p.z1; } else { a.x1 = a.xc; a.y1 = a.yc; a.z1 = a.zc; }
      });
      const half = Math.tan((this.camera.fov * Math.PI) / 360) * 1.6;
      this.camDist = clamp((Math.max(LR.total, LP.total) / 2 / half) * 1.12, 8.5, 22);
      this.rx = rx; this.t = 0;
      return true;
    }
    update(dt) {
      if (!this.rx) return;
      this.t += dt / this.period;
      if (this.t >= 1) this.t -= 1;
      const t = this.t;
      const kA = smoothstep(0.06, 0.3, t), kB = smoothstep(0.42, 0.62, t);
      const grow = smoothstep(0.0, 0.05, t) * (1 - smoothstep(0.94, 1.0, t));
      const jig = t > 0.3 && t < 0.62 ? Math.sin(t * 190) * 0.035 : 0;
      const bob = Math.sin(t * Math.PI * 4) * 0.05;
      this.root.rotation.y = Math.sin(t * Math.PI * 2) * 0.18;
      for (const a of this.atoms) {
        let x, y, z;
        if (a.kind === 'R') {
          x = lerp(lerp(a.x0, a.xc, kA), a.x1, kB); y = lerp(lerp(a.y0, a.yc, kA), a.y1, kB); z = lerp(lerp(a.z0, a.zc, kA), a.z1, kB);
        } else { x = a.x1; y = a.y1; z = a.z1; }
        a.mesh.position.set(x + jig, y + bob + jig * 0.6, z);
        a.mesh.scale.setScalar(a.r * grow);
      }
      const d = this._d;
      for (const b of this.bonds) {
        const alpha = b.kind === 'R' ? 1 - smoothstep(0.3, 0.42, t) : smoothstep(0.5, 0.62, t);
        b.mesh.visible = alpha > 0.01;
        if (!b.mesh.visible) continue;
        b.mesh.material.opacity = alpha * 0.95;
        const pa = b.a.mesh.position, pb = b.b.mesh.position;
        d.subVectors(pb, pa);
        const len = d.length();
        b.mesh.position.copy(pa).addScaledVector(d, 0.5);
        b.mesh.scale.set(0.085, Math.max(0.001, len), 0.085);
        b.mesh.quaternion.setFromUnitVectors(UP, d.normalize());
      }
      this.camera.position.z = this.camDist;
      this.updateLabels();
    }
    updateLabels() {
      if (!this.labelLayer) return;
      const w = this.labelLayer.clientWidth, hgt = this.labelLayer.clientHeight, v = this._v, t = this.t;
      this.root.updateMatrixWorld();
      for (const L of this.labels) {
        const show = L.kind === 'R' ? t > 0.03 && t < 0.34 : t > 0.6 && t < 0.95;
        if (!show) { if (L.shown !== false) { L.el.style.display = 'none'; L.shown = false; } continue; }
        if (L.shown !== true) { L.el.style.display = ''; L.shown = true; }
        v.set(0, 0, 0);
        for (const a of L.atoms) v.add(a.mesh.position);
        v.multiplyScalar(1 / L.atoms.length);
        v.applyMatrix4(this.root.matrixWorld);
        v.y -= 0.75;
        v.project(this.camera);
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * hgt;
        L.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,0)`;
      }
    }
  }
  CL.Micro = Micro;

  /* ------------------------------ 微观数据库 ------------------------------
   * molecules: { atoms:[[元素,x,y,z],...], bonds:[[i,j],...], label:化学式标记 }
   * reactions: { reactants:[分子名...], products:[分子名...], map:[[反应物原子序号, 生成物原子序号],...] }
   *   原子序号按 molecules 列表顺序、原子在分子内的顺序全局编号
   * ---------------------------------------------------------------------- */
  CL.MICRO = {
    elements: {
      H: { color: 0xffffff, r: 0.25 }, O: { color: 0xff3b30, r: 0.36 }, Cl: { color: 0x5fd35f, r: 0.46 },
      Na: { color: 0xab5cf2, r: 0.48, metal: true }, Cu: { color: 0xc88033, r: 0.44, metal: true }, Fe: { color: 0xe06633, r: 0.44, metal: true },
      K: { color: 0x8f40d4, r: 0.5, metal: true }, I: { color: 0x940094, r: 0.52 }, Ag: { color: 0xc9ccd1, r: 0.46, metal: true },
      Mn: { color: 0x9c7ac7, r: 0.44, metal: true }, N: { color: 0x3050f8, r: 0.38 }, S: { color: 0xfff04a, r: 0.42 }, C: { color: 0x505050, r: 0.4 }, Zn: { color: 0x7d80b0, r: 0.42, metal: true },
    },
    molecules: {
      MnO2: { label: 'MnO_2', atoms: [['Mn', 0, 0, 0], ['O', 0.78, 0.62, 0], ['O', -0.78, 0.62, 0]], bonds: [[0, 1], [0, 2]] },
      HCl: { label: 'HCl', atoms: [['H', -0.48, 0, 0], ['Cl', 0.48, 0, 0]], bonds: [[0, 1]] },
      MnCl2: { label: 'MnCl_2', atoms: [['Mn', 0, 0, 0], ['Cl', 0.95, 0, 0], ['Cl', -0.95, 0, 0]], bonds: [[0, 1], [0, 2]] },
      Cl2: { label: 'Cl_2', atoms: [['Cl', -0.56, 0, 0], ['Cl', 0.56, 0, 0]], bonds: [[0, 1]] },
      H2O: { label: 'H_2O', atoms: [['O', 0, 0, 0], ['H', 0.63, 0.49, 0], ['H', -0.63, 0.49, 0]], bonds: [[0, 1], [0, 2]] },
      HClO: { label: 'HClO', atoms: [['H', -0.61, 0.43, 0], ['Cl', 0.66, 0.46, 0], ['O', 0, 0, 0]], bonds: [[1, 2], [0, 2]] },
      NaOH: { label: 'NaOH', atoms: [['Na', -0.75, 0, 0], ['O', 0.15, 0, 0], ['H', 0.75, 0.5, 0]], bonds: [[0, 1], [1, 2]] },
      NaCl: { label: 'NaCl', atoms: [['Na', -0.6, 0, 0], ['Cl', 0.6, 0, 0]], bonds: [[0, 1]] },
      NaClO: { label: 'NaClO', atoms: [['Na', -0.95, 0, 0], ['O', 0, 0, 0], ['Cl', 0.75, 0.42, 0]], bonds: [[0, 1], [1, 2]] },
      Na: { label: 'Na', atoms: [['Na', 0, 0, 0]], bonds: [] },
      Cu: { label: 'Cu', atoms: [['Cu', 0, 0, 0]], bonds: [] },
      Fe: { label: 'Fe', atoms: [['Fe', 0, 0, 0]], bonds: [] },
      CuCl2: { label: 'CuCl_2', atoms: [['Cu', 0, 0, 0], ['Cl', 0.95, 0, 0], ['Cl', -0.95, 0, 0]], bonds: [[0, 1], [0, 2]] },
      FeCl3: { label: 'FeCl_3', atoms: [['Fe', 0, 0, 0], ['Cl', 0.95, 0, 0], ['Cl', -0.475, 0.823, 0], ['Cl', -0.475, -0.823, 0]], bonds: [[0, 1], [0, 2], [0, 3]] },
      H2: { label: 'H_2', atoms: [['H', -0.38, 0, 0], ['H', 0.38, 0, 0]], bonds: [[0, 1]] },
      KI: { label: 'KI', atoms: [['K', -0.62, 0, 0], ['I', 0.62, 0, 0]], bonds: [[0, 1]] },
      KCl: { label: 'KCl', atoms: [['K', -0.6, 0, 0], ['Cl', 0.6, 0, 0]], bonds: [[0, 1]] },
      I2: { label: 'I_2', atoms: [['I', -0.6, 0, 0], ['I', 0.6, 0, 0]], bonds: [[0, 1]] },
      Ag: { label: 'Ag^+', atoms: [['Ag', 0, 0, 0]], bonds: [] },
      Cl: { label: 'Cl^-', atoms: [['Cl', 0, 0, 0]], bonds: [] },
      AgCl: { label: 'AgCl', atoms: [['Ag', -0.6, 0, 0], ['Cl', 0.6, 0, 0]], bonds: [[0, 1]] },
      O2: { label: 'O_2', atoms: [['O', -0.5, 0, 0], ['O', 0.5, 0, 0]], bonds: [[0, 1]] },
    },
    reactions: {
      gen: { reactants: ['MnO2', 'HCl', 'HCl', 'HCl', 'HCl'], products: ['MnCl2', 'Cl2', 'H2O', 'H2O'], map: [[0, 0], [1, 5], [2, 8], [3, 6], [4, 1], [5, 9], [6, 2], [7, 7], [8, 3], [9, 10], [10, 4]] },
      water: { reactants: ['Cl2', 'H2O'], products: ['HCl', 'HClO'], map: [[0, 1], [1, 3], [2, 4], [3, 2], [4, 0]] },
      naoh: { reactants: ['Cl2', 'NaOH', 'NaOH'], products: ['NaCl', 'NaClO', 'H2O'], map: [[0, 1], [1, 4], [2, 0], [3, 3], [4, 6], [5, 2], [6, 5], [7, 7]] },
      na: { reactants: ['Na', 'Na', 'Cl2'], products: ['NaCl', 'NaCl'], map: [[0, 0], [1, 2], [2, 1], [3, 3]] },
      cu: { reactants: ['Cu', 'Cl2'], products: ['CuCl2'], map: [[0, 0], [1, 1], [2, 2]] },
      fe: { reactants: ['Fe', 'Fe', 'Cl2', 'Cl2', 'Cl2'], products: ['FeCl3', 'FeCl3'], map: [[0, 0], [1, 4], [2, 1], [3, 2], [4, 3], [5, 5], [6, 6], [7, 7]] },
      h2: { reactants: ['H2', 'Cl2'], products: ['HCl', 'HCl'], map: [[0, 0], [1, 2], [2, 1], [3, 3]] },
      ki: { reactants: ['Cl2', 'KI', 'KI'], products: ['KCl', 'KCl', 'I2'], map: [[0, 1], [1, 3], [2, 0], [3, 4], [4, 2], [5, 5]] },
      agcl: { reactants: ['Ag', 'Cl'], products: ['AgCl'], map: [[0, 0], [1, 1]] },
      hcld: { reactants: ['HClO', 'HClO'], products: ['HCl', 'HCl', 'O2'], map: [[0, 0], [1, 1], [2, 4], [3, 2], [4, 3], [5, 5]] },
    },
  };
})(window);
