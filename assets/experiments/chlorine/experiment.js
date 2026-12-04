/* ============================================================================
 * 实验：氯气的实验室制备与性质验证
 * 装置：圆底烧瓶 + 分液漏斗 + 酒精灯 → 饱和食盐水 → 浓硫酸 → 三通活塞
 *       ├─ 集气瓶（向上排空气法）→ 倒置漏斗 + NaOH 尾气吸收
 *       └─ 软管 + 玻璃导管 → 性质验证瓶（布条 / 试纸 / 金属 / 氢气）
 * 单位：米、秒；体积在仿真里用 mL
 * ========================================================================== */
(function () {
  'use strict';
  const CL = window.ChemLab, T = THREE, A = CL.app, M = CL.mat, V = A.V3;
  const { clamp, lerp, fmt } = CL;
  const ML = 1e-6;          // 1 mL = 1e-6 m³
  const VMOL = 24465;       // 25 ℃、101 kPa 下 1 mol 气体的体积（mL）
  const M_MNO2 = 86.94;
  const CL2 = 0xb9d23c;     // 氯气：黄绿色
  const I2BLUE = 0x2244cc;  // 淀粉遇 I₂：蓝色
  const TIP = '拖动旋转 · 滚轮缩放 · 右键平移 · 点击仪器查看作用';

  const { stage, ui } = CL.startExperiment({
    title: '氯气的实验室制备与性质验证',
    subtitle: 'MnO₂ + 浓盐酸 · 除杂 · 干燥 · 向上排空气法收集 · 性质验证 · 尾气吸收',
    background: 0x151a20,
  });
  const scene = stage.scene, LIFT = A.LIFT;

  /* ============================== 场景 ============================== */
  const bench = new T.Mesh(new T.BoxGeometry(2.4, 0.06, 0.94), M.bench(7, 3));
  bench.position.set(0.13, -0.03, 0); bench.receiveShadow = true; scene.add(bench);
  const wall = new T.Mesh(new T.PlaneGeometry(2.9, 1.8), M.tileWall(9, 5.6, [62, 70, 80]));
  wall.position.set(0.13, 0.9, -0.47); wall.receiveShadow = true; scene.add(wall);

  // 各工位的 x 坐标；性质验证区前后两排（后排垫高）。h2 为已收集好的一瓶氢气，tail 为尾气吸收
  const X = { gen: -0.5, w1: -0.3, w2: -0.17, cock: -0.06, col: 0.06, lamp2: 0.16, p0: 0.25, dp: 0.105, h2: 0.67, tail: 0.81 };
  const ZF = 0.11, ZB = -0.11, YB = 0.13;
  const stepBlock = new T.Mesh(new T.BoxGeometry(0.54, YB, 0.13), M.paint(0x3a4350));
  stepBlock.position.set(0.46, YB / 2, ZB); stepBlock.castShadow = stepBlock.receiveShadow = true; scene.add(stepBlock);

  const blob = (x, z, r, y = 0, op = 0.32) => { const s = A.blobShadow(r, r, op); s.position.set(x, y + 0.0003, z); scene.add(s); return s; };

  /* ============================== 发生装置 ============================== */
  const flaskY = 0.165, RODZ = -0.12;
  const stand = A.ironStand({ rodH: 0.62, baseW: 0.2, baseD: 0.13 });
  stand.group.position.set(X.gen, 0, RODZ); scene.add(stand.group);
  const flask = A.flask(); flask.group.position.set(X.gen, flaskY, 0); scene.add(flask.group);
  scene.add(A.ring({ from: V(X.gen, 0.156, RODZ), to: V(X.gen, 0.156, 0), radius: 0.043 }));
  const gauze = A.gauze(0.125); gauze.position.set(X.gen, 0.157, 0); scene.add(gauze);
  if (gauze.children[1]) gauze.children[1].material = M.ceramic(0x8f8b84);   // 陶土圆片压暗，避免被主光烤成一片白
  const lamp = A.alcoholLamp(); A.place(lamp.group, X.gen, 0); scene.add(lamp.group);
  const flame1 = new CL.fx.Flame({ type: 'alcohol', height: 0.055, radius: 0.013 });
  flame1.group.position.set(X.gen, LIFT + lamp.wickTop - 0.004, 0); scene.add(flame1.group);
  blob(X.gen, 0, 0.06, 0, 0.4);

  const neckTop = flaskY + flask.topY;                  // 瓶颈上口
  const sepX = X.gen - 0.006, sepY = neckTop + 0.028;   // 分液漏斗：局部 y=0 为活塞轴线
  const sep = A.sepFunnel(); sep.group.position.set(sepX, sepY, 0); scene.add(sep.group);
  const sepLiq = sep.liquid({ color: 0xe6eef2, opacity: 0.2 });
  const sepPlug = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.02, 16), M.ceramic());
  sepPlug.rotation.z = Math.PI / 2; sepPlug.position.set(sepX, sepY, 0); scene.add(sepPlug);
  const sepHandle = new T.Group(); sepHandle.position.set(sepX, sepY, 0); scene.add(sepHandle);
  const sepKnob = new T.Mesh(new T.BoxGeometry(0.005, 0.02, 0.006), M.plastic(0x2f6fd0));
  sepKnob.position.x = -0.014; sepHandle.add(sepKnob);
  const sepStopper = A.stopper({ rTop: 0.0086, rBot: 0.0072, h: 0.016 });
  sepStopper.position.set(sepX, sepY + sep.topY - 0.001, 0); scene.add(sepStopper);
  const flaskStopper = A.stopper({ rTop: 0.0185, rBot: 0.0148, h: 0.024 });
  flaskStopper.position.set(X.gen, neckTop + 0.002, 0); scene.add(flaskStopper);
  scene.add(A.clamp({ from: V(X.gen, neckTop - 0.035, RODZ), to: V(X.gen, neckTop - 0.035, 0), radius: 0.0185 }));
  scene.add(A.clamp({ from: V(X.gen, sepY + 0.09, RODZ), to: V(sepX, sepY + 0.09, 0), radius: 0.0105 }));

  // MnO₂ 粉末：贴在烧瓶内底的一层球冠
  const POWDER_HMAX = 0.0126, CAP_R = 0.0398, CAP_TH = Math.acos((CAP_R - POWDER_HMAX) / CAP_R);
  const capGeo = new T.SphereGeometry(CAP_R, 32, 14, 0, Math.PI * 2, Math.PI - CAP_TH, CAP_TH);
  capGeo.translate(0, CAP_R, 0);
  const powderMat = M.powder(); powderMat.side = T.DoubleSide;   // 从上方看到的是球冠的内凹面
  const powder = new T.Mesh(capGeo, powderMat);
  powder.position.set(X.gen, flaskY + 0.0425 - CAP_R, 0); powder.visible = false; scene.add(powder);
  const powderH = () => 0.003 + 0.0012 * S.p.mMnO2;
  const setPowder = (h) => { const k = clamp(h / POWDER_HMAX, 0.02, 1); powder.scale.set(Math.min(1, 0.45 + 0.55 * Math.sqrt(k)), k, Math.min(1, 0.45 + 0.55 * Math.sqrt(k))); };

  const fl = flask.liquid({ color: 0xe9dcdf, opacity: 0.2 });
  const fg = flask.gas({ color: CL2, density: 0.5, yMin: fl.level, yMax: flask.yMax - 0.03 });
  let gasY = fl.level;

  // 检查气密性用的「手」
  const skin = new T.MeshStandardMaterial({ color: 0xd9a57f, roughness: 0.65, metalness: 0 });
  const hand = new T.Group();
  const palm = new T.Mesh(new T.SphereGeometry(0.036, 20, 14), skin); palm.scale.set(1.15, 1.25, 0.42); hand.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new T.Mesh(new T.CapsuleGeometry(0.0085, 0.03, 6, 12), skin);
    f.rotation.x = -Math.PI / 2.6; f.position.set(-0.03 + i * 0.02, 0.036, -0.022); hand.add(f);
  }
  const thumb = new T.Mesh(new T.CapsuleGeometry(0.0095, 0.028, 6, 12), skin);
  thumb.rotation.set(-Math.PI / 2.6, 0, -0.9); thumb.position.set(0.05, 0, -0.018); hand.add(thumb);
  hand.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  hand.visible = false; scene.add(hand);
  const HAND_ON = [X.gen - 0.03, 0.205, 0.056], HAND_OFF = [X.gen - 0.14, 0.32, 0.3];

  /* ============================== 除杂与干燥 ============================== */
  function makeWash(x, color, opacity) {
    const b = A.washBottle(); A.place(b.group, x, 0); scene.add(b.group);
    const liq = b.liquid({ color, opacity }); liq.setFraction(0.5);
    const gas = b.gas({ color: CL2, density: 0.5, yMin: liq.level, yMax: 0.118 });
    const st = A.stopper({ rTop: 0.0205, rBot: 0.0165, h: 0.024 }); st.position.set(x, LIFT + 0.129, 0); scene.add(st);
    blob(x, 0, 0.055);
    return { b, liq, gas, x };
  }
  const W1 = makeWash(X.w1, 0xdfeaf2, 0.14);   // 饱和食盐水：除 HCl
  const W2 = makeWash(X.w2, 0xe9eef0, 0.22);   // 浓硫酸：干燥

  const tubes = {};
  const mkTube = (key, pts) => { const t = A.glassTube(pts); scene.add(t); tubes[key] = t; return t; };
  const gx = X.gen + 0.0085, topY = neckTop + 0.026;
  mkTube('gen', [[gx, neckTop - 0.03, 0], [gx, topY, 0], [X.w1 - 0.008, topY, 0], [X.w1 - 0.008, LIFT + 0.014, 0]]);
  mkTube('w12', [[X.w1 + 0.008, LIFT + 0.112, 0], [X.w1 + 0.008, 0.178, 0], [X.w2 - 0.008, 0.178, 0], [X.w2 - 0.008, LIFT + 0.014, 0]]);
  const cockY = 0.178;
  mkTube('w2s', [[X.w2 + 0.008, LIFT + 0.112, 0], [X.w2 + 0.008, cockY, 0], [X.cock - 0.024, cockY, 0]]);
  // 检查气密性时导管内的水柱
  const sealGeo = new T.CylinderGeometry(0.0027, 0.0027, 0.032, 12); sealGeo.translate(0, 0.016, 0);
  const sealCol = new T.Mesh(sealGeo, new T.MeshStandardMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.6, roughness: 0.1, depthWrite: false }));
  sealCol.position.set(X.w1 - 0.008, LIFT + 0.016, 0); sealCol.visible = false; sealCol.renderOrder = 405; scene.add(sealCol);

  /* ============================== 三通活塞 ============================== */
  const cock = new T.Group(); cock.position.set(X.cock, cockY, 0); scene.add(cock);
  cock.add(A.glassTube([[-0.024, 0, 0], [0.024, 0, 0]]), A.glassTube([[0, 0, 0], [0, 0.022, 0]]));
  const barrel = new T.Mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.026, 20), M.glass(T.DoubleSide, { base: 0.12, edge: 0.7, env: 1.5, fresPow: 2 }));
  barrel.rotation.x = Math.PI / 2; barrel.renderOrder = 400; cock.add(barrel);
  const cockPlug = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.034, 16), M.plastic(0x2f6fd0));
  cockPlug.rotation.x = Math.PI / 2; cock.add(cockPlug);
  const cockLever = new T.Group(); cockLever.position.z = 0.02; cock.add(cockLever);
  const leverMesh = new T.Mesh(new T.BoxGeometry(0.03, 0.0075, 0.006), M.plastic(0x2f6fd0)); leverMesh.position.x = 0.008; cockLever.add(leverMesh);
  const COCK_ANGLE = { collect: 0, prop: Math.PI / 2, closed: -Math.PI / 4 };

  /* ============================== 收集与尾气吸收 ============================== */
  mkTube('sA', [[X.cock + 0.024, cockY, 0], [X.col - 0.009, cockY, 0], [X.col - 0.009, LIFT + 0.012, 0]]);
  const col = A.gasBottle({ r: 0.03, h: 0.1, mouthR: 0.023 }); A.place(col.group, X.col, 0); scene.add(col.group);
  const colGas = col.gas({ color: CL2, density: 0.55 });
  const colLiq = col.liquid({ color: 0xe4eed6, opacity: 0.3 });
  const colStopper = A.stopper({ rTop: 0.025, rBot: 0.0205, h: 0.022 }); colStopper.position.set(X.col, LIFT + 0.103, 0); scene.add(colStopper);
  blob(X.col, 0, 0.05);
  const kiPaper = A.strip({ w: 0.011, h: 0.036, cloth: false, color: 0xe9eef2 });
  kiPaper.position.set(X.col + 0.021, 0.158, 0.004); kiPaper.visible = false; scene.add(kiPaper);

  const beaker = A.beaker({ r: 0.036, h: 0.09 }); A.place(beaker.group, X.tail, 0); scene.add(beaker.group);
  const naoh = beaker.liquid({ color: 0xdfeaf2, opacity: 0.14 }); naoh.setFraction(0.5);
  const funnel = A.funnel({ r: 0.028, coneH: 0.035, stemLen: 0.07 });
  funnel.group.position.set(X.tail, LIFT + naoh.level - 0.001, 0); scene.add(funnel.group);
  blob(X.tail, 0, 0.055);
  const tailTop = 0.205, tailZ = -0.3;
  const tailPts = (yEnd) => [[X.col + 0.009, 0.094, 0], [X.col + 0.009, tailTop, 0], [X.col + 0.009, tailTop, tailZ], [X.tail, tailTop, tailZ], [X.tail, tailTop, 0], [X.tail, yEnd, 0]];
  const tailFunnel = mkTube('tailF', tailPts(LIFT + naoh.level - 0.001 + 0.105));
  const tailTube = mkTube('tailT', tailPts(LIFT + 0.012));
  const tailAir = mkTube('tailA', tailPts(0.15));
  // 倒吸时导管内上升的液柱
  const suckGeo = new T.CylinderGeometry(0.0027, 0.0027, 1, 12); suckGeo.translate(0, 0.5, 0);
  const suckCol = new T.Mesh(suckGeo, new T.MeshStandardMaterial({ color: 0xcfe2ee, transparent: true, opacity: 0.6, roughness: 0.1, depthWrite: false }));
  suckCol.position.set(X.tail, LIFT + 0.012, 0); suckCol.visible = false; suckCol.renderOrder = 405; scene.add(suckCol);

  /* ============================== 性质验证区 ============================== */
  const lamp2 = A.alcoholLamp(); A.place(lamp2.group, X.lamp2, ZB); scene.add(lamp2.group);
  const flame2 = new CL.fx.Flame({ type: 'alcohol', height: 0.05, radius: 0.012, lightPower: 0.045 });
  flame2.group.position.set(X.lamp2, LIFT + lamp2.wickTop - 0.004, ZB); flame2.setPower(0); scene.add(flame2.group);
  blob(X.lamp2, ZB, 0.055);

  const PB = {};
  const solidGeo = new T.SphereGeometry(0.012, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); solidGeo.scale(1, 0.45, 1);
  function addProp(id, col_, row, solidColor) {
    const b = A.gasBottle({ r: 0.028, h: 0.095, mouthR: 0.022 });
    const x = X.p0 + col_ * X.dp, y = row ? YB + LIFT : LIFT, z = row ? ZB : ZF;
    b.group.position.set(x, y, z); scene.add(b.group);
    const gas = b.gas({ color: CL2, density: 0.55 });
    const plate = A.glassPlate(0.062); plate.position.set(x, y + b.topY + 0.0018, z); scene.add(plate);
    const solid = new T.Mesh(solidGeo, M.powder(solidColor)); solid.position.set(x, y + 0.0024, z); solid.visible = false; scene.add(solid);
    blob(x, z, 0.045, row ? YB : 0, 0.3);
    PB[id] = { id, b, gas, plate, solid, liq: null, x, y, z, top: y + b.topY };
  }
  addProp('dry', 0, 0, 0xffffff); addProp('wet', 1, 0, 0xffffff); addProp('ki', 2, 0, 0xffffff);
  addProp('na', 0, 1, 0xf4f4f0); addProp('cu', 1, 1, 0x7a5218); addProp('fe', 2, 1, 0x5a3216); addProp('h2', 3, 1, 0xffffff);

  // 干燥 / 湿润有色布条、淀粉-KI 试纸
  const dryCloth = A.strip({ w: 0.012, h: 0.052, cloth: true, color: 0xc23b3b }); dryCloth.visible = false; scene.add(dryCloth);
  const wetCloth = A.strip({ w: 0.012, h: 0.052, cloth: true, color: 0x9a2626 }); wetCloth.visible = false; scene.add(wetCloth);
  const kiPaper2 = new T.Group();
  const kiDry = A.strip({ w: 0.011, h: 0.02, cloth: false, color: 0xfafaf4 });
  const kiWet = A.strip({ w: 0.011, h: 0.034, cloth: false, color: 0xe9eef2 }); kiWet.position.y = -0.02;
  kiPaper2.add(kiDry, kiWet); kiPaper2.visible = false; scene.add(kiPaper2);

  // 钠（燃烧匙）、铜丝、铁丝
  const spoon = A.combustionSpoon(0.17); spoon.visible = false; scene.add(spoon);
  const naBall = new T.Mesh(new T.SphereGeometry(0.0042, 20, 14), new T.MeshStandardMaterial({ color: 0xd4d8dd, roughness: 0.55, metalness: 1 }));
  naBall.position.y = 0.0015; spoon.add(naBall);
  function makeWire(color, glow) {
    const g = new T.Group(), pts = [];
    for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 6; pts.push(V(Math.cos(a) * 0.0042, 0.004 + (i / 60) * 0.016, Math.sin(a) * 0.0042)); }
    pts.push(V(0, 0.17, 0));
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.38, metalness: 1, emissive: glow, emissiveIntensity: 0 });
    const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 160, 0.0009, 8, false), mat); m.castShadow = true; g.add(m);
    g.visible = false; scene.add(g);
    return { g, mat };
  }
  const cuWire = makeWire(0xb87333, 0xff5a1a), feWire = makeWire(0x74797f, 0xff6a22);

  // 氢气：已收集好的一瓶 + 导管 + 尖嘴
  const h2b = A.gasBottle({ r: 0.028, h: 0.095, mouthR: 0.022 }); h2b.group.position.set(X.h2, YB + LIFT, ZB); scene.add(h2b.group);
  const h2Stopper = A.stopper({ rTop: 0.0225, rBot: 0.0195, h: 0.02 }); h2Stopper.position.set(X.h2, YB + LIFT + 0.098, ZB); scene.add(h2Stopper);
  scene.add(A.glassTube([[X.h2, YB + 0.08, ZB], [X.h2, YB + 0.135, ZB]]));
  const H2_LEN = 0.13, H2_PARK = [X.h2 + 0.012, YB + 0.005, ZB + 0.05];
  const h2Noz = new T.Group(); h2Noz.position.set(...H2_PARK); h2Noz.rotation.z = Math.PI / 2; scene.add(h2Noz);
  h2Noz.add(A.glassTube([[0, 0, 0], [0, H2_LEN, 0]]));
  const flexH = A.flexTube({ r: 0.004 }); scene.add(flexH.mesh);

  // 氯离子检验：试管架 + 试管 + 胶头滴管
  const rackX = X.p0 + 3 * X.dp;
  const rack = new T.Group(); rack.position.set(rackX, 0, ZF); scene.add(rack);
  const rb = new T.Mesh(new T.BoxGeometry(0.11, 0.012, 0.05), M.wood()); rb.position.y = 0.006; rb.castShadow = rb.receiveShadow = true; rack.add(rb);
  for (const sx of [-0.047, 0.047]) { const post = new T.Mesh(new T.BoxGeometry(0.01, 0.1, 0.012), M.wood()); post.position.set(sx, 0.062, -0.016); post.castShadow = true; rack.add(post); }
  const bar = new T.Mesh(new T.BoxGeometry(0.104, 0.008, 0.008), M.wood()); bar.position.set(0, 0.105, -0.016); rack.add(bar);
  const tube = A.testTube(); tube.group.position.set(rackX, 0.0125, ZF); scene.add(tube.group);
  const tubeLiq = tube.liquid({ color: 0xdfeaf2, opacity: 0.16 }); tubeLiq.setFraction(0.2);
  const tubeTop = 0.0125 + tube.topY;
  const dropper = A.dropper({ liquid: 0xffffff }); dropper.group.visible = false; scene.add(dropper.group);

  // 通入性质验证瓶的玻璃导管 + 软管（不用时平放在台面上）
  const NOZ_LEN = 0.16, NOZ_PARK = [0.2, 0.006, 0.2];
  const nozzle = new T.Group(); nozzle.position.set(...NOZ_PARK); nozzle.rotation.z = Math.PI / 2; scene.add(nozzle);
  nozzle.add(A.glassTube([[0, 0, 0], [0, NOZ_LEN, 0]]));
  const flexB = A.flexTube({ r: 0.0042 }); scene.add(flexB.mesh);
  const _a = new T.Vector3(), _b = new T.Vector3(), _lastNoz = new T.Vector3(9, 9, 9);
  let _nozRot = 0, _h2Rot = 0;
  function updateFlex() {
    if (_lastNoz.distanceToSquared(nozzle.position) < 1e-10 && _nozRot === nozzle.rotation.z) return;
    _lastNoz.copy(nozzle.position); _nozRot = nozzle.rotation.z;
    _a.set(X.cock, cockY + 0.022, 0); _b.set(0, NOZ_LEN, 0); nozzle.updateMatrixWorld(); nozzle.localToWorld(_b);
    flexB.update(_a, _b, _nozRot ? 0.01 : 0.045, 0.03);
  }
  const _lastH2 = new T.Vector3(9, 9, 9);
  function updateFlexH() {
    if (_lastH2.distanceToSquared(h2Noz.position) < 1e-10 && _h2Rot === h2Noz.rotation.z) return;
    _lastH2.copy(h2Noz.position); _h2Rot = h2Noz.rotation.z;
    _a.set(X.h2, YB + 0.135, ZB); _b.set(0, H2_LEN, 0); h2Noz.updateMatrixWorld(); h2Noz.localToWorld(_b);
    flexH.update(_a, _b, _h2Rot ? 0.006 : 0.03, 0.02);
  }

  /* ============================== 效果：粒子、气泡、气流、火焰 ============================== */
  const smoke = new CL.fx.Particles({ max: 1500, style: 'soft' }); scene.add(smoke.points);
  const bub = new CL.fx.Particles({ max: 500, style: 'bubble', renderOrder: 505 }); scene.add(bub.points);
  const mkFlow = (tube_, count, speed, color) => {
    const c = tube_.userData.curve;
    const f = new CL.fx.Flow({ sample: (t, out) => c.getPointAt(t, out), length: c.getLength(), count, speed, color });
    scene.add(f.points); return f;
  };
  const F = {
    gen: mkFlow(tubes.gen, 26, 0.24), w12: mkFlow(tubes.w12, 18, 0.24), w2s: mkFlow(tubes.w2s, 10, 0.24), sA: mkFlow(tubes.sA, 14, 0.24),
    tailF: mkFlow(tailFunnel, 44, 0.5), tailT: mkFlow(tailTube, 44, 0.5), tailA: mkFlow(tailAir, 44, 0.5),
  };
  const flowB = new CL.fx.Flow({ sample: (t, out) => flexB.mesh.userData.curve.getPointAt(t, out), length: 0.4, count: 26, speed: 0.32 });
  scene.add(flowB.points);
  const flowH = new CL.fx.Flow({ sample: (t, out) => flexH.mesh.userData.curve.getPointAt(t, out), length: 0.3, count: 16, speed: 0.3, color: 0xdfeaff });
  scene.add(flowH.points);
  // 倒吸：沿尾气导管反向流动的液柱
  const tailCurve = tailTube.userData.curve;
  const flowSuck = new CL.fx.Flow({ sample: (t, out) => tailCurve.getPointAt(1 - t, out), length: tailCurve.getLength(), count: 60, speed: 0.5, color: 0xcfe6f5, size: 0.0085 });
  scene.add(flowSuck.points);

  const beFlask = new CL.fx.BubbleEmitter(bub, { origin: V(X.gen, flaskY + 0.006, 0), rise: 0.03, rate: 0, spread: 0.012, size: 0.004 });
  const beW1 = new CL.fx.BubbleEmitter(bub, { origin: V(X.w1 - 0.008, LIFT + 0.014, 0), rise: W1.liq.level - 0.014, rate: 0 });
  const beW2 = new CL.fx.BubbleEmitter(bub, { origin: V(X.w2 - 0.008, LIFT + 0.014, 0), rise: W2.liq.level - 0.014, rate: 0 });
  const beTail = new CL.fx.BubbleEmitter(bub, { origin: V(X.tail, LIFT + naoh.level - 0.004, 0), rise: 0.004, rate: 0, spread: 0.034, size: 0.004 });

  const flNa = new CL.fx.Flame({ type: 'sodium', height: 0.034, radius: 0.009, lightPower: 0.09 });
  const flCu = new CL.fx.Flame({ type: 'copper', height: 0.026, radius: 0.007, lightPower: 0.07 });
  const flFe = new CL.fx.Flame({ type: 'iron', height: 0.028, radius: 0.007, lightPower: 0.07 });
  const flH2a = new CL.fx.Flame({ type: 'hydrogen', height: 0.04, radius: 0.006, lightPower: 0.05 });
  const flH2b = new CL.fx.Flame({ type: 'pale', height: 0.048, radius: 0.009, lightPower: 0.08 });
  const metalFlames = [flNa, flCu, flFe, flH2a, flH2b];
  for (const f of metalFlames) { f.setPower(0); scene.add(f.group); }
  flH2a.group.rotation.z = Math.PI; flH2b.group.rotation.z = Math.PI;

  // 持续发射器（烟、雾、尘）
  const emitters = [];
  const emit = (kind, p, dur, rate) => emitters.push({ kind, p, until: stage.time + dur, rate, acc: 0 });
  const SMOKE = {
    white: { color: 0xffffff, color1: 0xf2f4f6, alpha: 0.55, alpha1: 0, size: 0.012, size1: 0.032, life: 2.8, vy: 0.022, turb: 0.03, grav: -0.004 },
    brownY: { color: 0x9a6a22, color1: 0x7a5218, alpha: 0.6, alpha1: 0, size: 0.012, size1: 0.03, life: 3.0, vy: 0.02, turb: 0.03, grav: -0.003 },
    brown: { color: 0x6e3d1c, color1: 0x55301a, alpha: 0.62, alpha1: 0, size: 0.012, size1: 0.03, life: 3.0, vy: 0.02, turb: 0.03, grav: -0.003 },
    fog: { color: 0xf4f8ff, color1: 0xffffff, alpha: 0.26, alpha1: 0, size: 0.016, size1: 0.042, life: 3.4, vy: 0.012, turb: 0.03, grav: 0 },
    leak: { color: CL2, color1: 0x9fb832, alpha: 0.34, alpha1: 0, size: 0.016, size1: 0.06, life: 3.2, vy: 0.045, turb: 0.05, grav: 0, free: true },
    dust: { color: 0x1b1a19, color1: 0x2a2826, alpha: 0.9, alpha1: 0.3, size: 0.005, size1: 0.004, life: 0.7, vy: -0.05, turb: 0.02, grav: -0.4, free: true },
  };
  function spawnSmoke(e) {
    const k = SMOKE[e.kind], p = e.p;
    const x = p ? p.x : e.x, y = p ? p.y + 0.02 + Math.random() * 0.02 : e.y, z = p ? p.z : e.z;
    const sp = p ? 0.012 : 0.01;
    smoke.spawn({
      pos: [x + (Math.random() - 0.5) * sp, y, z + (Math.random() - 0.5) * sp],
      vel: [(Math.random() - 0.5) * 0.014, k.vy * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 0.014],
      life: k.life * (0.8 + Math.random() * 0.4), size: k.size, size1: k.size1, color: k.color, color1: k.color1,
      alpha: k.alpha, alpha1: k.alpha1, turb: k.turb, gravity: k.grav, fadeIn: 0.25,
      bound: p && !k.free ? { cx: p.x, cz: p.z, r: (yy) => p.b.radiusAt(yy - p.y), y0: p.y + 0.004, y1: p.top - 0.012 } : null,
    });
  }

  /* ============================== 仿真状态 ============================== */
  const DEF = { cHCl: 12, mMnO2: 3.0, vHCl: 30, drip: 6, heat: 0.8, cock: 'closed', absorb: 'funnel', cNaOH: 2 };
  const S = {
    p: Object.assign({}, DEF), step: -1,
    nMn0: 0, nMn: 0, nHCl: 0, xi: 0, nCl2: 0, vAdded: 0, rate: 0, prevRate: 0,
    reacting: false, heatOn: false, dripOn: false, ended: '',
    fill: 0, excessRate: 0, nNaOH0: 0, nNaOH: 0, leak: false, sucked: false, suck: 0, seal: false,
    propFill: null, simT: 0, chartT: 0, dropAcc: 0, leakAcc: 0, closedGas: 0, pressure: 0, pressWarned: false,
  };
  const VDEAD = 120;                                // 烧瓶 + 两个洗气瓶的死体积（mL）
  const VCOL = col.maxVolume * 1e6 * 0.96;          // 集气瓶容积（mL）
  const PMAX = 0.012;                               // 活塞关闭时，装置内积累 0.012 mol（约 290 mL）气体后反应被完全抑制

  function simulate(dt) {
    const P = S.p;
    S.simT += dt;
    if (S.dripOn && S.reacting && S.vAdded < P.vHCl) S.vAdded = Math.min(P.vHCl, S.vAdded + (P.drip / 60) * dt);
    let r = 0;
    if (S.reacting) {
      S.nHCl = (P.cHCl * S.vAdded) / 1000;
      const avail = S.nHCl - 4 * S.xi;
      if (P.cHCl >= 6 && S.nMn > 1e-6 && avail > 1e-7) {
        const Tk = 293 + 90 * P.heat;
        r = 4.3e-3 * Math.pow(S.nMn, 0.67) * Math.pow(P.cHCl / 12, 4) * Math.exp(-7217 * (1 / Tk - 1 / 365));
        r = Math.min(r, avail * 20);
        // 活塞关闭时气体排不出去：装置内压强升高，反应被抑制
        if (P.cock === 'closed') r *= Math.max(0, 1 - S.closedGas / PMAX);
        const d = Math.min(r * dt, S.nMn, avail / 4);
        S.xi += d; S.nMn -= d; S.nCl2 += d;
        if (P.cock === 'closed') S.closedGas += d;
      }
      if (S.nMn <= 1e-6) { S.nMn = 0; S.reacting = false; S.ended = '反应结束：MnO₂ 已完全消耗'; }
      else if (S.vAdded >= P.vHCl - 1e-6 && S.nHCl - 4 * S.xi <= 1e-7) { S.reacting = false; S.ended = '反应结束：浓盐酸已滴完'; }
    }
    S.rate = r;
    const V = S.nCl2 * VMOL;
    if (P.cock === 'collect') {
      S.fill = clamp((V - VDEAD) / VCOL);
      S.excessRate = S.fill >= 1 ? r * VMOL : 0;
    } else S.excessRate = 0;
    if (P.cock !== 'closed') S.closedGas = Math.max(0, S.closedGas - 0.006 * dt);
    S.pressure = clamp(S.closedGas / PMAX);
    if (S.excessRate > 0) {
      if (P.absorb === 'none') S.leak = true;
      else {
        S.nNaOH -= (2 * S.excessRate * dt) / VMOL;
        if (S.nNaOH <= 0) { S.nNaOH = 0; S.leak = true; }
      }
    } else S.leak = false;
    // 倒吸：导管直接插入液面下，且产气量骤降（停止加热或反应结束）
    if (P.cock === 'collect' && S.fill >= 1 && P.absorb === 'tube' && !S.sucked && S.prevRate > 2e-5 && r < S.prevRate * 0.15) suckBack();
    S.prevRate = r;
    if (S.reacting && (r > 0 || S.chartT > 0)) {
      S.chartT += dt;
      if (S.chartT > 0.3) { S.chartT = 0; ui.pushChart(S.simT, [V], true); }
    }
  }

  function suckBack() {
    S.sucked = true;
    ui.toast('发生倒吸！NaOH 溶液沿导管被吸回集气瓶。', 'warn', 3400);
    stage.simRun().go(async (run) => {
      await run.tween(2.2, (k) => { S.suck = k; }, CL.ease.inOut);
      colLiq.setVolume(9 * ML); naoh.setFraction(0.44);
      S.suck = 0;
    });
  }

  /* ============================== 每帧同步画面 ============================== */
  const _c0 = new T.Color(), _c1 = new T.Color();
  const _status = {};
  const setStatus = (id, text, kind) => { if (_status[id] !== text + '|' + kind) { _status[id] = text + '|' + kind; ui.status(id, text, kind); } };
  const gasList = [fg, W1.gas, W2.gas, colGas];
  for (const id in PB) gasList.push(PB[id].gas);

  function sync(dt, realDt, time) {
    const P = S.p, V = S.nCl2 * VMOL;
    // 液体与粉末
    if (S.step !== 1) { fl.setVolume((0.5 + S.vAdded) * ML); sepLiq.setVolume(Math.max(0, P.vHCl - S.vAdded) * 0.62 * ML); setPowder(S.nMn0 > 0 ? powderH() * Math.sqrt(S.nMn / S.nMn0) : 0); }
    if (Math.abs(fl.level - gasY) > 0.001) { gasY = fl.level; fg.setBounds(fl.level, flask.yMax - 0.03); }
    // 气体充盈（自下而上）
    fg.setFill(clamp(V / 60)); W1.gas.setFill(clamp((V - 60) / 30)); W2.gas.setFill(clamp((V - 90) / 30));
    colGas.setFill(S.fill);
    for (const g of gasList) g.update(time);
    // 气流与气泡
    const flow = clamp((S.rate * VMOL) / 9);
    F.gen.setRate(flow); F.w12.setRate(flow); F.w2s.setRate(flow);
    F.sA.setRate(P.cock === 'collect' ? flow : 0);
    flowB.setRate(P.cock === 'prop' && S.propFill ? 1 : 0);
    const ex = clamp(S.excessRate / 9);
    F.tailF.setRate(P.absorb === 'funnel' ? ex : 0); F.tailT.setRate(P.absorb === 'tube' ? ex : 0); F.tailA.setRate(P.absorb === 'none' ? ex : 0);
    beFlask.rate = S.reacting ? flow * 70 : 0; beFlask.o.rise = Math.max(0.004, fl.level - 0.006);
    beW1.rate = S.seal ? 34 : flow * 26; beW2.rate = flow * 26;
    beTail.rate = S.excessRate > 0 && P.absorb !== 'none' ? ex * 30 : 0;
    // 滴加
    if (S.dripOn && S.reacting && P.drip > 0 && S.vAdded < P.vHCl) {
      S.dropAcc += P.drip * 9 * dt;
      while (S.dropAcc >= 1) {
        S.dropAcc -= 1;
        smoke.spawn({ pos: [sepX, sepY - 0.056, 0], vel: [0, -0.02, 0], life: 0.5, size: 0.0042, color: 0xffffff, alpha: 0.95, alpha1: 0.95, gravity: -9.8, killY: flaskY + fl.level, fadeIn: 0.01 });
      }
    }
    // 泄漏
    if (S.leak) { S.leakAcc += 14 * dt; while (S.leakAcc >= 1) { S.leakAcc -= 1; spawnSmoke({ kind: 'leak', x: X.tail, y: 0.15, z: 0 }); } }
    for (let i = emitters.length - 1; i >= 0; i--) {
      const e = emitters[i];
      if (time > e.until) { emitters.splice(i, 1); continue; }
      e.acc += e.rate * dt;
      while (e.acc >= 1) { e.acc -= 1; spawnSmoke(e); }
    }
    // 倒吸液柱
    const sucking = S.suck > 0 && P.absorb === 'tube';
    suckCol.visible = sucking; flowSuck.setRate(sucking ? 1 : 0);
    if (sucking) suckCol.scale.y = S.suck * (tailTop - LIFT - 0.012);
    // 火焰、粒子、气流
    flame1.update(time); flame2.update(time);
    for (const f of metalFlames) f.update(time);
    updateFlex(); updateFlexH();
    smoke.update(dt); bub.update(dt);
    for (const k in F) F[k].update(dt);
    flowB.update(dt); flowH.update(dt); flowSuck.update(dt);
    // 远景（全景）时隐藏性质验证区的小标签，避免互相遮挡
    const smOn = stage.camera.position.distanceTo(stage.controls.target) < 1.3;
    if (smOn !== _smOn) { _smOn = smOn; for (const L of smallLabels) L.setVisible(smOn); }
    // 状态与读数
    setStatus('hood', '通风橱运行中', 'ok');
    const rate = S.rate * VMOL;
    const st = !S.reacting ? (S.ended || (S.step < 2 ? '尚未开始反应' : '反应已停止')) : P.cHCl < 6 ? '稀盐酸与 MnO₂ 不反应' : rate < 0.05 ? '反应很慢（加热不足或缺少反应物）' : '反应进行中 · ' + fmt(rate, 1) + ' mL/s';
    setStatus('react', st, !S.reacting ? (S.ended ? 'ok' : '') : P.cHCl < 6 || rate < 0.05 ? 'warn' : 'ok');
    if (S.leak) setStatus('leak', '氯气泄漏！', 'bad'); else if (_status.leak) { delete _status.leak; ui.clearStatus('leak'); }
    if (S.pressure > 0.2) {
      setStatus('press', '活塞已关闭 · 装置内压强升高', 'warn');
      if (!S.pressWarned && S.pressure > 0.5) { S.pressWarned = true; ui.toast('三通活塞处于“关闭”状态，气体排不出去，装置内压强升高，反应被抑制——请打开活塞或停止加热。', 'warn', 4200); }
    } else if (_status.press) { delete _status.press; ui.clearStatus('press'); }
    const nHClTot = (P.cHCl * P.vHCl) / 1000;
    ui.setReadout('mn', fmt(S.nMn * M_MNO2, 2));
    ui.setReadout('hcl', fmt(S.vAdded, 1));
    ui.setReadout('vcl', fmt(V, 0));
    ui.setReadout('rate', fmt(rate, 1));
    ui.setReadout('temp', fmt(20 + 90 * P.heat, 0));
    ui.setReadout('theo', fmt(Math.min(S.nMn0, nHClTot / 4) * VMOL, 0));
    ui.setReadout('fill', fmt(S.fill * 100, 0));
    ui.setReadout('naoh', fmt((S.nNaOH / 2) * VMOL, 0));
    ui.setReadout('state', S.leak ? '氯气泄漏' : P.absorb === 'tube' && S.sucked ? '已发生倒吸' : S.sucked ? '正常' : S.fill >= 1 ? '已集满，尾气吸收中' : S.reacting ? '制气中' : S.ended ? '反应结束' : '待开始', S.leak || (P.absorb === 'tube' && S.sucked) ? 'bad' : '');
    micro.update(realDt);
  }

  /* ============================== 相机、标签、拾取 ============================== */
  const CAMS = {
    all: { box: [[-0.7, 0, -0.3], [0.94, 0.5, 0.3]], dir: [0.1, 0.34, 1], margin: 1.0 },
    gen: { box: [[-0.66, 0, -0.14], [-0.34, 0.5, 0.1]], dir: [0.22, 0.2, 1] },
    wash: { box: [[-0.4, 0, -0.1], [-0.08, 0.27, 0.1]], dir: [0.1, 0.26, 1] },
    dry: { box: [[-0.27, 0, -0.1], [-0.06, 0.25, 0.1]], dir: [0.1, 0.26, 1] },
    collect: { box: [[-0.13, 0, -0.12], [0.23, 0.3, 0.14]], dir: [0.1, 0.26, 1] },
    prop: { box: [[0.18, 0, -0.2], [0.76, 0.42, 0.22]], dir: [0.06, 0.36, 1] },
    propFront: { box: [[0.19, 0, 0], [0.64, 0.2, 0.22]], dir: [0.06, 0.42, 1] },
    propBack: { box: [[0.2, 0.1, -0.18], [0.74, 0.37, -0.03]], dir: [0.06, 0.34, 1] },
    na: { box: [[0.19, 0.1, -0.17], [0.42, 0.36, -0.04]], dir: [0.06, 0.34, 1] },
    cu: { box: [[0.3, 0.1, -0.17], [0.53, 0.36, -0.04]], dir: [0.06, 0.34, 1] },
    fe: { box: [[0.4, 0.1, -0.17], [0.63, 0.36, -0.04]], dir: [0.06, 0.34, 1] },
    h2: { box: [[0.5, 0.1, -0.17], [0.75, 0.38, -0.04]], dir: [0.06, 0.34, 1] },
    h2wide: { box: [[0.08, 0.02, -0.18], [0.75, 0.38, -0.02]], dir: [0.06, 0.34, 1] },
    rack: { box: [[0.5, 0, 0.03], [0.66, 0.26, 0.19]], dir: [0.2, 0.3, 1] },
    tail: { box: [[0.68, 0, -0.14], [0.95, 0.28, 0.14]], dir: [-0.1, 0.3, 1] },
  };
  function goCam(id, dur = 1.0) {
    const c = CAMS[id] || CAMS.all;
    stage.viewBox(new T.Box3(V(...c.box[0]), V(...c.box[1])), { dir: V(...c.dir), margin: c.margin ?? 1.1, dur });
    ui.setCam(id);
  }

  const labels = {}, smallLabels = [];
  let _smOn = true;
  const lab = (key, text, x, y, z, dy = -14, cls = '') => { const L = stage.addLabel({ text, pos: V(x, y, z), dy, cls }); labels[key] = L; if (cls.indexOf('cl-label-sm') >= 0) smallLabels.push(L); return L; };
  lab('flask', '圆底烧瓶', X.gen - 0.05, 0.2, 0, 0); lab('sep', '分液漏斗', sepX - 0.03, sepY + 0.07, 0, 4); lab('lamp', '酒精灯', X.gen, 0, 0.06, -30);
  lab('w1', '① 饱和食盐水（除 HCl）', X.w1, 0, 0.045); lab('w2', '② 浓硫酸（干燥）', X.w2, 0, 0.045);
  lab('cock', '三通活塞', X.cock, cockY + 0.03, 0, 4); lab('col', '集气瓶', X.col, 0, 0.04, -30);
  lab('tail', 'NaOH 尾气吸收', X.tail, 0, 0.05, -30);
  const PROP_LABEL = { dry: '干燥布条', wet: '湿润布条', ki: '淀粉-KI 试纸', na: 'Na', cu: 'Cu', fe: 'Fe', h2: 'H₂' };
  for (const id in PB) { const p = PB[id]; lab('p_' + id, PROP_LABEL[id], p.x, p.y - (p.y > 0.05 ? 0 : 0), p.z + 0.034, -12, 'cl-label-sm'); }
  lab('h2src', 'H₂（已收集）', X.h2, YB, ZB + 0.034, -12, 'cl-label-sm'); lab('rack', 'AgNO₃ 检验', rackX, 0, ZF + 0.035, -12, 'cl-label-sm');

  const pick = (obj, name, desc, cam) => stage.makePickable(obj, { name, desc, cam });
  pick(flask.group, '圆底烧瓶', '盛放 MnO₂ 与浓盐酸，酒精灯加热时发生反应产生氯气。', 'gen');
  pick(sep.group, '分液漏斗', '盛放浓盐酸；通过活塞控制滴加速率，从而控制产气速率。', 'gen');
  pick(lamp.group, '酒精灯', '外焰温度最高，用外焰加热石棉网。', 'gen');
  pick(W1.b.group, '洗气瓶①：饱和食盐水', '除去氯气中混有的 HCl；Cl₂ 在饱和食盐水中的溶解度很小，可减少损失。', 'wash');
  pick(W2.b.group, '洗气瓶②：浓硫酸', '吸收水蒸气，得到干燥的氯气。', 'dry');
  pick(cock, '三通活塞', '控制气流方向：通向集气瓶（收集）或通向性质验证瓶。', 'collect');
  pick(col.group, '集气瓶', '用向上排空气法收集氯气：氯气密度比空气大，从瓶底向上充满。', 'collect');
  pick(beaker.group, '尾气吸收装置', 'NaOH 溶液吸收多余的氯气；倒置漏斗可防止倒吸。', 'tail');
  const PROP_DESC = {
    dry: '干燥的有色布条：不褪色（干燥氯气无漂白性）。', wet: '湿润的有色布条：褪色（Cl₂ + H₂O ⇌ HCl + HClO，HClO 有漂白性）。',
    ki: '湿润的淀粉-KI 试纸：变蓝（Cl₂ + 2KI = 2KCl + I₂，I₂ 遇淀粉变蓝）。', na: '钠在氯气中燃烧：黄色火焰、白烟（NaCl）。',
    cu: '铜丝在氯气中燃烧：棕黄色的烟（CuCl₂），加水后溶液呈蓝绿色。', fe: '铁丝在氯气中燃烧：棕褐色的烟（FeCl₃），加水后溶液呈棕黄色。',
    h2: '氢气在氯气中燃烧：苍白色火焰、白雾（HCl）。',
  };
  for (const id in PB) pick(PB[id].b.group, '性质验证：' + PROP_LABEL[id], PROP_DESC[id], id === 'dry' || id === 'wet' || id === 'ki' ? 'propFront' : 'propBack');
  pick(tube.group, '试管', '取少量反应后的溶液，滴加 AgNO₃ 溶液检验 Cl⁻。', 'rack');
  stage.onPick = (info, hit, hover) => {
    if (!info) { ui.tip(TIP); return; }
    if (hover) { ui.tip(info.name + ' · 点击查看'); return; }
    ui.toast('<b>' + info.name + '</b><br>' + info.desc, 'info', 3800);
    if (info.cam) goCam(info.cam);
  };

  /* ============================== 微观视窗 ============================== */
  const micro = new CL.Micro(); micro.setLabelLayer(ui.el.microLabels);
  stage.setInset(ui.el.microView, micro.scene, micro.camera);
  stage.inset.visible = false;
  ui.on('micro-toggle', (on) => { stage.inset.visible = on; });
  const MICRO = {
    gen: ['MnO₂ + 4HCl(浓) → MnCl₂ + Cl₂↑ + 2H₂O', 'MnO₂ 中的 Mn(+4) 得电子变为 Mn²⁺；4 个 HCl 中有 2 个 Cl⁻ 失电子生成 Cl₂，另外 2 个 Cl⁻ 与 Mn²⁺ 结合成 MnCl₂。'],
    water: ['Cl₂ + H₂O ⇌ HCl + HClO', 'Cl–Cl 键断裂：一个 Cl 与 H 结合成 HCl，另一个 Cl 与 OH 结合成 HClO（次氯酸，具有漂白性）。'],
    naoh: ['Cl₂ + 2NaOH → NaCl + NaClO + H₂O', 'Cl₂ 发生歧化反应：生成物中 Cl 分别为 −1 价和 +1 价。'],
    na: ['2Na + Cl₂ → 2NaCl', 'Na 原子失去电子变成 Na⁺，Cl 原子得到电子变成 Cl⁻，形成离子键。'],
    cu: ['Cu + Cl₂ → CuCl₂', 'Cu 失去 2 个电子变成 Cu²⁺，与 2 个 Cl⁻ 结合成 CuCl₂。'],
    fe: ['2Fe + 3Cl₂ → 2FeCl₃', 'Fe 失去 3 个电子变成 Fe³⁺——氯气氧化性强，把变价金属氧化到高价态。'],
    h2: ['H₂ + Cl₂ → 2HCl', 'H–H 键和 Cl–Cl 键断裂，形成 H–Cl 共价键，反应放热。'],
    ki: ['Cl₂ + 2KI → 2KCl + I₂', 'Cl₂ 的氧化性强于 I₂，把 I⁻ 置换成 I₂；I₂ 遇淀粉变蓝。'],
    agcl: ['Ag⁺ + Cl⁻ → AgCl↓', 'Ag⁺ 与 Cl⁻ 结合生成难溶于水、也不溶于稀硝酸的白色 AgCl 沉淀。'],
    hcld: ['2HClO → 2HCl + O₂↑', '次氯酸见光分解；氯水要避光保存在棕色瓶中。'],
  };
  function showMicro(id, title) { const m = MICRO[id]; if (!m) return; ui.microShow(title || m[0], m[1]); micro.play(id); }

  /* ============================== 方程式与思考题 ============================== */
  const FORMULAS = [
    { id: 'gen', cat: '制备', eq: 'MnO_2 + 4HCl{(浓)} ->[△] MnCl_2 + Cl_2↑ + 2H_2O', note: '实验室制法：MnO₂ 为黑色粉末，MnCl₂ 溶液呈极淡的粉色。', micro: 'gen', cam: 'gen' },
    { id: 'gen2', cat: '制备', eq: '2KMnO_4 + 16HCl{(浓)} = 2KCl + 2MnCl_2 + 5Cl_2↑ + 8H_2O', note: '拓展：不需加热，反应更剧烈。', micro: false, cam: 'gen' },
    { id: 'gen3', cat: '制备', eq: 'KClO_3 + 6HCl{(浓)} = KCl + 3Cl_2↑ + 3H_2O', note: '拓展：不需加热。', micro: false, cam: 'gen' },
    { id: 'gen4', cat: '制备', eq: '2NaCl + 2H_2O ->[通电] 2NaOH + H_2↑ + Cl_2↑', note: '工业制法（氯碱工业）：电解饱和食盐水。', micro: false, cam: 'tail' },
    { id: 'water', cat: '与水反应', eq: 'Cl_2 + H_2O <=> HCl + HClO', note: '氯气溶于水生成盐酸和次氯酸；HClO 具有强氧化性（漂白、杀菌）。', micro: 'water', cam: 'propFront' },
    { id: 'hcld', cat: '与水反应', eq: '2HClO ->[光照] 2HCl + O_2↑', note: '次氯酸见光分解；氯水需避光保存。', micro: 'hcld', cam: 'propFront' },
    { id: 'naoh', cat: '与碱反应', eq: 'Cl_2 + 2NaOH = NaCl + NaClO + H_2O', note: '尾气吸收；NaClO 是漂白液的有效成分。', micro: 'naoh', cam: 'tail' },
    { id: 'caoh', cat: '与碱反应', eq: '2Cl_2 + 2Ca(OH)_2 = CaCl_2 + Ca(ClO)_2 + 2H_2O', note: '工业制漂白粉（有效成分 Ca(ClO)₂）。', micro: false, cam: 'tail' },
    { id: 'naoh_ion', cat: '与碱反应', eq: 'Cl_2 + 2OH^- = Cl^- + ClO^- + H_2O', note: '离子方程式。', micro: false, cam: 'tail' },
    { id: 'na', cat: '与金属反应', eq: '2Na + Cl_2 ->[点燃] 2NaCl', note: '黄色火焰，产生大量白烟。', micro: 'na', cam: 'na' },
    { id: 'cu', cat: '与金属反应', eq: 'Cu + Cl_2 ->[点燃] CuCl_2', note: '棕黄色的烟；CuCl₂ 溶液呈蓝绿色。', micro: 'cu', cam: 'cu' },
    { id: 'fe', cat: '与金属反应', eq: '2Fe + 3Cl_2 ->[点燃] 2FeCl_3', note: '棕褐色的烟；FeCl₃ 溶液呈棕黄色。', micro: 'fe', cam: 'fe' },
    { id: 'h2', cat: '与非金属反应', eq: 'H_2 + Cl_2 ->[点燃] 2HCl', note: '苍白色火焰、白雾；光照也会剧烈反应。', micro: 'h2', cam: 'h2' },
    { id: 'ki', cat: '置换反应', eq: 'Cl_2 + 2KI = 2KCl + I_2', note: '湿润的淀粉-KI 试纸变蓝，可用于检验氯气。', micro: 'ki', cam: 'propFront' },
    { id: 'ki_ion', cat: '置换反应', eq: 'Cl_2 + 2I^- = 2Cl^- + I_2', note: '离子方程式：Cl₂ 的氧化性强于 I₂。', micro: false, cam: 'propFront' },
    { id: 'agcl', cat: '氯离子检验', eq: 'AgNO_3 + NaCl = AgCl↓ + NaNO_3', note: '白色沉淀，不溶于稀硝酸。', micro: 'agcl', cam: 'rack' },
    { id: 'agcl_ion', cat: '氯离子检验', eq: 'Ag^+ + Cl^- = AgCl↓', note: '离子方程式：检验 Cl⁻ 的特征反应。', micro: false, cam: 'rack' },
  ];
  const QA = [
    { q: '为什么用饱和食盐水除去 HCl，而不用清水？', a: 'HCl 极易溶于水，用水即可除去；但 Cl₂ 也能溶于水（1 体积水约溶解 2 体积 Cl₂）。饱和食盐水中 Cl⁻ 浓度很大，可抑制 Cl₂ 的溶解，减少氯气损失。' },
    { q: '为什么用浓硫酸干燥氯气？', a: '浓硫酸具有强吸水性，能除去水蒸气，且不与氯气反应。' },
    { q: '为什么用向上排空气法收集氯气？', a: '氯气的密度比空气大（M = 71 > 29），且氯气能溶于水并与水反应，所以不用排水法。' },
    { q: '干燥的氯气能使有色布条褪色吗？', a: '不能。干燥的氯气没有漂白性；氯气与水反应生成的 HClO 才具有漂白性：Cl₂ + H₂O ⇌ HCl + HClO。' },
    { q: '尾气为什么用 NaOH 溶液吸收，而不用澄清石灰水？', a: 'Ca(OH)₂ 的溶解度很小，吸收能力有限；NaOH 溶解度大，可充分吸收氯气：Cl₂ + 2NaOH = NaCl + NaClO + H₂O。' },
    { q: '倒置漏斗有什么作用？', a: '防止倒吸。漏斗口大，当装置内压强减小时，液体只被吸入漏斗而不会沿导管进入集气瓶。' },
    { q: '怎样判断集气瓶中的氯气已经收集满？', a: '将湿润的淀粉-KI 试纸放在瓶口（尾气导管口），试纸变蓝说明已满：Cl₂ + 2KI = 2KCl + I₂。' },
    { q: '铜丝、铁丝在氯气中燃烧后加水，溶液各是什么颜色？', a: 'CuCl₂ 溶液呈蓝绿色；FeCl₃ 溶液呈棕黄色。' },
    { q: '氯水中含有哪些微粒？', a: '“三分子四离子”：Cl₂、HClO、H₂O；H⁺、Cl⁻、ClO⁻、OH⁻。' },
    { q: '多余的氯气为什么不能直接排入空气？', a: '氯气有毒，会刺激呼吸道和黏膜；尾气必须用 NaOH 溶液吸收后再排放。' },
  ];

  /* ============================== 参数面板 ============================== */
  ui.params([
    { title: '反应物', items: [
      { id: 'cHCl', type: 'slider', label: '盐酸浓度', min: 2, max: 12, step: 0.5, value: 12, unit: 'mol/L', digits: 1, hint: '浓盐酸（≥ 6 mol/L）可与 MnO₂ 在加热条件下反应。' },
      { id: 'mMnO2', type: 'slider', label: 'MnO₂ 质量', min: 0.5, max: 8, step: 0.1, value: 3.0, unit: 'g', digits: 1 },
      { id: 'vHCl', type: 'slider', label: '浓盐酸体积', min: 10, max: 60, step: 1, value: 30, unit: 'mL', digits: 0 },
      { id: 'drip', type: 'slider', label: '滴加速率', min: 0, max: 6, step: 0.5, value: 6, unit: 'mL/min', digits: 1 },
    ] },
    { title: '加热', items: [{ id: 'heat', type: 'slider', label: '酒精灯火力', min: 0, max: 100, step: 5, value: 80, unit: '%', digits: 0 }] },
    { title: '气路', items: [
      { id: 'cock', type: 'select', label: '三通活塞', value: 'closed', options: [{ value: 'collect', label: '收集' }, { value: 'prop', label: '性质验证' }, { value: 'closed', label: '关闭' }] },
      { id: 'absorb', type: 'select', label: '尾气吸收', value: 'funnel', options: [{ value: 'funnel', label: '漏斗+NaOH' }, { value: 'tube', label: '插管+NaOH' }, { value: 'none', label: '不吸收' }], hint: '倒置漏斗口大，压强减小时液体只进入漏斗，可防止倒吸。' },
      { id: 'cNaOH', type: 'slider', label: 'NaOH 浓度', min: 1, max: 6, step: 0.5, value: 2, unit: 'mol/L', digits: 1 },
    ] },
  ]);
  ui.readouts([
    { title: '反应', items: [{ id: 'mn', label: 'MnO₂ 剩余', unit: 'g' }, { id: 'hcl', label: '已滴加盐酸', unit: 'mL' }, { id: 'vcl', label: '累计生成 Cl₂', unit: 'mL' }, { id: 'rate', label: '生成速率', unit: 'mL/s' }, { id: 'temp', label: '反应温度', unit: '℃' }, { id: 'theo', label: '理论产量', unit: 'mL' }] },
    { title: '收集与尾气', items: [{ id: 'fill', label: '集气瓶充满度', unit: '%' }, { id: 'naoh', label: '吸收液还可吸收', unit: 'mL Cl₂' }, { id: 'state', label: '状态', wide: true }] },
  ]);
  ui.chart({ title: 'V(Cl₂) – t 曲线', xLabel: 's', yLabel: 'mL', series: [{ name: '累计 Cl₂', color: '#7aa21c' }] });
  ui.formulas(FORMULAS);
  ui.qa(QA);
  ui.cameras([{ id: 'all', label: '全景' }, { id: 'gen', label: '发生' }, { id: 'wash', label: '除杂干燥' }, { id: 'collect', label: '收集' }, { id: 'prop', label: '性质验证' }, { id: 'tail', label: '尾气' }]);
  ui.on('camera', (id) => goCam(id));
  ui.on('formula', (f) => { ui.highlightFormula(f.id); if (f.cam) goCam(f.cam); });
  ui.on('micro', (f) => { if (f.micro) showMicro(f.micro, CL.formula(f.eq)); });

  function setCock(mode, instant) {
    S.p.cock = mode; ui.setParam('cock', mode);
    const ang = COCK_ANGLE[mode];
    if (instant) cockLever.rotation.z = ang;
    else { const r0 = cockLever.rotation.z; stage.uiRun().tween(0.35, (k) => { cockLever.rotation.z = lerp(r0, ang, k); }); }
  }
  function applyAbsorb() {
    const m = S.p.absorb;
    funnel.group.visible = m === 'funnel';
    tailFunnel.visible = m === 'funnel'; tailTube.visible = m === 'tube'; tailAir.visible = m === 'none';
    ui.setHint('absorb', m === 'funnel' ? '倒置漏斗口大，压强减小时液体只进入漏斗，可防止倒吸。' : m === 'tube' ? '导管直接插入液面下：停止加热或反应结束时，装置内压强减小，液体会被倒吸！' : '没有吸收装置：多余的氯气会逸散到空气中（有毒）！', m === 'funnel' ? '' : 'warn');
    beTail.origin.set(X.tail, m === 'tube' ? LIFT + 0.012 : LIFT + naoh.level - 0.004, 0);
    beTail.o.rise = m === 'tube' ? naoh.level - 0.012 : 0.004;
    S.sucked = false; S.suck = 0; suckCol.visible = false; colLiq.setLevel(col.yMin);
  }
  function updateHints() {
    const c = S.p.cHCl;
    ui.setHint('cHCl', c >= 6 ? '浓盐酸（≥ 6 mol/L）可与 MnO₂ 在加热条件下反应。' : '稀盐酸（< 6 mol/L）与 MnO₂ 不反应——请调高浓度。', c >= 6 ? '' : 'warn');
  }
  ui.on('param', (id, v) => {
    const P = S.p;
    if (id === 'cHCl') { P.cHCl = v; updateHints(); }
    else if (id === 'mMnO2') { P.mMnO2 = v; S.nMn0 = v / M_MNO2; if (S.xi > S.nMn0) { S.xi = S.nCl2 = S.nMn0; } S.nMn = Math.max(0, S.nMn0 - S.xi); if (S.nMn > 0 && S.ended.indexOf('MnO₂') > 0) { S.ended = ''; S.reacting = S.heatOn; } }
    else if (id === 'vHCl') { P.vHCl = v; S.vAdded = Math.min(S.vAdded, v); if (S.ended.indexOf('浓盐酸') > 0 && S.vAdded < v) { S.ended = ''; S.reacting = S.heatOn; } }
    else if (id === 'drip') { P.drip = v; sepHandle.rotation.z = lerp(Math.PI / 2, 0, clamp(v / 3)); }
    else if (id === 'heat') { P.heat = v / 100; if (S.heatOn) flame1.setPower(P.heat); }
    else if (id === 'cock') setCock(v);
    else if (id === 'absorb') { P.absorb = v; applyAbsorb(); }
    else if (id === 'cNaOH') { P.cNaOH = v; S.nNaOH0 = S.nNaOH = v * 0.1; }
  });

  /* ============================== 调度与步骤 ============================== */
  let run = null;
  const begin = () => { if (run) run.cancel(); run = stage.simRun(); return run; };
  const tw = (dur, fn, easing) => run.tween(dur, fn, easing);
  const wait = (d) => run.wait(d);
  const mv = (obj, to, dur = 0.8, easing) => { const p0 = obj.position.clone(), p1 = V(to[0], to[1], to[2]); return tw(dur, (k) => obj.position.lerpVectors(p0, p1, k), easing || CL.ease.inOut); };
  async function until(cond, max = 60) { let t = 0; while (!cond() && t < max) { await run.wait(0.1); t += 0.1; } return cond(); }

  const WATER = { clear: { color: 0xdfeaf2, opacity: 0.16 }, cu: { color: 0x1c9c8c, opacity: 0.82 }, fe: { color: 0xa8721c, opacity: 0.82 } };
  function setWater(p, kind, k = 1) {
    if (!kind) { if (p.liq) p.liq.setLevel(p.b.yMin); if (p.solid) p.solid.visible = false; return; }
    const w = WATER[kind];
    if (!p.liq) p.liq = p.b.liquid({ color: w.color, opacity: w.opacity });
    p.liq.setColor(w.color, w.opacity);
    p.liq.setVolume(14 * ML * k);
    if (p.solid) { p.solid.visible = true; p.solid.scale.setScalar(Math.max(0.001, 1 - k)); }
  }
  function resetBottle(p) { p.gas.setFill(0); p.gas.setColor(CL2); p.gas.setDensity(0.55); setWater(p, null); }
  const place = (item, p, yl) => { item.visible = true; item.position.set(p.x, p.y + yl, p.z); };
  async function lower(item, p, yl) { item.visible = true; item.position.set(p.x, p.top + 0.09, p.z); await mv(item, [p.x, p.y + yl, p.z], 0.9, CL.ease.out); }
  async function cover(p) { p.plate.visible = true; p.plate.position.set(p.x + 0.05, p.top + 0.02, p.z); await mv(p.plate, [p.x, p.top + 0.0018, p.z], 0.5); }
  async function uncover(p) { await mv(p.plate, [p.x + 0.07, p.top + 0.035, p.z + 0.05], 0.45); p.plate.visible = false; }
  async function fillProp(id) {
    const b = PB[id];
    b.plate.visible = false;
    setCock('prop');
    await tw(0.4, (k) => { nozzle.rotation.z = lerp(Math.PI / 2, 0, k); });
    await mv(nozzle, [b.x, b.top + 0.06, b.z], 0.8);
    await mv(nozzle, [b.x, b.y + 0.014, b.z], 0.7);
    S.propFill = b;
    await tw(2.6, (k) => b.gas.setFill(k), CL.ease.linear);
    S.propFill = null;
    await mv(nozzle, [b.x, b.top + 0.06, b.z], 0.6);
    await mv(nozzle, NOZ_PARK, 0.8);
    await tw(0.35, (k) => { nozzle.rotation.z = lerp(0, Math.PI / 2, k); });
    setCock('collect');
  }
  async function burn(p, flame, wire, smokeKind, yl, solidK) {
    const park = wire ? wire.g : spoon;
    park.visible = true; park.position.set(X.lamp2, LIFT + lamp2.wickTop + (wire ? 0.04 : 0.05), ZB);
    flame2.setPower(1);
    if (wire) await tw(1.8, (k) => { wire.mat.emissiveIntensity = k * 1.6; });
    else { await wait(1.5); naBall.material.roughness = 0.2; }
    await uncover(p);
    await mv(park, [p.x, p.top + 0.07, p.z], 0.8);
    await mv(park, [p.x, p.y + yl, p.z], 0.7);
    flame.group.position.copy(park.position); flame.group.position.y += wire ? 0.008 : 0.004; flame.setPower(1);
    emit(smokeKind, p, 3.4, 60);
    p.solid.visible = true;
    await tw(3.4, (k) => {
      p.gas.setFill(lerp(1, 0.3, k)); p.gas.setColor(_c0.set(CL2).lerp(_c1.set(SMOKE[solidK].color), k)); p.gas.setDensity(lerp(0.55, solidK === 'white' ? 0.35 : 0.42, k));
      p.solid.scale.setScalar(k);
    }, CL.ease.linear);
    flame.setPower(0);
    if (wire) await tw(0.8, (k) => { wire.mat.emissiveIntensity = 1.6 * (1 - k); });
    await mv(park, [p.x, p.top + 0.08, p.z], 0.6);
    await mv(park, [X.lamp2 + 0.03, 0.32, ZB + 0.07], 0.7);
    park.visible = false; flame2.setPower(0);
  }

  const PROPS = [
    { id: 'dry', micro: null, eq: [], cam: 'propFront',
      init() { dryCloth.visible = false; }, final() { place(dryCloth, PB.dry, 0.086); },
      async run() { goCam('propFront'); await fillProp('dry'); await lower(dryCloth, PB.dry, 0.086); await cover(PB.dry); await wait(2.6); } },
    { id: 'wet', micro: 'water', eq: ['water'], cam: 'propFront',
      init() { wetCloth.visible = false; wetCloth.material.color.set(0x9a2626); }, final() { place(wetCloth, PB.wet, 0.086); wetCloth.material.color.set(0xefe4dc); PB.wet.gas.setFill(0.45); PB.wet.gas.setDensity(0.32); },
      async run() {
        goCam('propFront'); await fillProp('wet'); await lower(wetCloth, PB.wet, 0.086); await cover(PB.wet); await wait(0.6);
        const c0 = new T.Color(0x9a2626), c1 = new T.Color(0xefe4dc);
        await tw(5.5, (k) => { wetCloth.material.color.copy(c0).lerp(c1, k); PB.wet.gas.setFill(lerp(1, 0.45, k)); PB.wet.gas.setDensity(lerp(0.55, 0.32, k)); }, CL.ease.sine); await wait(0.8);
      } },
    { id: 'ki', micro: 'ki', eq: ['ki'], cam: 'propFront',
      init() { kiPaper2.visible = false; kiWet.material.color.set(0xe9eef2); }, final() { place(kiPaper2, PB.ki, 0.088); kiWet.material.color.set(I2BLUE); PB.ki.gas.setFill(0.4); PB.ki.gas.setDensity(0.3); },
      async run() {
        goCam('propFront'); await fillProp('ki'); await lower(kiPaper2, PB.ki, 0.088); await cover(PB.ki); await wait(0.5);
        const c0 = new T.Color(0xe9eef2), c1 = new T.Color(I2BLUE);
        await tw(2.4, (k) => { kiWet.material.color.copy(c0).lerp(c1, k); PB.ki.gas.setFill(lerp(1, 0.4, k)); PB.ki.gas.setDensity(lerp(0.55, 0.3, k)); }); await wait(1.2);
      } },
    { id: 'na', micro: 'na', eq: ['na'], cam: 'na',
      init() { spoon.visible = false; naBall.material.roughness = 0.55; resetBottle(PB.na); },
      final() { spoon.visible = false; resetBottle(PB.na); PB.na.gas.setFill(0.3); PB.na.gas.setColor(0xe9edf0); PB.na.gas.setDensity(0.35); setWater(PB.na, 'clear'); },
      async run() {
        goCam('na'); await fillProp('na');
        await burn(PB.na, flNa, null, 'white', 0.045, 'white');
        ui.toast('向集气瓶中加入少量水，振荡', 'info', 1800);
        await tw(1.4, (k) => setWater(PB.na, 'clear', k)); await cover(PB.na); await wait(1.0);
      } },
    { id: 'cu', micro: 'cu', eq: ['cu'], cam: 'cu',
      init() { cuWire.g.visible = false; cuWire.mat.emissiveIntensity = 0; resetBottle(PB.cu); },
      final() { cuWire.g.visible = false; resetBottle(PB.cu); PB.cu.gas.setFill(0.3); PB.cu.gas.setColor(0x9a6a22); PB.cu.gas.setDensity(0.42); setWater(PB.cu, 'cu'); },
      async run() {
        goCam('cu'); await fillProp('cu');
        await burn(PB.cu, flCu, cuWire, 'brownY', 0.03, 'brownY');
        ui.toast('向集气瓶中加入少量水，振荡', 'info', 1800);
        await tw(1.4, (k) => setWater(PB.cu, 'cu', k)); await cover(PB.cu); await wait(1.0);
      } },
    { id: 'fe', micro: 'fe', eq: ['fe'], cam: 'fe',
      init() { feWire.g.visible = false; feWire.mat.emissiveIntensity = 0; resetBottle(PB.fe); },
      final() { feWire.g.visible = false; resetBottle(PB.fe); PB.fe.gas.setFill(0.3); PB.fe.gas.setColor(0x6e3d1c); PB.fe.gas.setDensity(0.42); setWater(PB.fe, 'fe'); },
      async run() {
        goCam('fe'); await fillProp('fe');
        await burn(PB.fe, flFe, feWire, 'brown', 0.03, 'brown');
        ui.toast('向集气瓶中加入少量水，振荡', 'info', 1800);
        await tw(1.4, (k) => setWater(PB.fe, 'fe', k)); await cover(PB.fe); await wait(1.0);
      } },
    { id: 'h2', micro: 'h2', eq: ['h2'], cam: 'h2',
      init() { h2Noz.position.set(...H2_PARK); h2Noz.rotation.z = Math.PI / 2; resetBottle(PB.h2); },
      final() { h2Noz.position.set(...H2_PARK); h2Noz.rotation.z = Math.PI / 2; resetBottle(PB.h2); PB.h2.gas.setFill(0.35); PB.h2.gas.setColor(0xeef2f6); PB.h2.gas.setDensity(0.4); },
      async run() {
        const p = PB.h2;
        goCam('h2'); await fillProp('h2');
        goCam('h2wide');
        await tw(0.4, (k) => { h2Noz.rotation.z = lerp(Math.PI / 2, 0, k); });
        h2Noz.position.set(X.lamp2 + 0.004, LIFT + lamp2.wickTop + 0.03, ZB + 0.006);
        flame2.setPower(1); flowH.setRate(1);
        await wait(0.6);
        flH2a.group.position.copy(h2Noz.position); flH2a.setPower(1);
        await wait(1.0);
        await uncover(p);
        goCam('h2');
        await mv(h2Noz, [p.x, p.top + 0.06, p.z], 0.9);
        await mv(h2Noz, [p.x, p.top - 0.02, p.z], 0.6);
        flH2a.setPower(0); flH2b.group.position.copy(h2Noz.position); flH2b.setPower(1);
        emit('fog', p, 4.0, 46);
        await tw(4.0, (k) => { p.gas.setFill(lerp(1, 0.35, k)); p.gas.setColor(_c0.set(CL2).lerp(_c1.set(0xeef2f6), k)); p.gas.setDensity(lerp(0.55, 0.4, k)); }, CL.ease.linear);
        flH2b.setPower(0); flowH.setRate(0);
        await mv(h2Noz, [p.x, p.top + 0.06, p.z], 0.6);
        await mv(h2Noz, H2_PARK, 0.8);
        await tw(0.35, (k) => { h2Noz.rotation.z = lerp(0, Math.PI / 2, k); });
        flame2.setPower(0); await cover(p); await wait(1.0);
      } },
  ];
  const PROP_STEP0 = 7;     // 性质验证从第 8 步（序号 7）开始

  const STEPS = [
    { id: 'seal', group: '一、制备', title: '检查气密性',
      op: '关闭分液漏斗活塞；用手捂住圆底烧瓶，观察洗气瓶①中导管口（此处代替水面），稍等片刻后松手。',
      phen: '捂住烧瓶时导管口有气泡冒出；松手后导管内形成一段稳定的水柱，说明装置气密性良好。',
      why: '手温使瓶内气体受热膨胀，压强增大，气体从导管口逸出；松手后气体冷却收缩，压强减小，水被吸入导管形成水柱。',
      eq: [], hold: 2.2,
      async run() {
        goCam('gen'); await wait(0.7);
        hand.visible = true; await mv(hand, HAND_ON, 0.7);
        S.seal = true; await wait(1.7); S.seal = false;
        await mv(hand, HAND_OFF, 0.6); hand.visible = false;
        sealCol.visible = true;
        await tw(1.0, (k) => { sealCol.scale.y = Math.max(0.001, k); });
        await wait(1.1);
        await tw(0.8, (k) => { sealCol.scale.y = Math.max(0.001, 1 - k); });
        sealCol.visible = false;
      } },
    { id: 'drugs', group: '一、制备', title: '加入药品',
      op: '向圆底烧瓶中加入 MnO₂ 黑色粉末；向分液漏斗中加入浓盐酸，并关闭活塞（用量见右侧“参数”）。',
      phen: '烧瓶底部有一层黑色 MnO₂ 粉末；分液漏斗中盛有无色透明的浓盐酸。',
      why: 'MnO₂ 是固体氧化剂，浓盐酸是液体还原剂；分液漏斗可控制浓盐酸的滴加速率。',
      eq: [], hold: 2,
      async run() {
        goCam('gen'); await wait(0.5);
        ui.toast(`加入 MnO₂ 粉末 ${fmt(S.p.mMnO2, 1)} g`, 'info', 1700);
        powder.visible = true;
        emit('dust', { x: X.gen, y: flaskY + 0.06, z: 0 }, 0.9, 60);
        await tw(1.1, (k) => setPowder(powderH() * k));
        await wait(0.4);
        ui.toast(`加入浓盐酸 ${fmt(S.p.vHCl, 0)} mL（${fmt(S.p.cHCl, 1)} mol/L）`, 'info', 1700);
        await tw(1.5, (k) => sepLiq.setVolume(S.p.vHCl * 0.62 * ML * k));
        await wait(0.4);
      } },
    { id: 'react', group: '一、制备', title: '加热并滴加浓盐酸',
      op: '点燃酒精灯，加热圆底烧瓶；打开分液漏斗活塞，缓慢滴加浓盐酸。先通气一段时间，排尽装置内的空气。',
      phen: '烧瓶内产生大量气泡，瓶内逐渐充满黄绿色气体；黑色 MnO₂ 逐渐减少，溶液呈极淡的粉色（MnCl₂）。',
      why: 'MnO₂ 是氧化剂，浓盐酸是还原剂，加热可加快反应速率。Mn 由 +4 价降为 +2 价，Cl 由 −1 价升为 0 价。',
      eq: ['gen'], hold: 2.5,
      async run() { goCam('gen'); showMicro('gen'); await wait(3.6); } },
    { id: 'wash', group: '一、制备', title: '除杂：饱和食盐水',
      op: '将生成的气体通入盛有饱和食盐水的洗气瓶①。',
      phen: '洗气瓶①中导管口连续冒出气泡；黄绿色气体逐渐充满瓶内。',
      why: '浓盐酸具有挥发性，制得的氯气中混有 HCl 和水蒸气。HCl 极易溶于水，而 Cl₂ 在饱和食盐水中的溶解度很小，可减少氯气损失。',
      eq: [], hold: 2.5,
      async run() { goCam('wash'); await wait(3.2); } },
    { id: 'dry', group: '一、制备', title: '干燥：浓硫酸',
      op: '气体继续通过盛有浓硫酸的洗气瓶②。',
      phen: '洗气瓶②中浓硫酸液面上方出现黄绿色气体。',
      why: '浓硫酸具有强吸水性，可除去水蒸气，得到干燥的氯气。',
      eq: [], hold: 2.5,
      async run() { goCam('dry'); await wait(3.2); } },
    { id: 'collect', group: '一、制备', title: '收集：向上排空气法',
      op: '三通活塞旋至“收集”，氯气从导管通入集气瓶底部；在尾气导管口放一张湿润的淀粉-KI 试纸（若集气瓶尚未充满，可点击 2×/4× 加快）。',
      phen: '集气瓶内自下而上充满黄绿色气体；湿润的淀粉-KI 试纸变蓝，说明氯气已集满。',
      why: '氯气的密度比空气大（M = 71），从瓶底向上把空气排出；氯气能溶于水并与水反应，不能用排水法。',
      eq: ['ki'], hold: 2.5,
      async run() {
        setCock('collect'); goCam('collect'); kiPaper.visible = true;
        ui.toast('将湿润的淀粉-KI 试纸放在尾气导管口', 'info', 2400);
        const full = await until(() => S.fill >= 1 || !S.reacting, 90);
        if (!full) { ui.toast('氯气产量不足，未能集满——请增加 MnO₂ 或浓盐酸', 'warn', 3200); return; }
        const c0 = new T.Color(0xe9eef2), c1 = new T.Color(I2BLUE);
        await tw(0.9, (k) => kiPaper.material.color.copy(c0).lerp(c1, k));
        ui.toast('试纸变蓝：氯气已集满', 'ok', 2200);
        await wait(1.2);
      } },
    { id: 'tail', group: '一、制备', title: '尾气处理',
      op: '集气瓶排出的尾气经导管通入 NaOH 溶液；导管末端接倒置漏斗，漏斗口刚好接触液面。',
      phen: 'NaOH 溶液中不断冒出气泡，多余的氯气被吸收，没有黄绿色气体逸出。',
      why: '氯气有毒，不能直接排入空气。NaOH 溶解度大，吸收充分；倒置漏斗可防止倒吸。',
      eq: ['naoh', 'naoh_ion'], hold: 2.5,
      async run() { goCam('tail'); showMicro('naoh'); await wait(3.4); } },
  ];
  const PROP_TEXT = {
    dry: ['干燥有色布条', '将干燥的有色布条放入盛有氯气的集气瓶，盖上玻璃片。', '干燥的有色布条不褪色。', '干燥的氯气没有漂白性；氯气与水反应生成的 HClO 才具有漂白性。', []],
    wet: ['湿润有色布条', '将湿润的有色布条放入盛有氯气的集气瓶，盖上玻璃片。', '湿润的有色布条逐渐褪色。', 'Cl₂ + H₂O ⇌ HCl + HClO，HClO 具有强氧化性，能破坏有色物质的结构而使其褪色。', ['water']],
    ki: ['湿润的淀粉-KI 试纸', '将湿润的淀粉-KI 试纸放入盛有氯气的集气瓶。', '试纸的湿润部分变蓝。', 'Cl₂ + 2KI = 2KCl + I₂，生成的 I₂ 遇淀粉变蓝；该反应也用于检验氯气是否集满。', ['ki', 'ki_ion']],
    na: ['钠在氯气中燃烧', '取一小块钠，用滤纸吸干煤油后切去氧化膜，放入燃烧匙中加热至熔化，立即伸入盛有氯气的集气瓶。', '钠在氯气中剧烈燃烧，发出黄色火焰，产生大量白烟。', 'Na 失去电子，Cl₂ 得到电子，生成离子化合物 NaCl；白烟是 NaCl 的细小颗粒。', ['na']],
    cu: ['铜丝在氯气中燃烧', '将铜丝绕成螺旋状，在酒精灯上加热至红热，立即伸入盛有氯气的集气瓶；反应后加入少量水。', '铜丝在氯气中燃烧，产生棕黄色的烟；加水振荡后溶液呈蓝绿色。', 'Cu 被氯气氧化成 CuCl₂（棕黄色烟）；CuCl₂ 溶于水后 Cu²⁺ 使溶液呈蓝绿色。', ['cu']],
    fe: ['铁丝在氯气中燃烧', '将细铁丝在酒精灯上加热至红热，立即伸入盛有氯气的集气瓶；反应后加入少量水。', '铁丝在氯气中燃烧，产生棕褐色的烟；加水振荡后溶液呈棕黄色。', '氯气氧化性强，把铁氧化成 +3 价的 FeCl₃（棕褐色烟）；Fe³⁺ 使溶液呈棕黄色。', ['fe']],
    h2: ['氢气在氯气中燃烧', '先在酒精灯上点燃从导管口逸出的氢气，再把导管伸入盛有氯气的集气瓶。', '氢气在氯气中安静燃烧，发出苍白色火焰，瓶内出现白雾。', 'H₂ 与 Cl₂ 化合生成 HCl；HCl 遇空气中的水蒸气形成盐酸酸雾（白雾）。', ['h2']],
  };
  PROPS.forEach((p) => {
    const t = PROP_TEXT[p.id];
    STEPS.push({ id: p.id, group: '二、性质验证', title: t[0], op: t[1], phen: t[2], why: t[3], eq: t[4], hold: 2.6, micro: p.micro, run: p.run });
  });
  STEPS.push(
    { id: 'agcl', group: '二、性质验证', title: '氯离子检验',
      op: '取少量钠燃烧后加水所得的溶液于试管中，滴加 AgNO₃ 溶液。',
      phen: '溶液中产生白色沉淀；沉淀不溶于稀硝酸。',
      why: 'Ag⁺ 与 Cl⁻ 结合生成难溶于水的 AgCl 白色沉淀，这是检验 Cl⁻ 的特征反应。',
      eq: ['agcl', 'agcl_ion'], hold: 2.6,
      async run() {
        goCam('rack'); showMicro('agcl'); await wait(0.6);
        ui.toast('取少量钠燃烧后加水所得的溶液于试管中', 'info', 2200);
        dropper.group.visible = true; dropper.group.position.set(rackX + 0.05, 0.3, ZF + 0.04);
        await mv(dropper.group, [rackX + 0.003, tubeTop + 0.012, ZF], 0.9);
        dropper.liquid.visible = true;
        for (let i = 0; i < 4; i++) {
          smoke.spawn({ pos: [rackX + 0.003, tubeTop + 0.01, ZF], vel: [0, -0.05, 0], life: 0.5, size: 0.0042, color: 0xffffff, alpha: 0.95, alpha1: 0.95, gravity: -9.8, killY: 0.0125 + tubeLiq.level, fadeIn: 0.01 });
          await wait(0.38);
        }
        const c0 = new T.Color(0xdfeaf2), c1 = new T.Color(0xf6f6f2);
        await tw(2.2, (k) => tubeLiq.setColor(c0.clone().lerp(c1, k), lerp(0.16, 0.92, k)));
        await mv(dropper.group, [rackX + 0.06, 0.3, ZF + 0.04], 0.7);
        await wait(1.2);
      } },
    { id: 'sum', group: '三、总结', title: '整理与总结',
      op: '停止加热，关闭分液漏斗活塞和三通活塞；待装置冷却后拆卸、清洗。',
      phen: '氯气是黄绿色、有刺激性气味的气体，密度比空气大；具有强氧化性，能与大多数金属、非金属直接化合；氯水具有漂白性。',
      why: '回顾：制备（MnO₂ + 浓盐酸）→ 除杂（饱和食盐水）→ 干燥（浓硫酸）→ 收集（向上排空气法）→ 性质验证 → 尾气吸收（NaOH）。',
      eq: ['gen', 'water', 'naoh'], hold: 4,
      async run() {
        S.heatOn = false; S.dripOn = false; S.reacting = false; S.ended = '已停止加热';
        flame1.setPower(0); flame2.setPower(0); setCock('closed'); goCam('all', 1.2);
        ui.toast('停止加热，关闭活塞；先移出导管，再熄灭酒精灯', 'info', 3000);
        await wait(2.6);
      } },
  );
  ui.steps(STEPS);

  /* ============================== 状态基线（跳步、重置时使用） ============================== */
  function setBaseline(i) {
    S.step = i;
    const P = S.p, drugs = i >= 1, heat = i >= 2 && i < 15;
    S.heatOn = heat; S.dripOn = heat; S.reacting = heat; S.ended = '';
    S.nMn0 = P.mMnO2 / M_MNO2; S.nMn = S.nMn0; S.vAdded = 0; S.xi = 0; S.nCl2 = 0; S.rate = 0; S.prevRate = 0;
    S.fill = 0; S.excessRate = 0; S.nNaOH0 = S.nNaOH = P.cNaOH * 0.1; S.leak = false; S.sucked = false; S.suck = 0; S.seal = false;
    S.propFill = null; S.simT = 0; S.chartT = 0; S.dropAcc = 0; S.closedGas = 0; S.pressure = 0; S.pressWarned = false;
    if (i >= 3) S.nCl2 = S.xi = VDEAD / VMOL;
    if (i >= 6) S.nCl2 = S.xi = (VDEAD + VCOL) / VMOL;
    S.nMn = Math.max(0, S.nMn0 - S.xi);
    S.vAdded = Math.min(P.vHCl, ((4 * S.xi + 0.004) / P.cHCl) * 1000);
    // 药品与加热
    powder.visible = drugs;
    if (drugs) { setPowder(powderH() * Math.sqrt(S.nMn / S.nMn0)); sepLiq.setVolume(P.vHCl * 0.62 * ML); }
    else { sepLiq.setLevel(sep.yMin); fl.setLevel(flask.yMin); }
    flame1.setPower(heat ? P.heat : 0); flame2.setPower(0);
    for (const f of metalFlames) f.setPower(0);
    sepHandle.rotation.z = lerp(Math.PI / 2, 0, clamp(P.drip / 3));
    // 气路：反应进行期间活塞始终通向集气瓶（多余的氯气进入 NaOH 溶液）；开始前与结束后关闭
    setCock(i >= 2 && i < 15 ? 'collect' : 'closed', true);
    kiPaper.visible = i >= 5; kiPaper.material.color.set(i >= 6 ? I2BLUE : 0xe9eef2);
    naoh.setFraction(0.5); colLiq.setLevel(col.yMin); suckCol.visible = false;
    // 性质验证
    PROPS.forEach((p, j) => {
      const st = PROP_STEP0 + j;
      if (i > st) p.final(); else p.init();
      PB[p.id].plate.visible = i !== st; PB[p.id].plate.position.set(PB[p.id].x, PB[p.id].top + 0.0018, PB[p.id].z);
    });
    // 氯离子检验
    if (i >= 14) { tubeLiq.setColor(0xf6f6f2, 0.92); dropper.group.visible = false; }
    else { tubeLiq.setColor(0xdfeaf2, 0.16); dropper.group.visible = false; }
    nozzle.position.set(...NOZ_PARK); nozzle.rotation.z = Math.PI / 2; h2Noz.position.set(...H2_PARK); h2Noz.rotation.z = Math.PI / 2;
    flowH.setRate(0); hand.visible = false; sealCol.visible = false;
    smoke.clear(); bub.clear(); emitters.length = 0;
    if (i < 0) { ui.clearChart(); for (const k in _status) delete _status[k]; ui.clearStatus('react'); ui.clearStatus('leak'); }
  }

  ui.onStep = (i, step) => new Promise((resolve) => {
    begin();
    setBaseline(i);
    run.go(async () => {
      try { if (step.micro !== undefined) showMicro(step.micro); await step.run(); }
      catch (e) { if (e !== CL.CANCEL) console.error('[step ' + i + '] ' + (e && e.stack ? e.stack : e)); }
      finally { resolve(); }
    });
  });
  ui.on('reset', () => {
    if (run) { run.cancel(); run = null; }
    setBaseline(-1);
    ui.resetSteps(); ui.sync(); ui.toggleMicro(false);
    goCam('all', 0.8);
    ui.toast('实验已重置', 'info', 1300);
  });

  stage.onUpdate((dt, realDt, time) => { if (dt > 0) simulate(dt); sync(dt, realDt, time); });
  setBaseline(-1);
  goCam('all', 0);
  ui.tip(TIP);
  window.__lab = { S, stage, ui, PB, PROPS, STEPS, goCam, setBaseline, setCock, micro, nozzle, h2Noz, smoke, W1, W2, fg, colGas, funnel, tailFunnel, tailTube, tailAir, hand, spoon, cuWire, feWire, dryCloth, wetCloth, kiPaper, kiPaper2, kiWet, dropper, tubeLiq, naBall, flame1, flame2, metalFlames, emitters };
  window.__ready = true;
})();
