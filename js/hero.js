// Hero: a small 3D match. A bowler runs in, the batter plays a shot in a different direction each ball.
// Drag to look around. Everything is low-poly and built in code, apart from the bat model.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld, makePerson, makeBatter, makeFielders, PITCH_HALF, CREASE } from './world.js';
import { shotFor } from './shots.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

const BAT_LEN = 0.96, SWEET = 0.62, BALL_R = 0.1, G = 9.8;
const CYCLE = 6.4, T_REL = 1.7, T_HIT = 2.5;       // seconds: release and contact
const PHI_BACK = -2.5, PHI_THRU = 2.0, SWING = 0.34;
const RUN_FROM = -19, RUN_TO = -9.2;
const RELEASE = new THREE.Vector3(-0.35, 2.15, -9.0);

// angle: degrees off the bowler's line (+off). carry: metres. el: launch elevation. late: seconds
const SHOTS = [
  { a: 6,    c: 52, el: .14 }, { a: 32,  c: 60, el: .18 }, { a: -38, c: 44, el: .12 },
  { a: -78,  c: 70, el: .62 }, { a: 14,  c: 72, el: .6 },  { a: 132, c: 50, el: .2 },
  { a: 64,   c: 46, el: .1 },  { a: 4,   c: 8,  el: .1 },  { a: 20,  c: 50, el: .14, late: .24 },
  { a: -118, c: 56, el: .16 },
];

export function initHero() {
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('heroCanvas');
  const hudSpeed = document.getElementById('hudSpeed');
  const hudShot = document.getElementById('hudShot');
  const hudName = document.getElementById('hudShotName');
  const hudQ = document.getElementById('hudShotQ');
  const hint = document.getElementById('stageHint');
  const fallback = document.getElementById('stageFallback');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { fallback.hidden = false; hint.hidden = true; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const SKY = 0x0a1410;
  scene.background = new THREE.Color(SKY); scene.fog = new THREE.FogExp2(SKY, 0.011);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight(0xa9c4ff, 0x1c3a1c, 0.85));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.4); sun.position.set(9, 26, 12); sun.target.position.set(0, 0, 2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 5, far: 70 }); sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  buildWorld(scene);
  makeFielders(scene);

  // ---- people ----
  const batter = makeBatter(new THREE.Group());
  batter.root.position.set(0.05, 0, CREASE); scene.add(batter.root);
  for (const [arm, s] of [[batter.armL, -1], [batter.armR, 1]]) { arm.rotation.x = -0.9; arm.rotation.z = s * 0.08; }
  batter.root.remove(batter.hands);
  const bat = new THREE.Group(); scene.add(bat);              // the bat lives in world space and follows the hands
  const batModel = new THREE.Group(); bat.add(batModel);
  const wood = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.04), new THREE.MeshStandardMaterial({ color: 0xe2cc98, roughness: .55 }));
  wood.position.y = -0.31; batModel.add(wood);
  const loader = new GLTFLoader();
  (function load(n) {
    loader.load('assets/cricket_bat.glb', (gltf) => {
      const m = gltf.scene; m.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const s = BAT_LEN / size.y; m.scale.setScalar(s);
      m.position.set(-c.x * s, -box.max.y * s + 0.12, -c.z * s);   // handle top 12 cm above the hands
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material.envMapIntensity = 1.2; } });
      batModel.clear(); batModel.add(m);
    }, undefined, () => { if (n < 3) setTimeout(() => load(n + 1), 400 * (n + 1)); });
  })(0);

  const bowler = makePerson({ shirt: 0xd8402e, pants: 0x1c2a44, cap: 0x8e2417 });
  scene.add(bowler.root);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), new THREE.MeshStandardMaterial({ color: 0xc4261b, roughness: .35 }));
  ball.castShadow = true; scene.add(ball);
  const TRAIL = 36, trailPos = new Float32Array(TRAIL * 3), trailCol = new Float32Array(TRAIL * 3), trailPts = [];
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false; scene.add(trail);
  const flash = new THREE.PointLight(0xc8f169, 0, 0, 2); scene.add(flash);

  // ---- bat pose: swing in the vertical plane that holds the shot direction ----
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3();
  const dirOf = (a, out) => out.set(Math.sin(a * D2R), 0, -Math.cos(a * D2R));
  function batAxis(phi, d, out) { return out.set(0, -Math.cos(phi), 0).addScaledVector(d, Math.sin(phi)); }
  function poseBat(hands, phi, d) {
    batAxis(phi, d, U);                                        // direction from the hands toward the tip
    Y.copy(U).negate();
    N.copy(d).addScaledVector(U, -d.dot(U));
    if (N.lengthSq() < 1e-4) N.set(1, 0, 0);
    Z.copy(N.normalize()); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y);
    bat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    bat.position.copy(hands);
  }
  const handsAt = (rotY) => {
    batter.root.rotation.y = rotY; batter.root.updateMatrixWorld(true);
    return batter.root.localToWorld(new THREE.Vector3(0, 1.05, 0.48));
  };

  // ---- delivery state ----
  let n = 0, shot, t = 0, phase = 'run', plan = null, ballV = new THREE.Vector3(), life = 0;
  let timeScale = 1, slowUntil = 0, hudHide = 0, bounced = false;

  function nextDelivery() {
    shot = SHOTS[n++ % SHOTS.length]; t = 0; phase = 'run'; trailPts.length = 0; ball.visible = false; bounced = false;
    const yawEnd = Math.PI - shot.a * D2R * 0.3;
    const H = handsAt(yawEnd);
    const phiC = 0.3 + shot.el * 1.4, d = dirOf(shot.a, new THREE.Vector3());
    const pc = H.clone().addScaledVector(batAxis(phiC, d, new THREE.Vector3()), SWEET);
    const f = clamp((phiC - PHI_BACK) / (PHI_THRU - PHI_BACK), 0.02, 0.98);
    const uStar = Math.acos(1 - 2 * f) / Math.PI;
    plan = { d, yawEnd, phiC, pc, start: T_HIT - uStar * SWING + (shot.late || 0), batKmh: Math.round(60 + shot.c * 0.85 + shot.el * 25) };
    plan.zb = pc.z - 5.2;                                       // where it pitches
  }
  nextDelivery();

  function ballBefore(time) {
    const s = clamp((time - T_REL) / (T_HIT - T_REL), 0, 1), pc = plan.pc;
    const z = lerp(RELEASE.z, pc.z, s), x = lerp(RELEASE.x, pc.x, s);
    const sb = (plan.zb - RELEASE.z) / (pc.z - RELEASE.z);
    let y;
    if (s < sb) y = BALL_R + (RELEASE.y - BALL_R) * (1 - Math.pow(s / sb, 2));
    else y = BALL_R + (pc.y - BALL_R) * (1 - Math.pow(1 - (s - sb) / (1 - sb), 2));
    return [x, y, z];
  }

  function strike() {
    const miss = !!shot.late;
    const sp = shot.c < 12 ? 4.5 : clamp(Math.sqrt(shot.c * (shot.el < .3 ? .6 : 1) * G / Math.sin(2 * shot.el)), 11, 34);
    if (miss) { ballV.set(0, 0, 21); phase = 'miss'; life = 0; showShot('Missed', 'Too late'); return; }
    ballV.set(plan.d.x * Math.cos(shot.el), Math.sin(shot.el), plan.d.z * Math.cos(shot.el)).multiplyScalar(sp);
    ball.position.copy(plan.pc); phase = 'struck'; life = 0;
    flash.position.copy(ball.position); flash.intensity = 6;
    slowUntil = performance.now() + 700; timeScale = 0.3;
    const q = shot.c > 40 ? 'Middled' : 'Good contact';
    showShot(shotFor(shot.a, shot.c).name, q);
    hudSpeed.textContent = plan.batKmh;
  }
  function showShot(name, q) {
    hudName.textContent = name; hudQ.textContent = q; hudShot.hidden = false;
    hudShot.style.animation = 'none'; void hudShot.offsetWidth; hudShot.style.animation = '';
    hudHide = performance.now() + 2800;
  }

  // ---- camera: slow drift, drag to orbit, eases after the ball once it is hit ----
  const focus = new THREE.Vector3(0.2, 1.3, 2.4), focusBase = focus.clone();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  let az = -0.2, el = 0.15, rad = 17, drag = null, azOff = 0, elOff = 0, lastDrag = -1e9;
  stage.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); lastDrag = performance.now(); });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    azOff = clamp(azOff - (e.clientX - drag.x) * 0.006, -2.4, 2.4); elOff = clamp(elOff + (e.clientY - drag.y) * 0.003, -0.15, 0.45);
    drag.x = e.clientX; drag.y = e.clientY; lastDrag = performance.now(); if (reduce) frame(performance.now());
  });
  const endDrag = () => { drag = null; lastDrag = performance.now(); };
  stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    rad = w / h < 1 ? 24 : 17;
  }
  new ResizeObserver(resize).observe(stage); resize();

  // ---- frame ----
  let last = performance.now(), raf = 0, visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); loop(last); } }).observe(stage);
  const tmp = new THREE.Vector3();

  function frame(now) {
    const realDt = clamp((now - last) / 1000, 0, 0.05); last = now;
    if (now > slowUntil) timeScale = lerp(timeScale, 1, 1 - Math.exp(-realDt * 6));
    const dt = realDt * timeScale;
    t += dt;
    if (t > CYCLE) nextDelivery();

    // bowler
    const run = clamp(t / T_REL, 0, 1), after = clamp((t - T_REL) / 0.9, 0, 1);
    bowler.root.visible = t < 3.6;
    bowler.root.position.set(-0.75, 0, t < T_REL ? lerp(RUN_FROM, RUN_TO, ease(run * 0.5 + run * 0.5 * run)) : lerp(RUN_TO, -6.4, 1 - Math.pow(1 - after, 2)));
    const stride = t < T_REL + 0.5 ? Math.sin(t * 11) * 0.8 : 0;
    bowler.legL.rotation.x = stride; bowler.legR.rotation.x = -stride;
    const wind = clamp((t - (T_REL - 0.5)) / 0.5, 0, 1);
    bowler.armR.rotation.x = t < T_REL - 0.5 ? -stride * 0.7 : -wind * Math.PI - clamp((t - T_REL) / 0.4, 0, 1) * 1.2;
    bowler.armL.rotation.x = t < T_REL ? stride * 0.7 : lerp(bowler.armL.rotation.x, 0, 0.1);

    // batter and bat
    const lift = ease((t - 1.0) / 0.8);                                      // backlift
    const sw = (t - plan.start) / SWING;
    let phi;
    if (sw < 0) phi = lerp(0.25, PHI_BACK, lift);
    else if (sw < 1) phi = lerp(PHI_BACK, PHI_THRU, ease(sw));
    else phi = lerp(PHI_THRU, 0.25, ease((t - plan.start - SWING - 0.5) / 0.9));
    const turn = t < T_HIT + 0.5 ? lift : 1 - ease((t - T_HIT - 0.5) / 0.9);
    const yawRot = lerp(Math.PI, plan.yawEnd, turn);
    const d = dirOf(shot.a * turn, tmp.set(0, 0, 0)).clone();
    const hands = handsAt(yawRot);
    batter.root.rotation.x = 0.1 * ease(sw < 0 ? 0 : Math.min(sw, 1));
    poseBat(hands, phi, d);
    if (sw < 0 && t < 1.2) hudSpeed.textContent = 0;

    // ball
    if (phase === 'run') {
      if (t >= T_REL) { phase = 'flight'; ball.visible = true; }
    }
    if (phase === 'flight') {
      const [x, y, z] = ballBefore(t); ball.position.set(x, y, z);
      if (t >= T_HIT) strike();
    } else if (phase === 'struck') {
      life += dt; ballV.y -= G * dt; ball.position.addScaledVector(ballV, dt);
      if (ball.position.y < BALL_R && ballV.y < 0) { ball.position.y = BALL_R; ballV.y *= -0.5; ballV.x *= 0.88; ballV.z *= 0.88; }
      if (life > 3.4) { phase = 'gone'; ball.visible = false; }
    } else if (phase === 'miss') {
      life += dt; ball.position.addScaledVector(ballV, dt); ballV.y -= G * 0.4 * dt;
      if (life > 0.9) { phase = 'gone'; ball.visible = false; }
    }
    flash.intensity *= Math.exp(-realDt * 9);

    if (ball.visible) trailPts.push(ball.position.clone()); else if (trailPts.length) trailPts.shift();
    while (trailPts.length > TRAIL) trailPts.shift();
    for (let i = 0; i < TRAIL; i++) {
      const p = trailPts[Math.max(0, trailPts.length - 1 - (TRAIL - 1 - i))] || trailPts[0];
      const f = trailPts.length ? Math.pow(i / (TRAIL - 1), 2) : 0;
      if (p) { trailPos[i * 3] = p.x; trailPos[i * 3 + 1] = p.y; trailPos[i * 3 + 2] = p.z; }
      trailCol[i * 3] = .78 * f; trailCol[i * 3 + 1] = .95 * f; trailCol[i * 3 + 2] = .41 * f;
    }
    trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;
    if (!hudShot.hidden && now > hudHide) hudShot.hidden = true;

    // camera
    const idle = now - lastDrag > 4000 && !drag;
    if (idle) { azOff = lerp(azOff, 0, 1 - Math.exp(-realDt * 0.8)); elOff = lerp(elOff, 0, 1 - Math.exp(-realDt * 0.8)); }
    const chase = phase === 'struck' && ball.visible ? clamp(ball.position.length() / 60, 0, 1) : 0;
    tmp.copy(focusBase); if (phase === 'struck') tmp.lerp(ball.position, 0.45); tmp.y = Math.max(tmp.y, 1.0);
    focus.lerp(tmp, 1 - Math.exp(-realDt * 2.2));
    const r = rad + chase * 16, a = az + azOff + Math.sin(now / 5200) * 0.08, e = el + elOff + chase * 0.2;
    camera.position.set(focus.x + Math.sin(a) * Math.cos(e) * r, focus.y + Math.sin(e) * r, focus.z + Math.cos(a) * Math.cos(e) * r);
    camera.lookAt(focus);
    sun.target.position.set(0, 0, 2);
    renderer.render(scene, camera);
  }

  function loop(now) {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    frame(now); raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); loop(last); } });
  if (reduce) { t = T_HIT + 0.05; phase = 'struck'; strike(); frame(performance.now()); return; }
  loop(performance.now());
}
