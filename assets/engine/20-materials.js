/* ============================================================================
 * ChemLab 3D 引擎 · 20-materials
 * 写实材质库：硼硅玻璃（菲涅尔边缘 + 完整镜面反射）、液体、金属、橡胶、
 * 陶瓷、木材、纸张、布条、粉末，以及全部程序化纹理（不依赖任何外部图片）
 * ========================================================================== */
(function (global) {
  'use strict';
  const CL = global.ChemLab, T = global.THREE;
  const M = (CL.mat = {});

  /* ------------------------------ 程序化纹理 ------------------------------ */
  function canvasTex(w, hgt, draw, o = {}) {
    const c = document.createElement('canvas');
    c.width = w; c.height = hgt;
    draw(c.getContext('2d'), w, hgt);
    const t = new T.CanvasTexture(c);
    t.colorSpace = o.linear ? T.NoColorSpace : T.SRGBColorSpace;
    if (o.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
    t.anisotropy = 8;
    return t;
  }
  M.canvasTex = canvasTex;

  /** 瓷砖墙：一张贴图 = 2×2 块砖 */
  M.tileTexture = (repX, repY, base = [86, 94, 103]) => canvasTex(512, 512, (g, w, hgt) => {
    const r = CL.rng(7);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const v = (r() - 0.5) * 10;
      g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
      g.fillRect(i * 256, j * 256, 256, 256);
    }
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.05})`;
      g.fillRect(r() * w, r() * hgt, 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(20,24,28,0.55)'; g.lineWidth = 5;
    for (let i = 0; i <= 2; i++) {
      g.beginPath(); g.moveTo(i * 256, 0); g.lineTo(i * 256, hgt); g.stroke();
      g.beginPath(); g.moveTo(0, i * 256); g.lineTo(w, i * 256); g.stroke();
    }
  }, { repeat: [repX, repY] });

  /** 实验台面：深色环氧树脂，带细微颗粒 */
  M.benchTexture = (repX = 4, repY = 2) => canvasTex(512, 512, (g, w, hgt) => {
    const r = CL.rng(11);
    g.fillStyle = '#2b2f34'; g.fillRect(0, 0, w, hgt);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.025})` : `rgba(0,0,0,${r() * 0.08})`;
      const s = 1 + r() * 1.6;
      g.fillRect(r() * w, r() * hgt, s, s);
    }
  }, { repeat: [repX, repY] });

  /** 浅色木纹 */
  M.woodTexture = (repX = 1, repY = 1) => canvasTex(512, 256, (g, w, hgt) => {
    const r = CL.rng(23);
    g.fillStyle = '#d6b98c'; g.fillRect(0, 0, w, hgt);
    for (let i = 0; i < 90; i++) {
      const y = r() * hgt;
      g.strokeStyle = `rgba(${120 + r() * 40},${80 + r() * 30},${40 + r() * 20},${0.05 + r() * 0.12})`;
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 + (r() - 0.5) * 2);
      g.stroke();
    }
  }, { repeat: [repX, repY] });

  /** 金属网（石棉网/陶土网）：透明底 + 铁丝网格 */
  M.gauzeTexture = () => canvasTex(256, 256, (g, w, hgt) => {
    g.clearRect(0, 0, w, hgt);
    g.strokeStyle = '#8b9096'; g.lineWidth = 2.2;
    for (let i = 0; i <= 16; i++) {
      const p = (i / 16) * w;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, hgt); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
    }
    g.strokeStyle = '#5d6268'; g.lineWidth = 9;
    g.strokeRect(4, 4, w - 8, hgt - 8);
  });

  /** 织物纹理（近白色，颜色由材质 color 着色，便于做褪色动画） */
  M.clothTexture = () => canvasTex(128, 128, (g, w, hgt) => {
    const r = CL.rng(31);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, hgt);
    for (let i = 0; i < 32; i++) {
      g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.05})`;
      g.fillRect(0, i * 4, w, 1);
      g.fillRect(i * 4, 0, 1, hgt);
    }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.07})`; g.fillRect(r() * w, r() * hgt, 2, 2); }
  }, { repeat: [2, 5] });

  /** 灰度噪声（凹凸/粗糙度用） */
  M.noiseTexture = (seed = 3, n = 256, rep = 1) => canvasTex(n, n, (g, w, hgt) => {
    const r = CL.rng(seed), img = g.createImageData(w, hgt);
    for (let i = 0; i < w * hgt; i++) {
      const v = Math.floor(255 * CL.clamp(0.5 + (r() - 0.5) * 1.4));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { linear: true, repeat: [rep, rep] });

  /* ------------------------------ 玻璃 ------------------------------
   * 做法：漫反射为 0，只保留镜面反射；混合方程设为 (One, OneMinusSrcAlpha)，
   * 这样高光/环境反射以 100% 亮度叠加在背景上，而玻璃本体按 alpha 衰减背景；
   * alpha 由菲涅尔项驱动——正视处几乎全透明，掠射角（轮廓边缘）明显变亮变厚。
   * ---------------------------------------------------------------------- */
  M.glass = function (side, o = {}) {
    const m = new T.MeshPhysicalMaterial({
      color: 0x000000, metalness: 0, roughness: o.roughness ?? 0.035, ior: o.ior ?? 1.5, specularIntensity: 1,
      clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: o.env ?? 1.25,
      transparent: true, opacity: o.base ?? 0.05, depthWrite: false, side: side ?? T.FrontSide,
      blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    });
    const u = {
      clFresPow: { value: o.fresPow ?? 2.6 },
      clEdgeAlpha: { value: o.edge ?? 0.55 },
      clTint: { value: new T.Color(o.tint ?? 0xdcefef) },
      clTintK: { value: o.tintK ?? 0.2 },
    };
    m.userData.u = u;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float clFresPow;\nuniform float clEdgeAlpha;\nuniform vec3 clTint;\nuniform float clTintK;')
        .replace('#include <opaque_fragment>', [
          'float clNV = saturate( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ) );',
          'float clFres = pow( 1.0 - clNV, clFresPow );',
          'diffuseColor.a = mix( diffuseColor.a, clEdgeAlpha, clFres );',
          'outgoingLight += clTint * clFres * clTintK;',
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
        ].join('\n'));
    };
    m.customProgramCacheKey = () => 'cl-glass';
    return m;
  };

  /** 把一个几何体包成「后壁 + 前壁」两层玻璃网格 */
  M.glassObject = function (geometry, o = {}) {
    const g = new T.Group();
    const back = new T.Mesh(geometry, M.glass(T.BackSide, Object.assign({}, o, { env: (o.env ?? 1.25) * 0.75, base: (o.base ?? 0.05) * 0.8 })));
    const front = new T.Mesh(geometry, M.glass(T.FrontSide, o));
    g.add(back, front);
    return { group: g, back, front, geometry };
  };

  /** 磨砂玻璃（毛玻璃片） */
  M.frostedGlass = function (o = {}) {
    return M.glass(T.FrontSide, Object.assign({ roughness: 0.5, base: 0.3, edge: 0.65, tint: 0xf2f6f6, tintK: 0.3, env: 0.8, fresPow: 1.6 }, o));
  };

  /* ------------------------------ 液体 ------------------------------
   * 液体本体：带色半透明体，掠射角处光程更长 → 颜色加深、略不透明；
   * 液面：与玻璃同样的「只留镜面反射」做法，颜色由下方液体透出，
   *       所以无色液体看起来是清亮的，浓色溶液看起来是饱和的。
   * ---------------------------------------------------------------------- */
  M.liquid = function (o = {}) {
    const m = new T.MeshPhysicalMaterial({
      color: o.color ?? 0xffffff, transparent: true, opacity: o.opacity ?? 0.4, roughness: o.roughness ?? 0.06, metalness: 0,
      envMapIntensity: o.env ?? 0.9, side: T.DoubleSide, depthWrite: false,
    });
    const u = { clEdgeK: { value: o.edge ?? 0.45 } };
    m.userData.u = u;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float clEdgeK;')
        .replace('#include <opaque_fragment>', [
          'float clNV = saturate( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ) );',
          'float clFres = pow( 1.0 - clNV, 2.2 );',
          'outgoingLight *= 1.0 - clEdgeK * clFres;',
          'diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + 0.9 * clFres ) );',
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
        ].join('\n'));
    };
    m.customProgramCacheKey = () => 'cl-liquid';
    return m;
  };
  M.liquidSurface = function (o = {}) {
    return M.glass(T.DoubleSide, {
      roughness: 0.02, ior: 1.33, base: CL.clamp((o.opacity ?? 0.4) * 0.22, 0.04, 0.3), edge: 0.34,
      tint: o.color ?? 0xdfeaf0, tintK: 0.16, fresPow: 2.0, env: 0.8,
    });
  };

  /* ------------------------------ 不透明材质 ------------------------------ */
  M.metal = (color, roughness = 0.3, metalness = 1) => new T.MeshStandardMaterial({ color, roughness, metalness });
  M.chrome = () => new T.MeshStandardMaterial({ color: 0x8e969e, roughness: 0.3, metalness: 1, envMapIntensity: 0.7 });
  M.paint = (color = 0x3c4858) => new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3 });
  M.rubber = (color = 0x4b2b23) => new T.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
  M.latex = (color = 0xc58a3a) => new T.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, sheen: 0.4, sheenColor: new T.Color(0xffe2b0) });
  M.ceramic = (color = 0xf1efe9) => new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0 });
  M.plastic = (color = 0xe8eaed) => new T.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0 });
  M.paper = (color = 0xfafaf4) => new T.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: T.DoubleSide });
  let _clothTex = null;
  M.cloth = (color = 0xc23b3b) => {
    if (!_clothTex) _clothTex = M.clothTexture();
    return new T.MeshStandardMaterial({ color, roughness: 1, metalness: 0, map: _clothTex, side: T.DoubleSide });
  };
  let _noise = null;
  M.powder = (color = 0x1b1a19) => {
    if (!_noise) _noise = M.noiseTexture(5, 128, 3);
    return new T.MeshStandardMaterial({ color, roughness: 0.96, metalness: 0, bumpMap: _noise, bumpScale: 2.5 });
  };
  M.wood = (repX = 1, repY = 1) => new T.MeshStandardMaterial({ map: M.woodTexture(repX, repY), roughness: 0.6, metalness: 0 });
  M.bench = (repX = 4, repY = 2) => new T.MeshStandardMaterial({ map: M.benchTexture(repX, repY), roughness: 0.44, metalness: 0, envMapIntensity: 0.6 });
  M.tileWall = (repX, repY, base) => new T.MeshStandardMaterial({ map: M.tileTexture(repX, repY, base), roughness: 0.32, metalness: 0, envMapIntensity: 0.7 });
  M.emissive = (color, intensity = 1) => new T.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: intensity, roughness: 0.6 });

  /** 柔和的圆形接触阴影（贴在台面上，给透明玻璃器皿“落地感”） */
  let _blobTex = null;
  M.blobShadow = function (opacity = 0.35) {
    if (!_blobTex) {
      _blobTex = canvasTex(128, 128, (g, w, hgt) => {
        const grd = g.createRadialGradient(w / 2, hgt / 2, 0, w / 2, hgt / 2, w / 2);
        grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.fillRect(0, 0, w, hgt);
      });
    }
    return new T.MeshBasicMaterial({ map: _blobTex, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  };
})(window);
