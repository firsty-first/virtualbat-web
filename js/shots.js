// A shot is not picked from a menu. Wherever the bat sends the ball, that is the shot.
// Angle is degrees off the line from the batter to the bowler: 0 = straight back down the pitch,
// +90 = square on the off side (right-hander), -90 = square on the leg side, ±180 = behind the batter.
// Carry is how far the ball travels, in metres. The names below only label parts of the circle.

export const BOUNDARY_M = 68;
export const MAX_CARRY_M = 72;

// Shot groups, in the order the dashboard shows them.
export const GROUPS = ['Straight', 'Off-side drives', 'Off-side cuts', 'Leg-side clips', 'Pulls & hooks', 'Behind', 'Defence'];

// [from degrees, name, group]. Each zone runs until the next one starts.
const OFF_SIDE = [
  [0,   'Straight drive', 'Straight'],
  [12,  'Cover drive',    'Off-side drives'],
  [35,  'Cut',            'Off-side cuts'],
  [60,  'Square cut',     'Off-side cuts'],
  [100, 'Late cut',       'Off-side cuts'],
  [135, 'Third man',      'Behind'],
];
const LEG_SIDE = [
  [0,   'Straight drive', 'Straight'],
  [12,  'Flick',          'Leg-side clips'],
  [35,  'Leg glance',     'Leg-side clips'],
  [60,  'Pull',           'Pulls & hooks'],
  [100, 'Hook',           'Pulls & hooks'],
  [135, 'Fine leg',       'Behind'],
];

// Name and group for a swing. Anything under 10 m is a defensive stroke, whatever the direction.
export function shotFor(angle, carry) {
  if (carry < 10) return { name: 'Defence', group: 'Defence' };
  const zones = angle >= 0 ? OFF_SIDE : LEG_SIDE;
  const a = Math.abs(angle);
  let zone = zones[0];
  for (const z of zones) if (a >= z[0]) zone = z;
  return { name: zone[1], group: zone[2] };
}

export function sideOf(angle) {
  const a = Math.abs(angle);
  if (a < 12) return 'Straight';
  if (a >= 135) return 'Behind';
  return angle > 0 ? 'Off side' : 'Leg side';
}

// shared by the dial and the arena wheel
export const polar = (cx, cy, angleDeg, r) => {
  const a = angleDeg * Math.PI / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
};

const BLURB = {
  'Straight': 'Straight back past the bowler, face down the ground.',
  'Off-side drives': 'Front foot forward, bat through the covers.',
  'Off-side cuts': 'Face open, the ball goes away wide of the fielders.',
  'Leg-side clips': 'Roll the wrists and turn it away on the leg side.',
  'Pulls & hooks': 'Come across the line and send it to the leg side.',
  'Behind': 'The bat swings round behind the line of the ball.',
  'Defence': 'Soft hands and a dead bat. The ball hardly leaves the square.',
};

// Common names for parts of the circle, with a sample angle and carry for each.
const NAMES = [
  ['Straight drive', 0, 50], ['Cover drive', 25, 50], ['Cut', 48, 50], ['Square cut', 80, 45],
  ['Late cut', 115, 40], ['Third man', 150, 55], ['Flick', -25, 40], ['Leg glance', -48, 40],
  ['Pull', -80, 55], ['Hook', -115, 50], ['Fine leg', -150, 55], ['Defence', 0, 6],
];

const CX = 200, CY = 200, R = 168, K = R / BOUNDARY_M;   // px per metre on the dial

export function renderShotBook(root) {
  root.innerHTML = `
    <div class="card dial-card">
      <svg class="dial" viewBox="0 0 400 400" role="img" aria-label="Swing dial. Drag anywhere on it to change the direction and carry of the shot.">
        <circle cx="${CX}" cy="${CY}" r="${R}" fill="rgba(255,255,255,.025)" stroke="rgba(255,255,255,.28)" stroke-width="1.5"/>
        ${[20, 40, 60].map(m => `<circle cx="${CX}" cy="${CY}" r="${(m * K).toFixed(1)}" fill="none" stroke="rgba(255,255,255,.08)" stroke-dasharray="3 6"/>`).join('')}
        ${[[0, 'BOWLER'], [90, 'OFF'], [180, 'BEHIND'], [-90, 'LEG']].map(([a, t]) => {
          const [x, y] = polar(CX, CY, a, R + 18);
          return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="10" letter-spacing="2" fill="rgba(255,255,255,.4)">${t}</text>`;
        }).join('')}
        <rect x="${CX - 7}" y="${CY - 50}" width="14" height="56" rx="3" fill="rgba(214,190,130,.22)"/>
        <path class="dial-path" fill="none" stroke="#c8f169" stroke-width="3" stroke-linecap="round"/>
        <circle class="dial-ball" r="9" fill="#c4261b" stroke="#c8f169" stroke-width="2.5"/>
        <circle cx="${CX}" cy="${CY}" r="6" fill="#eef3ea" stroke="#111a16" stroke-width="2"/>
      </svg>
      <p class="dial-hint">Drag anywhere on the dial. Angle sets the direction, distance from the centre sets the carry.</p>
    </div>
    <div class="card readout">
      <p class="rd-side" data-rd="side"></p>
      <h3 class="rd-name" data-rd="name" aria-live="polite"></h3>
      <p class="rd-text" data-rd="text"></p>
      <div class="rd-ctl">
        <label><span>Direction</span><input type="range" min="-180" max="180" step="1" data-rd-in="angle" aria-label="Direction in degrees"><output data-rd="angle"></output></label>
        <label><span>Carry</span><input type="range" min="4" max="${MAX_CARRY_M}" step="1" data-rd-in="carry" aria-label="Carry in metres"><output data-rd="carry"></output></label>
      </div>
      <p class="rd-k">Names people use for parts of the circle</p>
      <div class="chips">${NAMES.map(([n, a, c]) => `<button type="button" class="chip" data-name="${n}" data-a="${a}" data-c="${c}" aria-pressed="false">${n}</button>`).join('')}</div>
    </div>`;

  const q = (sel) => root.querySelector(sel);
  const svg = q('.dial'), path = q('.dial-path'), ball = q('.dial-ball');
  const out = { side: q('[data-rd="side"]'), name: q('[data-rd="name"]'), text: q('[data-rd="text"]'), angle: q('[data-rd="angle"]'), carry: q('[data-rd="carry"]') };
  const inAngle = q('[data-rd-in="angle"]'), inCarry = q('[data-rd-in="carry"]');
  const chips = [...root.querySelectorAll('.chip')];
  let angle = 25, carry = 48, drag = false;

  function set(a, c) {
    angle = Math.round(Math.max(-180, Math.min(180, a)));
    carry = Math.round(Math.max(4, Math.min(MAX_CARRY_M, c)));
    const r = carry * K;
    const [ex, ey] = polar(CX, CY, angle, r);
    const [mx, my] = polar(CX, CY, angle * 0.5, r * 0.55);
    path.setAttribute('d', `M${CX} ${CY} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
    ball.setAttribute('cx', ex.toFixed(1)); ball.setAttribute('cy', ey.toFixed(1));

    const shot = shotFor(angle, carry);
    const side = sideOf(angle);
    out.side.textContent = side === shot.group ? side : `${side} · ${shot.group}`;
    out.name.textContent = shot.name;
    out.text.textContent = `${BLURB[shot.group]} Carry about ${carry} m.`;
    out.angle.textContent = `${angle}°`; out.carry.textContent = `${carry} m`;
    inAngle.value = angle; inCarry.value = carry;
    chips.forEach(ch => ch.setAttribute('aria-pressed', ch.dataset.name === shot.name ? 'true' : 'false'));
  }

  function fromPointer(e) {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 400 - CX;
    const y = (e.clientY - r.top) / r.height * 400 - CY;
    set(Math.atan2(x, -y) * 180 / Math.PI, Math.hypot(x, y) / K);
  }
  svg.addEventListener('pointerdown', (e) => { drag = true; svg.setPointerCapture(e.pointerId); fromPointer(e); });
  svg.addEventListener('pointermove', (e) => { if (drag) fromPointer(e); });
  const endDrag = () => { drag = false; };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  inAngle.addEventListener('input', (e) => set(+e.target.value, carry));
  inCarry.addEventListener('input', (e) => set(angle, +e.target.value));
  chips.forEach(ch => ch.addEventListener('click', () => set(+ch.dataset.a, +ch.dataset.c)));

  set(angle, carry);
}
