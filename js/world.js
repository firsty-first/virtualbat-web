// Scene dressing for the 3D hero: a floodlit ground, stumps and a few low-poly people.
// Units are metres. The pitch runs along z: the batter stands at +z, the bowler comes in from -z.
import * as THREE from 'three';

export const PITCH_HALF = 10.06;     // centre to stumps
export const CREASE = 8.84;          // centre to popping crease
export const ROPE_R = 64;            // boundary rope radius from the middle of the pitch

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...extra });

function stripes() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 8;
  const g = c.getContext('2d');
  for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#2f6b2c' : '#265c25'; g.fillRect(i * 51.2, 0, 52, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function stumpSet(z) {
  const g = new THREE.Group(), m = flat(0xefe2c0, { roughness: .6 });
  for (let i = -1; i <= 1; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.71, 8), m);
    s.position.set(i * 0.1, 0.355, 0); s.castShadow = true; g.add(s);
  }
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 6), m);
    b.rotation.z = Math.PI / 2; b.position.set(-0.05 + i * 0.1, 0.72, 0); g.add(b);
  }
  g.position.z = z; return g;
}

export function buildWorld(scene) {
  const field = new THREE.Mesh(new THREE.CircleGeometry(140, 64),
    new THREE.MeshStandardMaterial({ map: stripes(), roughness: 1 }));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; scene.add(field);

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.05, PITCH_HALF * 2 + 2.4), flat(0xb59f6a, { flatShading: false }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.01; pitch.receiveShadow = true; scene.add(pitch);

  const line = new THREE.MeshBasicMaterial({ color: 0xf1ede0 });
  for (const s of [-1, 1]) {
    const crease = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 0.05), line);
    crease.rotation.x = -Math.PI / 2; crease.position.set(0, 0.02, s * CREASE); scene.add(crease);
    scene.add(stumpSet(s * PITCH_HALF));
  }

  const rope = new THREE.Mesh(new THREE.TorusGeometry(ROPE_R, 0.12, 6, 160), new THREE.MeshBasicMaterial({ color: 0xf4f0e6 }));
  rope.rotation.x = Math.PI / 2; rope.position.y = 0.12; scene.add(rope);

  // floodlight towers beyond the rope
  const pole = flat(0x5a6660), lamp = new THREE.MeshBasicMaterial({ color: 0xfff3d2 });
  [35, 145, 215, 325].forEach((deg) => {
    const a = deg * Math.PI / 180, r = ROPE_R + 14, t = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 44, 6), pole); p.position.y = 22;
    const head = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 1), lamp); head.position.y = 46;
    t.add(p, head); t.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); t.lookAt(0, 46, 0); scene.add(t);
  });
}

// ---- people: legs and arms hang from pivots so they can swing ----
function limb(w, len, color) {
  const pivot = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), flat(color)); m.position.y = -len / 2; m.castShadow = true;
  pivot.add(m); return pivot;
}

export function makePerson({ shirt, pants, skin = 0xc99a76, cap = null, pads = false }) {
  const root = new THREE.Group();
  const legL = limb(0.17, 0.9, pants), legR = limb(0.17, 0.9, pants);
  legL.position.set(-0.11, 0.9, 0); legR.position.set(0.11, 0.9, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), flat(shirt)); torso.position.y = 1.2; torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), flat(skin)); head.position.y = 1.64; head.castShadow = true;
  const armL = limb(0.12, 0.62, shirt), armR = limb(0.12, 0.62, shirt);
  armL.position.set(-0.3, 1.45, 0); armR.position.set(0.3, 1.45, 0);
  root.add(legL, legR, torso, head, armL, armR);
  if (cap) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat(cap));
    c.position.y = 1.66; root.add(c);
  }
  if (pads) for (const x of [-0.11, 0.11]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.22), flat(0xf1ede0)); p.position.set(x, 0.32, -0.03); root.add(p);
  }
  return { root, legL, legR, armL, armR, torso, head };
}

export function makeBatter(batModel) {
  const b = makePerson({ shirt: 0x2a6bd1, pants: 0xf1ede0, cap: 0x14367a, pads: true });
  b.hands = new THREE.Group(); b.root.add(b.hands);          // bat pivot, moved each frame
  b.bat = new THREE.Group(); b.hands.add(b.bat);
  b.bat.add(batModel);
  b.sweet = new THREE.Object3D(); b.sweet.position.set(0, -0.62, 0); b.bat.add(b.sweet);   // where the ball is struck
  return b;
}

export function makeFielders(scene) {
  const out = [];
  [[24, 30], [58, 38], [96, 34], [136, 40], [-28, 36], [-64, 30], [-104, 40], [-146, 36], [8, 52], [-12, 52]].forEach(([deg, r]) => {
    const f = makePerson({ shirt: 0xe9eef2, pants: 0x1c2a44, cap: 0x1c2a44 });
    const a = deg * Math.PI / 180;
    f.root.position.set(Math.sin(a) * r, 0, 3 - Math.cos(a) * r);
    f.root.lookAt(0, 0, 3);
    scene.add(f.root); out.push(f);
  });
  return out;
}
