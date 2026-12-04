/* ============================================================================
 * ChemLab 3D 引擎 · 40-effects
 * 实验现象：气体体积（自下而上充盈）、粒子（烟雾/白雾/火星）、气泡、
 * 导管中的气流、火焰
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, T = global.THREE, A = CL.app;
  const E = (CL.fx = {});
  const { clamp } = CL;

  const NOISE_GLSL = `
    float clHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float clNoise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(clHash(i), clHash(i + vec3(1,0,0)), f.x), mix(clHash(i + vec3(0,1,0)), clHash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(clHash(i + vec3(0,0,1)), clHash(i + vec3(1,0,1)), f.x), mix(clHash(i + vec3(0,1,1)), clHash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }`;

  /* ------------------------------ 气体体积 ------------------------------
   * 与容器同形的旋转体网格 + 着色器：按充盈比例自下而上显示（密度大的气体），
   * 正面（视线穿过的气体最厚）更浓，轮廓处渐隐，叠加缓慢流动的噪声丝缕。
   * ---------------------------------------------------------------------- */
  const GAS_VERT = `
    varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main() {
      vP = position;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const GAS_FRAG = `
    uniform vec3 uColor; uniform float uDensity, uFill, uY0, uY1, uTime, uSeed, uTopFade;
    varying vec3 vN; varying vec3 vV; varying vec3 vP;
    ${NOISE_GLSL}
    void main() {
      float h = clamp((vP.y - uY0) / max(1e-5, uY1 - uY0), 0.0, 1.0);
      float front = uFill * 1.08 - 0.04;
      float mask = smoothstep(front + 0.035, front - 0.035, h);
      float ndv = abs(dot(normalize(vN), normalize(vV)));
      float thick = pow(ndv, 0.7);
      float n = clNoise(vP * 60.0 + vec3(uSeed, -uTime * 0.4, uTime * 0.15)) * 0.6 + clNoise(vP * 140.0 - vec3(0.0, uTime * 0.6, uSeed)) * 0.4;
      float a = uDensity * mask * thick * (0.7 + 0.6 * n);
      a *= 1.0 - uTopFade * smoothstep(0.75, 1.0, h);
      gl_FragColor = vec4(uColor, clamp(a, 0.0, 0.93));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  class GasVolume {
    constructor(container, o = {}) {
      this.container = container;
      this.uniforms = {
        uColor: { value: new T.Color(o.color ?? 0xb9d23c) }, uDensity: { value: o.density ?? 0.5 }, uFill: { value: 0 },
        uY0: { value: 0 }, uY1: { value: 1 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 20 }, uTopFade: { value: o.topFade ?? 0 },
      };
      this.material = new T.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GAS_VERT, fragmentShader: GAS_FRAG, transparent: true, depthWrite: false });
      this.mesh = new T.Mesh(new T.BufferGeometry(), this.material);
      this.mesh.visible = false;
      container.addContent(this.mesh, 1);
      this.y0 = container.yMin; this.y1 = container.yMax;
      this.setBounds(o.yMin ?? container.yMin, o.yMax ?? container.yMax);
      this.setFill(o.fill ?? 0);
    }
    /** 气体占据的高度范围（例如液面以上到瓶口） */
    setBounds(y0, y1) {
      if (Math.abs(y0 - this.y0) < 1e-6 && Math.abs(y1 - this.y1) < 1e-6 && this._built) return;
      this.y0 = y0; this.y1 = y1; this._built = true;
      const p = this.container.inner, pts = [], gap = 0.0009;
      const add = (r, y) => pts.push([Math.max(r - gap, 1e-5), y]);
      add(this.container.radiusAt(y0), y0);
      for (let i = 0; i < p.length; i++) if (p[i][1] > y0 + 1e-6 && p[i][1] < y1 - 1e-6) add(p[i][0], p[i][1]);
      add(this.container.radiusAt(y1), y1);
      this.mesh.geometry.dispose();
      this.mesh.geometry = A.lathe(pts, 40);
      this.uniforms.uY0.value = y0; this.uniforms.uY1.value = y1;
    }
    setFill(f) { this.fill = clamp(f); this.uniforms.uFill.value = this.fill; this.mesh.visible = this.fill > 0.003; }
    setDensity(d) { this.uniforms.uDensity.value = d; }
    setColor(c) { this.uniforms.uColor.value.set(c); }
    update(time) { this.uniforms.uTime.value = time; }
  }
  E.GasVolume = GasVolume;

  /* ------------------------------ 粒子系统 ------------------------------ */
  const P_VERT = `
    attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
    void main() {
      vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * uScale / max(0.05, -mv.z);
    }`;
  const P_FRAG = {
    soft: `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d); a *= a;
        if (a * vColor.a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb, vColor.a * a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    bubble: `
      varying vec4 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float ring = smoothstep(1.0, 0.86, d) * smoothstep(0.5, 0.82, d);
        float hl = smoothstep(0.3, 0.0, length(c - vec2(-0.16, -0.18)));
        float a = ring * 0.85 + hl * 0.9 + smoothstep(1.0, 0.0, d) * 0.1;
        if (a * vColor.a < 0.01) discard;
        gl_FragColor = vec4(vColor.rgb, vColor.a * a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  class Particles {
    /**
     * @param {object} o { max, additive, style:'soft'|'bubble', renderOrder }
     * 坐标均为世界坐标（粒子对象挂在场景根节点下）
     */
    constructor(o = {}) {
      this.max = o.max || 400;
      const n = this.max;
      this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
      const geo = (this.geo = new T.BufferGeometry());
      geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aColor', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aSize', new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage));
      this.mat = new T.ShaderMaterial({
        uniforms: { uScale: { value: 1000 } }, vertexShader: P_VERT, fragmentShader: P_FRAG[o.style || 'soft'],
        transparent: true, depthWrite: false, blending: o.additive ? T.AdditiveBlending : T.NormalBlending,
      });
      this.points = new T.Points(geo, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = o.renderOrder ?? 500;
      this.p = [];
      for (let i = 0; i < n; i++) this.p.push({ alive: false });
      this.cursor = 0;
      this._c0 = new T.Color(); this._c1 = new T.Color();
    }
    /**
     * 发射一个粒子。o: { pos:[x,y,z]|Vector3, vel:[x,y,z], life, size, size1, color, color1,
     *   alpha, alpha1, gravity, drag, turb, fadeIn, bound:{cx,cz,r|fn(y),y0,y1}, killY }
     */
    spawn(o) {
      let i = this.cursor, tries = 0;
      while (this.p[i].alive && tries < this.max) { i = (i + 1) % this.max; tries++; }
      this.cursor = (i + 1) % this.max;
      const q = this.p[i], pos = o.pos, vel = o.vel;
      q.alive = true; q.age = 0; q.life = o.life ?? 1;
      if (pos && pos.isVector3) { q.x = pos.x; q.y = pos.y; q.z = pos.z; } else { q.x = pos ? pos[0] : 0; q.y = pos ? pos[1] : 0; q.z = pos ? pos[2] : 0; }
      if (vel && vel.isVector3) { q.vx = vel.x; q.vy = vel.y; q.vz = vel.z; } else { q.vx = vel ? vel[0] : 0; q.vy = vel ? vel[1] : 0; q.vz = vel ? vel[2] : 0; }
      q.s0 = o.size ?? 0.01; q.s1 = o.size1 ?? q.s0;
      const c0 = this._c0.set(o.color ?? 0xffffff), c1 = this._c1.set(o.color1 ?? o.color ?? 0xffffff);
      q.r = c0.r; q.g = c0.g; q.b = c0.b; q.r1 = c1.r; q.g1 = c1.g; q.b1 = c1.b;
      q.a0 = o.alpha ?? 1; q.a1 = o.alpha1 ?? 0;
      q.grav = o.gravity ?? 0; q.drag = o.drag ?? 0; q.turb = o.turb ?? 0; q.fadeIn = o.fadeIn ?? 0.0001;
      q.bound = o.bound || null; q.killY = o.killY ?? null;
      return q;
    }
    clear() { for (const q of this.p) q.alive = false; this.size.fill(0); this.geo.attributes.aSize.needsUpdate = true; }
    update(dt) {
      const st = CL.stage;
      if (st) this.mat.uniforms.uScale.value = (st.height * st.pixelRatio) / (2 * Math.tan((st.camera.fov * Math.PI) / 360));
      const P = this.p, pos = this.pos, col = this.col, siz = this.size;
      for (let i = 0; i < this.max; i++) {
        const q = P[i];
        if (!q.alive) { siz[i] = 0; continue; }
        q.age += dt;
        if (q.age >= q.life) { q.alive = false; siz[i] = 0; continue; }
        if (q.drag) { const f = Math.exp(-q.drag * dt); q.vx *= f; q.vy *= f; q.vz *= f; }
        q.vy += q.grav * dt;
        if (q.turb) {
          q.vx += (Math.random() - 0.5) * q.turb * dt; q.vz += (Math.random() - 0.5) * q.turb * dt; q.vy += (Math.random() - 0.5) * q.turb * 0.5 * dt;
        }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.killY != null && q.y >= q.killY) { q.alive = false; siz[i] = 0; continue; }
        const b = q.bound;
        if (b) {
          if (q.y > b.y1) { q.y = b.y1; q.vy = -Math.abs(q.vy) * 0.25; }
          if (q.y < b.y0) { q.y = b.y0; q.vy = Math.abs(q.vy) * 0.25; }
          const rr = (typeof b.r === 'function' ? b.r(q.y) : b.r) - 0.002;
          const dx = q.x - b.cx, dz = q.z - b.cz, d = Math.hypot(dx, dz);
          if (d > rr && d > 1e-9) {
            const nx = dx / d, nz = dz / d;
            q.x = b.cx + nx * rr; q.z = b.cz + nz * rr;
            const vn = q.vx * nx + q.vz * nz;
            if (vn > 0) { q.vx -= 1.4 * vn * nx; q.vz -= 1.4 * vn * nz; }
          }
        }
        const k = q.age / q.life;
        pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
        siz[i] = q.s0 + (q.s1 - q.s0) * k;
        const fade = Math.min(1, q.age / q.fadeIn);
        col[i * 4] = q.r + (q.r1 - q.r) * k; col[i * 4 + 1] = q.g + (q.g1 - q.g) * k; col[i * 4 + 2] = q.b + (q.b1 - q.b) * k;
        col[i * 4 + 3] = (q.a0 + (q.a1 - q.a0) * k) * fade;
      }
      const at = this.geo.attributes;
      at.position.needsUpdate = true; at.aColor.needsUpdate = true; at.aSize.needsUpdate = true;
    }
  }
  E.Particles = Particles;

  /** 气泡发生器：液体中自导管口上升的气泡 */
  class BubbleEmitter {
    constructor(ps, o = {}) {
      this.ps = ps;
      this.o = Object.assign({ rate: 0, spread: 0.004, rise: 0.05, speed: 0.16, size: 0.0045, color: 0xffffff, alpha: 0.85 }, o);
      this.origin = A.toV3(o.origin || [0, 0, 0]);
      this.parent = o.parent || null;
      this.rate = this.o.rate;
      this.acc = 0;
      this._v = new T.Vector3();
    }
    update(dt) {
      if (this.rate <= 0) return;
      this.acc += this.rate * dt;
      const o = this.o, v = this._v;
      while (this.acc >= 1) {
        this.acc -= 1;
        v.copy(this.origin);
        if (this.parent) this.parent.localToWorld(v);
        const sp = o.speed * (0.75 + Math.random() * 0.5), sz = o.size * (0.6 + Math.random() * 0.8);
        this.ps.spawn({
          pos: [v.x + (Math.random() - 0.5) * o.spread, v.y, v.z + (Math.random() - 0.5) * o.spread],
          vel: [(Math.random() - 0.5) * 0.012, sp, (Math.random() - 0.5) * 0.012],
          life: (o.rise / sp) * 1.6, size: sz, size1: sz * 1.25, color: o.color, alpha: o.alpha, alpha1: o.alpha * 0.8,
          turb: 0.02, killY: v.y + o.rise, fadeIn: 0.03,
        });
      }
    }
  }
  E.BubbleEmitter = BubbleEmitter;

  /* ------------------------------ 导管中的气流 ------------------------------ */
  class Flow {
    /**
     * @param {object} o { sample:(t,out)=>void, length, count, color, size, speed, radius }
     */
    constructor(o = {}) {
      this.sample = o.sample;
      this.len = o.length || 0.3;
      this.count = o.count || 24;
      this.size = o.size ?? 0.0075;
      this.speed = o.speed ?? 0.2;
      this.radius = o.radius ?? 0.0016;
      this.rate = 0;
      const n = this.count;
      this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.siz = new Float32Array(n);
      const c = new T.Color(o.color ?? 0xc4de45);
      for (let i = 0; i < n; i++) { this.col.set([c.r, c.g, c.b, 0], i * 4); this.siz[i] = 0; }
      const geo = (this.geo = new T.BufferGeometry());
      geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aColor', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aSize', new T.BufferAttribute(this.siz, 1).setUsage(T.DynamicDrawUsage));
      this.mat = new T.ShaderMaterial({ uniforms: { uScale: { value: 1000 } }, vertexShader: P_VERT, fragmentShader: P_FRAG.soft, transparent: true, depthWrite: false });
      this.points = new T.Points(geo, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = o.renderOrder ?? 410;
      this.items = [];
      for (let i = 0; i < n; i++) {
        this.items.push({ t: Math.random(), sp: 0.75 + Math.random() * 0.5, ox: (Math.random() - 0.5) * 2, oy: (Math.random() - 0.5) * 2, oz: (Math.random() - 0.5) * 2 });
      }
      this._v = new T.Vector3();
    }
    setCurve(sample, length) { this.sample = sample; if (length) this.len = length; }
    /** 0..1：气流强度（决定可见粒子数） */
    setRate(r) { this.rate = clamp(r); }
    update(dt) {
      const st = CL.stage;
      if (st) this.mat.uniforms.uScale.value = (st.height * st.pixelRatio) / (2 * Math.tan((st.camera.fov * Math.PI) / 360));
      const active = Math.round(this.rate * this.count), v = this._v, r = this.radius;
      for (let i = 0; i < this.count; i++) {
        const it = this.items[i];
        if (i >= active || !this.sample) { this.siz[i] = 0; continue; }
        it.t += (this.speed * it.sp * dt) / this.len;
        if (it.t >= 1) it.t -= 1;
        this.sample(it.t, v);
        this.pos[i * 3] = v.x + it.ox * r; this.pos[i * 3 + 1] = v.y + it.oy * r; this.pos[i * 3 + 2] = v.z + it.oz * r;
        this.siz[i] = this.size * (0.8 + 0.4 * it.sp);
        this.col[i * 4 + 3] = Math.min(1, this.rate * 1.5) * Math.min(1, it.t * 10, (1 - it.t) * 10) * 0.9;
      }
      const at = this.geo.attributes;
      at.position.needsUpdate = true; at.aColor.needsUpdate = true; at.aSize.needsUpdate = true;
    }
  }
  E.Flow = Flow;

  /* ------------------------------ 火焰 ------------------------------ */
  const FLAME_VERT = `
    uniform float uTime, uPower, uSeed; varying float vH; varying vec3 vN; varying vec3 vV;
    void main() {
      vH = uv.y;
      vec3 p = position;
      float w = sin(uTime * 9.0 + p.y * 90.0 + uSeed) * 0.5 + sin(uTime * 14.3 + p.y * 160.0 + p.x * 40.0) * 0.5;
      p.x += w * 0.0035 * vH * uPower;
      p.z += cos(uTime * 11.0 + p.y * 120.0 + uSeed) * 0.003 * vH * uPower;
      p.y *= mix(0.3, 1.0, uPower);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const FLAME_FRAG = `
    uniform vec3 uColA, uColB; uniform float uPower, uAlpha; varying float vH; varying vec3 vN; varying vec3 vV;
    void main() {
      float ndv = abs(dot(normalize(vN), normalize(vV)));
      float body = pow(ndv, 1.15);
      vec3 col = mix(uColA, uColB, smoothstep(0.1, 0.62, vH));
      float a = body * smoothstep(0.0, 0.06, vH) * (1.0 - smoothstep(0.5, 1.0, vH)) * uPower * uAlpha;
      gl_FragColor = vec4(col, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const FLAME_PRESETS = {
    alcohol: { a: [0.18, 0.4, 1.0], b: [1.7, 1.05, 0.3], light: 0xffb060, inner: [0.1, 0.28, 0.95] },
    bunsen: { a: [0.15, 0.35, 1.0], b: [0.5, 0.75, 1.5], light: 0x9fc0ff, inner: [0.08, 0.2, 0.9] },
    hydrogen: { a: [0.3, 0.5, 1.1], b: [0.9, 1.1, 1.6], light: 0xa9c8ff, inner: [0.2, 0.35, 1.0] },
    pale: { a: [0.75, 0.85, 1.0], b: [1.25, 1.3, 1.35], light: 0xe6eeff, inner: [0.6, 0.75, 1.0] },
    sodium: { a: [1.3, 0.8, 0.15], b: [2.0, 1.35, 0.3], light: 0xffc040, inner: [1.2, 0.7, 0.1] },
    copper: { a: [0.5, 1.0, 0.55], b: [1.3, 1.5, 0.5], light: 0xc8ff80, inner: [0.3, 0.9, 0.5] },
    iron: { a: [1.3, 0.55, 0.12], b: [1.9, 1.1, 0.35], light: 0xff9a40, inner: [1.2, 0.5, 0.1] },
  };
  class Flame {
    /** @param {object} o { type, height, radius, light:boolean } */
    constructor(o = {}) {
      const p = FLAME_PRESETS[o.type || 'alcohol'];
      const H = o.height ?? 0.05, R = o.radius ?? 0.013;
      this.group = new T.Group();
      this.power = 1; this._seed = Math.random() * 10;
      const mk = (h, r, colA, colB, alpha) => {
        const pts = [];
        for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new T.Vector2(Math.max(r * 2.05 * Math.sqrt(t) * Math.pow(1 - t, 0.85), 1e-5), t * h)); }
        const u = { uTime: { value: 0 }, uPower: { value: 1 }, uSeed: { value: this._seed }, uColA: { value: new T.Vector3(...colA) }, uColB: { value: new T.Vector3(...colB) }, uAlpha: { value: alpha } };
        const mat = new T.ShaderMaterial({ uniforms: u, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
        const m = new T.Mesh(new T.LatheGeometry(pts, 24), mat);
        m.renderOrder = 520;
        this.group.add(m);
        return u;
      };
      this.uOuter = mk(H, R, p.a, p.b, 1);
      this.uInner = mk(H * 0.62, R * 0.5, p.inner, p.inner, 0.55);
      if (o.light !== false) {
        // 衰减指数取 1.1：既照亮台面与墙面，又不至于把紧挨火焰的器皿烤成一片白
        this.light = new T.PointLight(p.light, 0, 1.6, 1.1);
        this.light.position.y = H * 0.8;
        this.group.add(this.light);
      }
      this.lightPower = o.lightPower ?? 0.11;
      this.setPower(o.power ?? 1);
    }
    setPower(p) {
      this.power = clamp(p);
      this.group.visible = this.power > 0.01;
    }
    update(time) {
      if (!this.group.visible) return;
      const fl = 1 + 0.06 * Math.sin(time * 17 + this._seed) + 0.04 * Math.sin(time * 29.3 + this._seed * 2);
      for (const u of [this.uOuter, this.uInner]) { u.uTime.value = time; u.uPower.value = this.power * fl; }
      if (this.light) this.light.intensity = this.lightPower * this.power * fl;
    }
  }
  E.Flame = Flame;
})(window);
