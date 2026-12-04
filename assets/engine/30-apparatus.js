/* ============================================================================
 * ChemLab 3D 引擎 · 30-apparatus
 * 玻璃器皿与实验器材的建模：旋转体轮廓、玻璃容器（含容积计算）、液体、
 * 导管、橡胶塞、铁架台、夹具、酒精灯、石棉网、燃烧匙、滴管等
 * 尺寸单位：米（真实比例）
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, T = global.THREE, M = CL.mat;
  const A = (CL.app = {});
  const V3 = (x, y, z) => new T.Vector3(x, y, z);
  const toV3 = (p) => (p.isVector3 ? p : new T.Vector3(p[0], p[1], p[2]));

  /* ------------------------------ 轮廓工具 ------------------------------ */
  /** 把折线拐角倒成圆角（半径 rad），返回新的 [r, y] 点列 */
  A.fillet = function (pts, rad, n = 5) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], a = pts[i - 1], b = pts[i + 1];
      const d1x = p[0] - a[0], d1y = p[1] - a[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
      const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
      const r = Math.min(rad, l1 * 0.5, l2 * 0.5);
      const p1x = p[0] - (d1x / l1) * r, p1y = p[1] - (d1y / l1) * r;
      const p2x = p[0] + (d2x / l2) * r, p2y = p[1] + (d2y / l2) * r;
      for (let k = 0; k <= n; k++) {
        const t = k / n, u = 1 - t;
        out.push([u * u * p1x + 2 * u * t * p[0] + t * t * p2x, u * u * p1y + 2 * u * t * p[1] + t * t * p2y]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  /** 圆弧上的点：圆心 (0, cy)，半径 R，角度 a0→a1 */
  A.arc = function (cy, R, a0, a1, n = 16) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      out.push([R * Math.cos(a), cy + R * Math.sin(a)]);
    }
    return out;
  };
  /** [r, y] 点列 → 旋转体几何（点列自下而上时法线朝外） */
  A.lathe = (pts, segs = 48) => new T.LatheGeometry(pts.map((p) => new T.Vector2(Math.max(p[0], 1e-5), p[1])), segs);

  /** 折线 → 带圆角的 CurvePath（用于弯折的玻璃导管） */
  A.path = function (points, bend = 0.014) {
    const pts = points.map(toV3), path = new T.CurvePath();
    let prev = pts[0].clone();
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], a = pts[i - 1], b = pts[i + 1];
      const d1 = p.clone().sub(a), d2 = b.clone().sub(p);
      const r = Math.min(bend, d1.length() * 0.5, d2.length() * 0.5);
      const p1 = p.clone().addScaledVector(d1.normalize(), -r);
      const p2 = p.clone().addScaledVector(d2.normalize(), r);
      if (prev.distanceTo(p1) > 1e-6) path.add(new T.LineCurve3(prev, p1));
      path.add(new T.QuadraticBezierCurve3(p1, p.clone(), p2));
      prev = p2;
    }
    const last = pts[pts.length - 1];
    if (prev.distanceTo(last) > 1e-6) path.add(new T.LineCurve3(prev, last.clone()));
    return path;
  };

  /* ------------------------------ 器皿轮廓（外壁 + 内壁） ------------------------------ */
  const P = (A.profiles = {});

  /** 圆底烧瓶：球形瓶身 + 圆滑肩部 + 瓶颈 + 翻边 */
  P.flask = function ({ R = 0.0425, neckR = 0.017, neckLen = 0.07, wall = 0.002, rho = 0.012 } = {}) {
    const cy = R;
    const mk = (Rs, nr, rh, lip) => {
      const dr = nr + rh, dy = Math.sqrt((Rs + rh) ** 2 - dr ** 2), yc = cy + dy;
      const arc = A.arc(cy, Rs, -Math.PI / 2, Math.atan2(dy, dr), 32);
      const a0 = Math.atan2(-dy, -dr), fil = [];
      for (let i = 1; i <= 8; i++) {
        const a = a0 + (-Math.PI - a0) * (i / 8);
        fil.push([dr + rh * Math.cos(a), yc + rh * Math.sin(a)]);
      }
      const yTop = yc + neckLen;
      return [...arc, ...fil, [nr, yTop], [nr + lip, yTop + 0.0035]];
    };
    const outer = mk(R, neckR, rho, 0.003);
    const inner = mk(R - wall, neckR - wall, rho + wall, 0);
    inner[inner.length - 1][1] = outer[outer.length - 1][1];
    return { outer, inner };
  };

  /** 烧杯 */
  P.beaker = function ({ r = 0.035, h = 0.095, wall = 0.002 } = {}) {
    const outer = A.fillet([[0, 0], [r, 0], [r, h], [r + 0.003, h + 0.004]], 0.006, 5);
    const inner = A.fillet([[0, wall], [r - wall, wall], [r - wall, h + 0.004]], 0.004, 4);
    return { outer, inner };
  };

  /** 集气瓶 / 洗气瓶：圆柱瓶身 + 肩部 + 磨口瓶颈（h 为瓶口高度） */
  P.bottle = function ({ r = 0.036, h = 0.105, mouthR = 0.027, wall = 0.0022 } = {}) {
    const sh = h - 0.022;
    const outer = A.fillet([[0, 0], [r, 0], [r, sh], [mouthR, h - 0.008], [mouthR, h - 0.003], [mouthR + 0.004, h - 0.003], [mouthR + 0.004, h]], 0.007, 5);
    const inner = A.fillet([[0, wall], [r - wall, wall], [r - wall, sh - 0.0006], [mouthR - wall, h - 0.0086], [mouthR - wall, h]], 0.005, 4);
    return { outer, inner };
  };

  /** 试管 */
  P.testTube = function ({ r = 0.01, len = 0.15, wall = 0.0012 } = {}) {
    const outer = [...A.arc(r, r, -Math.PI / 2, 0, 12), [r, len], [r + 0.002, len + 0.002]];
    const inner = [...A.arc(r, r - wall, -Math.PI / 2, 0, 12), [r - wall, len + 0.002]];
    return { outer, inner };
  };

  /** 梨形分液漏斗（局部坐标 y=0 为活塞轴线） */
  P.sepFunnel = function ({ R = 0.024, neckR = 0.009, stemR = 0.0035, stemLen = 0.055, wall = 0.0016, ym = 0.058 } = {}) {
    const mk = (Rs, nr, sr) => {
      const a0 = -Math.acos(Math.min(1, 0.0058 / Rs)), a1 = Math.acos(Math.min(1, nr / Rs));
      const pear = [];
      for (let i = 0; i <= 28; i++) {
        const phi = a0 + ((a1 - a0) * i) / 28, s = Math.sin(phi);
        pear.push([Rs * Math.cos(phi), ym + (s < 0 ? Rs * 1.25 : Rs * 0.95) * s]);
      }
      const yTop = pear[pear.length - 1][1] + 0.024;
      return [[sr, -stemLen], [sr, 0.012], [0.0048, 0.019], ...pear, [nr, yTop], [nr + 0.0025, yTop + 0.003]];
    };
    const outer = mk(R, neckR, stemR);
    const inner = mk(R - wall, neckR - wall, stemR - wall);
    inner[inner.length - 1][1] = outer[outer.length - 1][1];
    return { outer, inner };
  };

  /** 倒置漏斗（防倒吸）：y=0 为斗口，茎朝上 */
  P.funnel = function ({ r = 0.03, coneH = 0.035, stemR = 0.004, stemLen = 0.06, wall = 0.0015 } = {}) {
    const outer = [[r + 0.0015, -0.0012], [r, 0], [stemR, coneH], [stemR, coneH + stemLen]];
    const inner = [[r - wall, -0.0012], [r - wall, 0.0008], [stemR - wall, coneH + 0.001], [stemR - wall, coneH + stemLen]];
    return { outer, inner };
  };

  /** 酒精灯灯体 */
  P.lampBody = function ({ r = 0.038, h = 0.058, neckR = 0.012, wall = 0.0025 } = {}) {
    const outer = A.fillet([[0, 0], [r, 0], [r, h * 0.72], [neckR, h * 0.88], [neckR, h]], 0.01, 5);
    const inner = A.fillet([[0, wall], [r - wall, wall], [r - wall, h * 0.7], [neckR - wall, h * 0.87], [neckR - wall, h]], 0.008, 4);
    return { outer, inner };
  };

  /* ------------------------------ 玻璃容器 ------------------------------ */
  class GlassContainer {
    constructor(prof, o = {}) {
      this.outer = prof.outer; this.inner = prof.inner;
      this.name = o.name || '';
      this.group = new T.Group();
      this.glass = M.glassObject(A.lathe(this.outer, o.segs || 56), o.glass);
      this.group.add(this.glass.group);
      this.yMin = this.inner[0][1];
      this.yMax = this.inner[this.inner.length - 1][1];
      this.topY = this.outer[this.outer.length - 1][1];
      this._cum = [0];
      for (let i = 1; i < this.inner.length; i++) {
        const r0 = this.inner[i - 1][0], r1 = this.inner[i][0], dy = Math.max(0, this.inner[i][1] - this.inner[i - 1][1]);
        this._cum.push(this._cum[i - 1] + (Math.PI * dy * (r0 * r0 + r0 * r1 + r1 * r1)) / 3);
      }
      this.maxVolume = this._cum[this._cum.length - 1];
      this.unit = { anchor: this.group, back: [this.glass.back], mid: [], front: [this.glass.front] };
      this._stage = o.stage || CL.stage || null;
      if (this._stage) this._stage.registerGlass(this.unit);
    }
    /** 内壁在高度 y 处的半径 */
    radiusAt(y) {
      const p = this.inner;
      if (y <= p[0][1]) return p[0][0];
      for (let i = 1; i < p.length; i++) {
        if (y <= p[i][1]) {
          const t = (y - p[i - 1][1]) / Math.max(1e-9, p[i][1] - p[i - 1][1]);
          return CL.lerp(p[i - 1][0], p[i][0], t);
        }
      }
      return p[p.length - 1][0];
    }
    /** 从内底到高度 y 的容积（m³） */
    volumeAt(y) {
      const p = this.inner, c = this._cum;
      if (y <= p[0][1]) return 0;
      for (let i = 1; i < p.length; i++) {
        if (y <= p[i][1]) {
          const t = (y - p[i - 1][1]) / Math.max(1e-9, p[i][1] - p[i - 1][1]);
          return CL.lerp(c[i - 1], c[i], t);
        }
      }
      return c[c.length - 1];
    }
    /** 容积 v 对应的液面高度 */
    heightForVolume(v) {
      const p = this.inner, c = this._cum;
      if (v <= 0) return p[0][1];
      for (let i = 1; i < p.length; i++) {
        if (v <= c[i]) {
          const t = (v - c[i - 1]) / Math.max(1e-12, c[i] - c[i - 1]);
          return CL.lerp(p[i - 1][1], p[i][1], t);
        }
      }
      return p[p.length - 1][1];
    }
    /** 往容器里放内容物（液面、气体、固体、粒子），参与透明排序 */
    addContent(obj, subOrder = 0) {
      obj.userData.subOrder = subOrder;
      this.unit.mid.push(obj);
      this.group.add(obj);
      return obj;
    }
    liquid(o = {}) { return new Liquid(this, o); }
    gas(o = {}) { return new CL.fx.GasVolume(this, o); }
  }
  A.GlassContainer = GlassContainer;

  /* ------------------------------ 液体 ------------------------------ */
  class Liquid {
    constructor(container, o = {}) {
      this.container = container;
      this.level = container.yMin;
      this.meniscus = o.meniscus ?? 0.001;
      this.gap = o.gap ?? 0.0004;
      this.material = M.liquid(o);
      this.surfaceMaterial = M.liquidSurface(o);
      this.body = new T.Mesh(new T.BufferGeometry(), this.material);
      this.surface = new T.Mesh(new T.BufferGeometry(), this.surfaceMaterial);
      this.body.visible = this.surface.visible = false;
      container.addContent(this.body, 2);
      container.addContent(this.surface, 3);
      this.setLevel(o.level ?? container.yMin);
    }
    setLevel(y) {
      y = CL.clamp(y, this.container.yMin, this.container.yMax);
      if (this._built && Math.abs(y - this.level) < 2e-6) return;
      this.level = y; this._built = true;
      const vis = y > this.container.yMin + 2e-4;
      this.body.visible = this.surface.visible = vis;
      if (!vis) return;
      const p = this.container.inner, pts = [];
      for (let i = 0; i < p.length; i++) {
        if (p[i][1] < y - 1e-9) pts.push([Math.max(p[i][0] - this.gap, 1e-5), p[i][1]]);
        else break;
      }
      const r = Math.max(this.container.radiusAt(y) - this.gap, 1e-5), m = this.meniscus;
      pts.push([r, y + m]);
      this.body.geometry.dispose();
      this.body.geometry = A.lathe(pts, 40);
      this.surface.geometry.dispose();
      this.surface.geometry = A.lathe([[r, y + m], [r * 0.93, y + m * 0.25], [r * 0.8, y], [1e-5, y]], 40);
    }
    /** 按容器最大容积的比例设置液面 */
    setFraction(f) { this.setLevel(this.container.heightForVolume(f * this.container.maxVolume)); }
    setVolume(v) { this.setLevel(this.container.heightForVolume(v)); }
    get volume() { return this.container.volumeAt(this.level); }
    setColor(color, opacity) {
      this.material.color.set(color);
      const u = this.surfaceMaterial.userData.u;
      if (u && u.clTint) u.clTint.value.set(color); else this.surfaceMaterial.color.set(color);
      if (opacity != null) {
        this.material.opacity = opacity;
        this.surfaceMaterial.opacity = CL.clamp(opacity * 0.22, 0.04, 0.3);
      }
    }
    dispose() { this.body.geometry.dispose(); this.surface.geometry.dispose(); }
  }
  A.Liquid = Liquid;

  /* ------------------------------ 器皿构建 ------------------------------ */
  const make = (prof, o) => new GlassContainer(prof, o);
  A.flask = (o = {}) => make(P.flask(o), o);
  A.beaker = (o = {}) => make(P.beaker(o), o);
  A.gasBottle = (o = {}) => make(P.bottle(o), o);
  A.washBottle = (o = {}) => make(P.bottle(Object.assign({ h: 0.125, mouthR: 0.019 }, o)), o);
  A.testTube = (o = {}) => make(P.testTube(o), o);
  A.sepFunnel = (o = {}) => make(P.sepFunnel(o), o);
  A.funnel = (o = {}) => make(P.funnel(o), o);
  A.lampBody = (o = {}) => make(P.lampBody(o), o);

  /* ------------------------------ 导管与连接件 ------------------------------ */
  /** 弯折玻璃导管：points 为折线顶点（局部坐标） */
  A.glassTube = function (points, o = {}) {
    const curve = A.path(points, o.bend ?? 0.014);
    const len = curve.getLength();
    const geo = new T.TubeGeometry(curve, Math.max(12, Math.round(len / 0.004)), o.r ?? 0.0038, 14, false);
    const mesh = new T.Mesh(geo, M.glass(T.DoubleSide, Object.assign({ base: 0.1, edge: 0.75, env: 1.5, fresPow: 2.0 }, o.glass)));
    mesh.renderOrder = 400;
    mesh.userData.curve = curve;
    return mesh;
  };
  /** 乳胶管：平滑曲线 */
  A.rubberTube = function (points, o = {}) {
    const curve = new T.CatmullRomCurve3(points.map(toV3), false, 'centripetal');
    const geo = new T.TubeGeometry(curve, o.segs || 48, o.r ?? 0.0045, 12, false);
    const mesh = new T.Mesh(geo, M.latex(o.color));
    mesh.castShadow = true;
    mesh.userData.curve = curve;
    return mesh;
  };
  /** 可弯曲的软管：update(from, to, sag) 重新生成几何 */
  A.flexTube = function (o = {}) {
    const mesh = new T.Mesh(new T.BufferGeometry(), M.latex(o.color));
    mesh.castShadow = true;
    mesh.renderOrder = 400;
    return {
      mesh,
      update(from, to, sag = 0.05, bow = 0) {
        const a = toV3(from), b = toV3(to);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        mid.y -= sag; mid.z += bow;
        const c1 = a.clone().lerp(mid, 0.55), c2 = b.clone().lerp(mid, 0.55);
        const curve = new T.CatmullRomCurve3([a, c1, mid, c2, b], false, 'centripetal');
        mesh.geometry.dispose();
        mesh.geometry = new T.TubeGeometry(curve, o.segs || 40, o.r ?? 0.0045, 12, false);
        mesh.userData.curve = curve;
      },
    };
  };
  /** 橡胶连接套管：套在两段玻璃导管的接头处 */
  A.sleeve = function (pos, dir, len = 0.022, r = 0.0054) {
    const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 16), M.latex());
    m.position.copy(toV3(pos));
    m.quaternion.setFromUnitVectors(V3(0, 1, 0), toV3(dir).clone().normalize());
    m.castShadow = true;
    return m;
  };
  /** 橡胶塞（圆台） */
  A.stopper = function (o = {}) {
    const m = new T.Mesh(new T.CylinderGeometry(o.rTop ?? 0.02, o.rBot ?? 0.017, o.h ?? 0.022, 36), M.rubber(o.color));
    m.castShadow = true;
    return m;
  };

  /* ------------------------------ 铁架台与夹具 ------------------------------ */
  A.ironStand = function (o = {}) {
    const g = new T.Group();
    const bw = o.baseW ?? 0.2, bd = o.baseD ?? 0.15, rh = o.rodH ?? 0.62;
    const base = new T.Mesh(new T.BoxGeometry(bw, 0.014, bd), M.paint(o.color));
    base.position.y = 0.007; base.castShadow = base.receiveShadow = true;
    const rod = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, rh, 20), M.chrome());
    rod.position.set(0, rh / 2 + 0.014, 0); rod.castShadow = true;
    g.add(base, rod);
    return { group: g, rodH: rh + 0.014 };
  };
  /** 十字夹 + 夹臂（+ 可选夹爪）：from 为立杆上的点，to 为被夹物体的中心 */
  A.clamp = function (o) {
    const g = new T.Group();
    const p0 = toV3(o.from), p1 = toV3(o.to);
    const boss = new T.Mesh(new T.BoxGeometry(0.026, 0.03, 0.026), M.paint());
    boss.position.copy(p0); boss.castShadow = true;
    const screw = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0042, 0.034, 12), M.chrome());
    screw.rotation.z = Math.PI / 2; screw.position.copy(p0).add(V3(0.024, 0, 0));
    const dir = p1.clone().sub(p0), len = dir.length();
    const arm = new T.Mesh(new T.CylinderGeometry(0.0038, 0.0038, len, 12), M.chrome());
    arm.position.copy(p0).addScaledVector(dir, 0.5);
    arm.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
    arm.castShadow = true;
    g.add(boss, screw, arm);
    if (o.radius) {
      const jaw = new T.Mesh(new T.TorusGeometry(o.radius, 0.003, 10, 44, Math.PI * 1.5), M.chrome());
      jaw.position.copy(p1); jaw.rotation.set(Math.PI / 2, 0, Math.PI);
      jaw.castShadow = true;
      g.add(jaw);
    }
    return g;
  };
  /** 铁圈 + 十字夹 */
  A.ring = function (o) {
    const g = new T.Group();
    const p0 = toV3(o.from), p1 = toV3(o.to);
    const boss = new T.Mesh(new T.BoxGeometry(0.026, 0.03, 0.026), M.paint());
    boss.position.copy(p0); boss.castShadow = true;
    const torus = new T.Mesh(new T.TorusGeometry(o.radius, 0.0036, 12, 56), M.chrome());
    torus.position.copy(p1); torus.rotation.x = Math.PI / 2; torus.castShadow = true;
    const dir = p1.clone().sub(p0), len = Math.max(0.001, dir.length() - o.radius);
    const arm = new T.Mesh(new T.CylinderGeometry(0.0038, 0.0038, len, 12), M.chrome());
    arm.position.copy(p0).addScaledVector(dir.clone().normalize(), len / 2);
    arm.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
    g.add(boss, torus, arm);
    return g;
  };
  /** 石棉网（陶土网）：金属网 + 中央白色陶土圆片 */
  A.gauze = function (size = 0.125) {
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ map: M.gauzeTexture(), alphaTest: 0.35, side: T.DoubleSide, roughness: 0.55, metalness: 0.6 });
    const net = new T.Mesh(new T.PlaneGeometry(size, size), mat);
    net.rotation.x = -Math.PI / 2; net.position.y = 0.002; net.castShadow = true;
    const disc = new T.Mesh(new T.CylinderGeometry(size * 0.33, size * 0.33, 0.003, 40), M.ceramic(0xeeece6));
    disc.position.y = 0.0025; disc.receiveShadow = true;
    g.add(net, disc);
    return g;
  };

  /* ------------------------------ 酒精灯 ------------------------------ */
  A.alcoholLamp = function (o = {}) {
    const g = new T.Group();
    const body = A.lampBody(o);
    g.add(body.group);
    const liq = body.liquid({ color: 0xf2f7ff, opacity: 0.16 });
    liq.setFraction(0.6);
    const holder = new T.Mesh(new T.CylinderGeometry(0.0105, 0.0128, 0.02, 28), M.ceramic());
    holder.position.y = body.topY + 0.003; holder.castShadow = true;
    const wick = new T.Mesh(new T.CylinderGeometry(0.0032, 0.0038, 0.02, 12), M.cloth(0xe9e2cf));
    wick.position.y = body.topY + 0.02;
    g.add(holder, wick);
    return { group: g, body, wickTop: body.topY + 0.03 };
  };

  /* ------------------------------ 小件器材 ------------------------------ */
  /** 毛玻璃片 */
  A.glassPlate = function (size = 0.076) {
    const m = new T.Mesh(new T.BoxGeometry(size, 0.003, size), M.frostedGlass());
    m.renderOrder = 450;
    return m;
  };
  /** 燃烧匙：匙杯在原点，匙杆沿 +y */
  A.combustionSpoon = function (len = 0.16) {
    const g = new T.Group();
    const rod = new T.Mesh(new T.CylinderGeometry(0.0017, 0.0017, len, 10), M.metal(0x55575b, 0.5, 1));
    rod.position.y = len / 2 + 0.005; rod.castShadow = true;
    const cup = new T.Mesh(new T.SphereGeometry(0.0078, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.metal(0x3d3e42, 0.6, 1));
    cup.material.side = T.DoubleSide;
    g.add(rod, cup);
    return g;
  };
  /** 胶头滴管：尖嘴在原点，管身沿 +y */
  A.dropper = function (o = {}) {
    const g = new T.Group();
    const glass = M.glass(T.DoubleSide, { base: 0.14, edge: 0.8, env: 1.5, fresPow: 2 });
    const tip = new T.Mesh(new T.CylinderGeometry(0.0032, 0.0011, 0.018, 14), glass);
    tip.position.y = 0.009;
    const tube = new T.Mesh(new T.CylinderGeometry(0.0032, 0.0032, 0.062, 14), glass);
    tube.position.y = 0.049;
    const bulb = new T.Mesh(new T.SphereGeometry(0.0088, 18, 14), M.rubber(o.color ?? 0x8c2f2b));
    bulb.scale.set(1, 1.55, 1); bulb.position.y = 0.09; bulb.castShadow = true;
    const liq = new T.Mesh(new T.CylinderGeometry(0.0026, 0.0026, 0.05, 10), new T.MeshStandardMaterial({ color: o.liquid ?? 0xffffff, transparent: true, opacity: 0.75, roughness: 0.1 }));
    liq.position.y = 0.043; liq.visible = false;
    g.add(tip, tube, bulb, liq);
    g.traverse((m) => { if (m.isMesh) m.renderOrder = 420; });
    return { group: g, liquid: liq };
  };
  /** 竖直悬挂的纸条 / 布条：上端在原点，向下延伸 h */
  A.strip = function (o = {}) {
    const w = o.w ?? 0.014, hgt = o.h ?? 0.06, seg = 12;
    const geo = new T.PlaneGeometry(w, hgt, 2, seg);
    geo.translate(0, -hgt / 2, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), x = pos.getX(i);
      pos.setZ(i, Math.sin(y * (o.wave ?? 70)) * (o.amp ?? 0.0012) + Math.cos(x * 90 + y * 30) * 0.0005);
    }
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, o.cloth ? M.cloth(o.color) : M.paper(o.color));
    m.castShadow = true;
    return m;
  };
  /** 器皿底面与台面共面会产生 z-fighting（玻璃底出现放射状条纹），摆放时统一抬高这么多 */
  A.LIFT = 0.0008;
  /** 把器皿/器材摆到台面上：place(obj, x, z, y = A.LIFT) */
  A.place = function (obj, x, z, y = A.LIFT) { obj.position.set(x, y, z); return obj; };
  /** 接触阴影 */
  A.blobShadow = function (rx = 0.05, rz = rx, opacity = 0.35) {
    const m = new T.Mesh(new T.PlaneGeometry(rx * 2, rz * 2), M.blobShadow(opacity));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.0003; m.renderOrder = 2;
    return m;
  };
  A.V3 = V3;
  A.toV3 = toV3;
})(window);
