// Hero: a 3D bat on a night pitch. Move the cursor to swing it; leave it alone and it plays itself.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

// scene units: the bat is 3.5 long, roughly 0.24 m per unit
const BAT_LEN = 3.5;
const PIVOT = new THREE.Vector3(0, 1.2, 0);
const GROUND = -2.35;
const BALL_R = 0.15;
const HIT_R = 2.6;            // distance from the hands to the sweet spot
const T_HIT = 1.1;            // demo: seconds from release to contact
const CYCLE = 3.9;            // seconds between deliveries
const REST = -8 * D2R;
const BALL_START = new THREE.Vector3(4.7, -0.15, 0);
const GRAVITY = 24;
const SPEED_TO_KMH = 7;       // display scale for the bat-speed readout
const MAX_KMH = 138;          // a flick after a long pause shouldn't read as superhuman
const USER_IDLE_MS = 2600;

// scripted shots for the self-playing demo
const DEMO = [
  { name: 'Straight drive', back: -88, hit: 6,  through: 82,  dur: 0.36, lift: 0.30 },
  { name: 'Cover drive',    back: -84, hit: 24, through: 98,  dur: 0.38, lift: 0.28 },
  { name: 'Lofted drive',   back: -92, hit: 12, through: 104, dur: 0.34, lift: 0.85 },
  { name: 'Straight drive', back: -88, hit: 6,  through: 82,  dur: 0.36, lift: 0.30 },
  { name: 'Miss',           back: -88, hit: 6,  through: 82,  dur: 0.36, lift: 0.30, late: 0.26 },
  { name: 'Cover drive',    back: -84, hit: 24, through: 98,  dur: 0.38, lift: 0.28 },
  { name: 'Lofted drive',   back: -92, hit: 12, through: 104, dur: 0.34, lift: 0.85 },
].map(prepShot);

function prepShot(s) {
  const back = s.back * D2R, through = s.through * D2R, hit = s.hit * D2R;
  // pick the swing start so the bat is at `hit` exactly at T_HIT
  const f = clamp((hit - back) / (through - back), 0.01, 0.99);
  const uStar = Math.acos(1 - 2 * f) / Math.PI;
  return { ...s, back, through, hit, start: T_HIT - uStar * s.dur + (s.late || 0) };
}

function demoTheta(t, s) {
  if (t < 0.55) return lerp(REST, s.back, easeInOut(t / 0.55));
  if (t < s.start) return s.back + Math.sin(t * 9) * 0.012;
  const u = (t - s.start) / s.dur;
  if (u < 1) return lerp(s.back, s.through, easeInOut(u));
  const t2 = t - (s.start + s.dur);
  if (t2 < 0.55) return s.through;
  return lerp(s.through, REST, easeInOut((t2 - 0.55) / 0.95));
}

function ballPath(t, ground, contact) {
  // a half-volley: release, pitch, then up into the bat
  const tb = 0.52;
  const x = lerp(BALL_START.x, contact.x, t / T_HIT);
  let y;
  if (t < tb) y = lerp(BALL_START.y, ground, Math.pow(t / tb, 2));
  else y = lerp(ground, contact.y, 1 - Math.pow(1 - (t - tb) / (T_HIT - tb), 2));
  return [x, y];
}

function contactPoint(theta) {
  return new THREE.Vector3(PIVOT.x + Math.sin(theta) * HIT_R, PIVOT.y - Math.cos(theta) * HIT_R, 0);
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => r.addColorStop(o, col));
  g.fillStyle = r; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function groundTexture() {
  const W = 1024, H = 640, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(58,112,52,1)' : 'rgba(44,92,42,1)'; g.fillRect(i * (W / 16), 0, W / 16 + 1, H); }
  // the strip
  g.fillStyle = 'rgba(170,150,98,.55)'; g.fillRect(0, H * 0.38, W, H * 0.24);
  // mask: soft edges so it floats in the dark
  const m = g.createRadialGradient(W / 2, H / 2, H * 0.05, W / 2, H / 2, W * 0.5);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(.55, 'rgba(0,0,0,.65)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function proceduralBat() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xe2cc98, roughness: .55 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.2, 0.16), wood); blade.position.y = -1.0;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 16), new THREE.MeshStandardMaterial({ color: 0x1d2a1d, roughness: .8 }));
  handle.position.y = 0.45; g.add(blade, handle); return g;
}

export function initHero() {
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('heroCanvas');
  const hudSpeed = document.getElementById('hudSpeed');
  const hudShot = document.getElementById('hudShot');
  const hudShotName = document.getElementById('hudShotName');
  const hudShotQ = document.getElementById('hudShotQ');
  const hintText = document.getElementById('hintText');
  const hint = document.getElementById('stageHint');
  const fallback = document.getElementById('stageFallback');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { fallback.hidden = false; hint.hidden = true; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const camBase = new THREE.Vector3(1.9, 0.9, 14.4);
  const camLook = new THREE.Vector3(0.9, -0.75, 0);

  const key = new THREE.DirectionalLight(0xfff2dc, 2.6); key.position.set(3, 6, 7); scene.add(key);
  const rim = new THREE.PointLight(0xc8f169, 70, 0, 2); rim.position.set(-4.5, 2.5, -2.5); scene.add(rim);
  const fill = new THREE.PointLight(0x8fc8ff, 40, 0, 2); fill.position.set(5, 1, 5); scene.add(fill);

  // ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(22, 13.75),
    new THREE.MeshBasicMaterial({ map: groundTexture(), transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(1.2, GROUND - 0.02, 0); scene.add(ground);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 1),
    new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(0,0,0,.65)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = GROUND; scene.add(shadow);

  // stumps behind the batter
  const stumps = new THREE.Group();
  const stumpMat = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: .6 });
  for (let i = -1; i <= 1; i++) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), stumpMat);
    m.position.set(i * 0.2, 1.45, 0); stumps.add(m);
  }
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), stumpMat);
    b.rotation.z = Math.PI / 2; b.position.set(-0.1 + i * 0.2, 2.93, 0); stumps.add(b);
  }
  stumps.position.set(-3.6, GROUND, -2.4); scene.add(stumps);

  // bat: pivot (hands) > yaw (face tilt) > model
  const pivot = new THREE.Group(); pivot.position.copy(PIVOT); scene.add(pivot);
  const yaw = new THREE.Group(); pivot.add(yaw);
  const BASE_YAW = -0.62;
  yaw.rotation.y = BASE_YAW;
  yaw.add(proceduralBat());
  const placeholder = yaw.children[0];
  function mountBat(gltf) {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const s = BAT_LEN / size.y;
    model.scale.setScalar(s);
    model.position.set(-ctr.x * s, -(box.max.y - 0.5) * s, -ctr.z * s);   // handle top 0.5 above the hands
    model.traverse((o) => { if (o.isMesh) { o.material.envMapIntensity = 1.1; } });
    yaw.remove(placeholder); yaw.add(model);
  }
  // the first request can fail while the page is still settling, so try a few times before settling for the plain bat
  const loader = new GLTFLoader();
  (function loadBat(attempt) {
    loader.load('assets/cricket_bat.glb', mountBat, undefined, (err) => {
      if (attempt < 3) setTimeout(() => loadBat(attempt + 1), 400 * (attempt + 1));
      else console.warn('bat model failed to load, using the plain bat', err);
    });
  })(0);

  // ball, trail, impact ring
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0xc4261b, roughness: .35, metalness: 0 }));
  scene.add(ball);
  const TRAIL = 40;
  const trailPos = new Float32Array(TRAIL * 3), trailCol = new Float32Array(TRAIL * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false; scene.add(trail);
  const trailPts = [];
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0xc8f169, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(ring);
  const flash = new THREE.PointLight(0xc8f169, 0, 0, 2); scene.add(flash);

  // ---- state ----
  let theta = REST, thetaPrev = REST, omega = 0, tilt = 0.5;
  let userTheta = REST, lastUser = -1e9, wasUser = false, blend = 1, blendFrom = REST;
  let cycleT = 0.0, shotIdx = 0, shot = DEMO[0], contact = contactPoint(shot.hit);
  let phase = 'flight';       // flight | struck | gone
  let ballV = new THREE.Vector3(), ballLife = 0;
  let timeScale = 1, slowUntil = 0;
  let peak = 0, shownSpeed = -1, lastHud = 0, hudHideAt = 0;
  let pointer = { nx: 0.5, ny: 0.5, inside: false };
  let interacted = false;

  function startDelivery() {
    shot = DEMO[shotIdx % DEMO.length]; shotIdx++;
    contact = contactPoint(shot.hit);
    cycleT = 0; phase = 'flight'; trailPts.length = 0;
    ball.visible = true;
  }
  startDelivery();

  function setHint(msg) { hintText.textContent = msg; }
  function showShot(name, q) {
    hudShotName.textContent = name; hudShotQ.textContent = q;
    hudShot.hidden = false; hudShot.style.animation = 'none'; void hudShot.offsetWidth; hudShot.style.animation = '';
    hudHideAt = performance.now() + 2600;
  }

  function userShotName(thetaC, w, lift) {
    if (Math.abs(w) < 4) return 'Defence';
    if (thetaC < 2 * D2R) return 'Late cut';
    if (lift > 0.62) return 'Lofted drive';
    if (thetaC < 14 * D2R) return 'Straight drive';
    if (thetaC < 42 * D2R) return 'Cover drive';
    return 'Pull';
  }

  function strike(thetaC, w, r, liftHint, nameHint) {
    const vb = w * r;
    const dx = Math.cos(thetaC), dy = Math.sin(thetaC);
    const soft = Math.abs(w) < 4;
    const speed = soft ? 4.5 : clamp(6 + 0.28 * Math.abs(vb), 8, 17);
    ballV.set(dx * speed, dy * speed + (soft ? 1.2 : liftHint * speed), 0);
    phase = 'struck'; ballLife = 0;
    // sweet spot sits around 2.6 from the hands
    const off = Math.abs(r - HIT_R);
    const q = off < 0.38 ? 'Middled' : off < 0.7 ? 'Good contact' : 'Edge';
    showShot(nameHint || userShotName(thetaC, w, liftHint), q);
    setHint('Nice. Now do it again.');
    ring.position.copy(ball.position); ring.material.opacity = 0.9; ring.userData.s = 0.1;
    flash.position.copy(ball.position); flash.intensity = 120;
    slowUntil = performance.now() + 700; timeScale = 0.28;
    peak = Math.max(peak, Math.abs(w));
  }

  function missHint(msg) { setHint(msg); }

  // ---- input ----
  function onPointer(e) {
    const r = stage.getBoundingClientRect();
    pointer.nx = clamp((e.clientX - r.left) / r.width, 0, 1);
    pointer.ny = clamp((e.clientY - r.top) / r.height, 0, 1);
    pointer.inside = true; lastUser = performance.now(); interacted = true;
  }
  stage.addEventListener('pointermove', onPointer);
  stage.addEventListener('pointerdown', onPointer);
  stage.addEventListener('pointerleave', () => { pointer.inside = false; });

  // ---- sizing / visibility ----
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.copy(camBase); camera.lookAt(camLook);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage); resize();

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); loop(last); } }).observe(stage);

  // ---- main loop ----
  let last = performance.now(), raf = 0;
  const tmpAxis = new THREE.Vector3(), tmpRel = new THREE.Vector3();

  function thetaFromPointer() { return lerp(-92 * D2R, 88 * D2R, pointer.nx); }

  function frame(now) {
    const realDt = clamp((now - last) / 1000, 0, 0.05); last = now;
    if (now > slowUntil) timeScale = lerp(timeScale, 1, 1 - Math.exp(-realDt * 6));
    const dt = realDt * timeScale;

    const userActive = pointer.inside && now - lastUser < USER_IDLE_MS;
    const demoOn = !userActive && !reduce;
    if (userActive !== wasUser) {
      if (!userActive) { blend = 0; blendFrom = theta; }   // hand control back to the demo smoothly
      wasUser = userActive;
    }

    // clock: deliveries repeat; in demo the shot script reads the same clock
    if (!reduce || interacted) cycleT += dt;
    if (cycleT > CYCLE) startDelivery();

    thetaPrev = theta;
    if (userActive) {
      userTheta = thetaFromPointer();
      tilt = 1 - pointer.ny;
      theta += (userTheta - theta) * (1 - Math.exp(-realDt * 34));
      hint.style.opacity = 1;
    } else if (demoOn) {
      const td = demoTheta(cycleT, shot);
      blend = Math.min(1, blend + realDt / 0.35);
      theta = lerp(blendFrom, td, easeInOut(blend));
      tilt = 0.5;
    } else {
      theta = lerp(theta, REST, 1 - Math.exp(-realDt * 6));
    }
    omega = dt > 0 ? (theta - thetaPrev) / dt : 0;
    // ω can't be trusted when time is scaled to near zero, so use real time for the readout
    const omegaReal = realDt > 0 ? (theta - thetaPrev) / realDt : 0;

    pivot.rotation.z = theta;
    yaw.rotation.y = BASE_YAW + (tilt - 0.5) * 0.5;

    // ball
    const liftHint = userActive ? 0.12 + tilt * 0.8 : shot.lift;
    if (phase === 'flight') {
      const c = userActive ? contact : contact;
      const [bx, by] = ballPath(cycleT, GROUND + BALL_R, c);
      const prevX = ball.position.x, prevY = ball.position.y;
      ball.position.set(bx, by, 0);
      if (cycleT > T_HIT + 0.45) {
        // sailed past
        if (!ball.userData.missed) { ball.userData.missed = true; if (!shot.late && !userActive) { /* clean demo ball should have hit */ } else missHint(shot.late || userActive ? 'Missed. Swing a touch sooner.' : ''); }
        if (cycleT > T_HIT + 0.9) { ball.visible = false; phase = 'gone'; }
      } else {
        // swept test: sub-step the bat from last frame to now so a fast swing can't skip the ball
        const N = 10;
        for (let i = 1; i <= N && phase === 'flight'; i++) {
          const th = lerp(thetaPrev, theta, i / N);
          const w = (theta - thetaPrev) / Math.max(realDt, 1e-3);
          tmpAxis.set(Math.sin(th), -Math.cos(th), 0);
          const bxi = lerp(prevX, bx, i / N), byi = lerp(prevY, by, i / N);
          tmpRel.set(bxi - PIVOT.x, byi - PIVOT.y, 0);
          const along = tmpRel.dot(tmpAxis);
          const perp = Math.abs(tmpRel.x * tmpAxis.y - tmpRel.y * tmpAxis.x);
          if (along > 1.6 && along < 3.35 && perp < BALL_R + 0.13) {
            ball.position.set(bxi, byi, 0);
            strike(th, w, along, liftHint, userActive ? null : shot.name);
          }
        }
      }
      ball.userData.missed = ball.userData.missed && phase === 'flight';
    } else if (phase === 'struck') {
      ballLife += dt;
      ballV.y -= GRAVITY * dt;
      ball.position.addScaledVector(ballV, dt);
      if (ball.position.y < GROUND + BALL_R && ballV.y < 0) { ball.position.y = GROUND + BALL_R; ballV.y *= -0.45; ballV.x *= 0.9; }
      if (ballLife > 2.4 || ball.position.x > 14) { ball.visible = false; phase = 'gone'; }
    }

    // trail
    if (ball.visible) trailPts.push(ball.position.clone()); else if (trailPts.length) trailPts.shift();
    while (trailPts.length > TRAIL) trailPts.shift();
    for (let i = 0; i < TRAIL; i++) {
      const p = trailPts[Math.max(0, trailPts.length - 1 - (TRAIL - 1 - i))] || trailPts[0];
      const f = trailPts.length ? Math.pow(i / (TRAIL - 1), 2.2) : 0;
      const hot = phase === 'struck' ? 1 : 0.5;
      if (p) { trailPos[i * 3] = p.x; trailPos[i * 3 + 1] = p.y; trailPos[i * 3 + 2] = p.z; }
      trailCol[i * 3] = 0.78 * f * hot; trailCol[i * 3 + 1] = 0.95 * f * hot; trailCol[i * 3 + 2] = 0.41 * f * hot;
    }
    trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;

    // impact ring + light
    if (ring.material.opacity > 0.01) {
      ring.userData.s += realDt * 4.5; ring.scale.setScalar(ring.userData.s);
      ring.material.opacity *= Math.exp(-realDt * 5); ring.lookAt(camera.position);
    }
    flash.intensity *= Math.exp(-realDt * 9);

    // shadow follows the blade
    const sx = PIVOT.x + Math.sin(theta) * 1.7;
    shadow.position.x = sx; shadow.position.z = 0.15;
    const hgt = clamp((PIVOT.y - Math.cos(theta) * 2 - GROUND) / 4, 0, 1);
    shadow.material.opacity = 0.9 - hgt * 0.55; shadow.scale.set(1 + Math.abs(Math.sin(theta)) * 0.9, 1, 1);

    // parallax
    const px = pointer.inside ? pointer.nx - 0.5 : 0, py = pointer.inside ? pointer.ny - 0.5 : 0;
    camera.position.x = lerp(camera.position.x, camBase.x + px * 0.9, 1 - Math.exp(-realDt * 3));
    camera.position.y = lerp(camera.position.y, camBase.y - py * 0.5, 1 - Math.exp(-realDt * 3));
    camera.lookAt(camLook);

    // HUD (throttled)
    peak = Math.max(Math.abs(omegaReal), peak * Math.exp(-realDt * 1.6));
    if (now - lastHud > 60) {
      lastHud = now;
      const kmh = Math.min(MAX_KMH, Math.round(peak * SPEED_TO_KMH));
      if (kmh !== shownSpeed) { hudSpeed.textContent = kmh; shownSpeed = kmh; }
      if (!hudShot.hidden && now > hudHideAt) hudShot.hidden = true;
    }

    renderer.render(scene, camera);
  }

  function loop(now) {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    frame(now);
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); loop(last); } });
  if (reduce) { frame(performance.now()); setHint('Move your cursor to swing.'); }
  loop(performance.now());
}
