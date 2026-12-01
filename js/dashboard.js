// Arena dashboard: a simulated practice session. All numbers are generated here, in the browser.
import { GROUPS, BOUNDARY_M, polar, shotFor, sideOf } from './shots.js';

const QUAL = {
  Middled: { color: 'var(--q-middled)', hex: '#199e70' },
  Good:    { color: 'var(--q-good)',    hex: '#3987e5' },
  Edge:    { color: 'var(--q-edge)',    hex: '#d95926' },
};
const MAX_BALLS = 90;        // then the session starts over
const WHEEL_KEEP = 26;       // older shots drop off the wheel
const SPEED_WINDOW = 30;
const PREFILL = 14;
const BIN_EDGES = [-60, -45, -30, -15, 0, 15, 30, 45, 60];   // timing bins, early to late

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function initDashboard() {
  const dash = $('dash');
  const tip = $('tip');
  let rnd = mulberry32(2026);
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 0.577;     // ~N(0,1)

  // ---------- model ----------
  let balls = [];
  // Shots are not a fixed list. Each ball gets a direction and a carry; the name comes from those.
  function makeBall(n) {
    const miss = rnd() < 0.14;
    const qr = rnd();
    const quality = miss ? null : qr < 0.52 ? 'Middled' : qr < 0.86 ? 'Good' : 'Edge';
    const sd = quality === 'Middled' ? 16 : quality === 'Good' ? 24 : 32;
    const timing = miss ? (rnd() < 0.5 ? -1 : 1) * (46 + rnd() * 26) : clamp(gauss() * sd, -59, 59);
    const speed = Math.round(miss ? lerp(70, 105, rnd()) : lerp(90, 124, rnd()) * (quality === 'Edge' ? 0.88 : 1));
    let dist = 0, angle = 0, runs = 0, shot = null;
    if (!miss) {
      // most balls go in front of the wicket; some go behind the batter
      angle = rnd() < 0.85 ? gauss() * 55 : (rnd() < 0.5 ? -1 : 1) * (120 + rnd() * 50);
      angle = clamp(angle, -180, 180);
      // power and angle both matter: a middled shot carries far, an edge barely travels
      const f = quality === 'Middled' ? 1 : quality === 'Good' ? 0.8 : 0.4;
      dist = Math.round(lerp(8, 70, Math.pow(rnd(), 0.8)) * f * 10) / 10;
      if (quality === 'Edge') angle += (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 16);
      shot = shotFor(angle, dist);
      // the game's own bands: 10 / 25 / 40 m, then the rope at 68 m
      runs = dist < 10 ? 0 : dist < 25 ? 1 : dist < 40 ? 2 : 3;
      if (dist >= BOUNDARY_M) runs = 4;
      if (dist >= BOUNDARY_M && Math.abs(angle) < 35 && rnd() < 0.5) runs = 6;
    }
    return { n, over: Math.floor((n - 1) / 6) + 1, inOver: ((n - 1) % 6) + 1, shot, miss, quality, timing, speed, dist, angle, runs };
  }

  // ---------- KPI ----------
  const kRuns = $('kRuns'), kRunsS = $('kRunsS'), kSR = $('kSR'), kMid = $('kMid'), kLong = $('kLong');
  const bump = (el) => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };
  let last = { runs: -1, long: -1 };
  function renderKpis() {
    const n = balls.length;
    const runs = balls.reduce((a, b) => a + b.runs, 0);
    const hit = balls.filter(b => !b.miss);
    const mid = hit.filter(b => b.quality === 'Middled').length;
    const longest = hit.reduce((m, b) => Math.max(m, b.dist), 0);
    kRuns.textContent = runs; kRunsS.textContent = `off ${n} ball${n === 1 ? '' : 's'}`;
    kSR.textContent = n ? Math.round(runs / n * 100) : '—';
    kMid.textContent = hit.length ? Math.round(mid / hit.length * 100) + '%' : '—';
    kLong.textContent = longest ? longest.toFixed(0) : '—';
    if (runs !== last.runs && n > PREFILL) bump(kRuns);
    if (Math.round(longest) !== last.long && n > PREFILL && longest) bump(kLong);
    last = { runs, long: Math.round(longest) };
  }

  // ---------- wagon wheel ----------
  const wheel = $('wheel');
  const CX = 200, CY = 200, K = 180 / BOUNDARY_M;
  (function wheelStatic() {
    const defs = svgEl('defs');
    const g = svgEl('g');
    g.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 180, fill: '#0f1a14', stroke: 'rgba(255,255,255,.28)', 'stroke-width': 1.5 }));
    [[27, '30 yd'], [45, '']].forEach(([m]) => g.appendChild(svgEl('circle', { cx: CX, cy: CY, r: m * K, fill: 'none', stroke: 'rgba(255,255,255,.09)', 'stroke-dasharray': '3 6' })));
    g.appendChild(svgEl('rect', { x: CX - 7, y: CY - 50, width: 14, height: 56, rx: 3, fill: 'rgba(214,190,130,.22)' }));
    [['BOWLER', CX, 20, 'middle'], ['OFF', 388, CY + 4, 'end'], ['LEG', 12, CY + 4, 'start']].forEach(([t, x, y, a]) => {
      const el = svgEl('text', { x, y, 'text-anchor': a, 'font-size': 10, 'letter-spacing': 2, fill: 'rgba(255,255,255,.38)' }); el.textContent = t; g.appendChild(el);
    });
    const ropeLabel = svgEl('text', { x: CX, y: 396, 'text-anchor': 'middle', 'font-size': 10, 'letter-spacing': 2, fill: 'rgba(255,255,255,.28)' }); ropeLabel.textContent = 'BOUNDARY'; g.appendChild(ropeLabel);
    wheel.append(defs, g);
  })();
  const shotLayer = svgEl('g'); wheel.appendChild(shotLayer);
  svgEl('circle'); wheel.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 5, fill: '#eef3ea', stroke: '#111a16', 'stroke-width': 2 }));

  function addWheelShot(b, animate) {
    if (b.miss) return;
    const r = Math.min(b.dist, BOUNDARY_M) * K;
    const [ex, ey] = polar(CX, CY, b.angle, r);
    const [mx, my] = polar(CX, CY, b.angle * 0.5, r * 0.52);
    const bend = (b.angle < 0 ? -1 : 1) * Math.min(14, r * 0.07);
    const d = `M${CX} ${CY - 6} Q ${(mx + bend).toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    const len = Math.ceil(r * 1.15);
    const q = QUAL[b.quality];
    const grp = svgEl('g'); grp.dataset.n = b.n;
    const path = svgEl('path', { d, fill: 'none', stroke: q.color, 'stroke-width': 2.5, class: 'wl', style: `--len:${len}` });
    if (!animate) path.style.animation = 'none', path.style.strokeDashoffset = 0;
    const dot = svgEl('circle', { cx: ex, cy: ey, r: b.runs >= 3 ? 6 : 4.5, fill: q.color, stroke: '#111a16', 'stroke-width': 2, class: animate ? 'wl-tip' : '' });
    const hit = svgEl('path', { d, class: 'wl-hit', fill: 'none' });
    grp.append(path, dot, hit);
    if (b.runs >= 3) {
      const [lx, ly] = polar(CX, CY, b.angle, r + 15);
      const t = svgEl('text', { x: lx, y: ly + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#eef3ea', class: animate ? 'wl-tip' : '' });
      t.textContent = b.runs; grp.append(t);
    }
    grp.addEventListener('pointerenter', (e) => showTip(e, ballTip(b)));
    grp.addEventListener('pointermove', moveTip);
    grp.addEventListener('pointerleave', hideTip);
    shotLayer.appendChild(grp);
    // fade older shots
    const all = [...shotLayer.children];
    all.forEach((el, i) => { const age = all.length - 1 - i; el.style.opacity = age > WHEEL_KEEP ? 0 : Math.max(0.28, 1 - age * 0.045); });
    while (shotLayer.children.length > WHEEL_KEEP + 4) shotLayer.removeChild(shotLayer.firstChild);
  }
  $('wheelLegend').innerHTML = Object.entries({ Middled: 'Middled', Good: 'Good contact', Edge: 'Edge' })
    .map(([k, t]) => `<li><i style="background:${QUAL[k].color}"></i>${t}</li>`).join('');

  // ---------- shot mix (persistent DOM, widths animate) ----------
  const mixEl = $('mix');
  const mixRows = GROUPS.map((g) => {
    const row = document.createElement('div'); row.className = 'mix-row'; row.setAttribute('role', 'listitem');
    row.innerHTML = `<span>${g}</span><span class="bar"><b style="width:0"></b></span><output>0</output>`;
    row.addEventListener('pointerenter', (e) => showTip(e, mixTip(g)));
    row.addEventListener('pointermove', moveTip); row.addEventListener('pointerleave', hideTip);
    mixEl.appendChild(row); return { g, bar: row.querySelector('b'), out: row.querySelector('output') };
  });
  function groupHits(g) { return balls.filter(b => !b.miss && b.shot.group === g); }
  function mixTip(g) {
    const hits = groupHits(g);
    const avg = hits.length ? (hits.reduce((a, b) => a + b.dist, 0) / hits.length).toFixed(0) : '—';
    return `<b>${g}</b>${hits.length} played · avg ${avg} m`;
  }
  function renderMix() {
    const counts = GROUPS.map(g => groupHits(g).length);
    const max = Math.max(1, ...counts);
    mixRows.forEach((m, i) => { m.bar.style.width = (counts[i] / max * 100) + '%'; m.out.textContent = counts[i]; });
  }

  // ---------- timing histogram ----------
  const histEl = $('hist');
  const histCols = [];
  for (let i = 0; i < BIN_EDGES.length - 1; i++) {
    const col = document.createElement('div'); col.className = 'col'; col.innerHTML = '<b style="height:0"></b>';
    col.addEventListener('pointerenter', (e) => showTip(e, histTip(i))); col.addEventListener('pointermove', moveTip); col.addEventListener('pointerleave', hideTip);
    histEl.appendChild(col); histCols.push(col.firstChild);
  }
  const histAxis = document.createElement('div'); histAxis.className = 'hist-ax'; histAxis.innerHTML = '<span>Early</span><span>Perfect</span><span>Late</span>';
  histEl.after(histAxis);
  const binOf = (t) => clamp(Math.floor((t + 60) / 15), 0, BIN_EDGES.length - 2);
  const binName = (i) => i < 3 ? 'Early' : i > 4 ? 'Late' : 'Right on time';
  function histCounts() { const c = new Array(BIN_EDGES.length - 1).fill(0); balls.forEach(b => c[binOf(b.timing)]++); return c; }
  function histTip(i) { const c = histCounts()[i]; return `<b>${binName(i)}</b>${c} ball${c === 1 ? '' : 's'}`; }
  function renderHist() {
    const c = histCounts(), max = Math.max(1, ...c);
    histCols.forEach((el, i) => { el.style.height = (c[i] / max * 100) + '%'; });
  }

  // ---------- bat-speed line ----------
  const lineEl = $('line');
  const H = 210, PADL = 44, PADR = 12, PADT = 14, PADB = 28;
  let lineW = 0;
  function renderLine() {
    const w = lineEl.clientWidth; if (!w) return; lineW = w;
    const data = balls.slice(-SPEED_WINDOW);
    const note = $('speedNote');
    if (data.length < 2) { lineEl.innerHTML = ''; note.textContent = ''; return; }
    const lo = 60, hi = 140;
    const x = (i) => PADL + (i / (SPEED_WINDOW - 1)) * (w - PADL - PADR) + (SPEED_WINDOW - data.length) * 0 ;
    const xs = (i) => PADL + ((i + (SPEED_WINDOW - data.length)) / (SPEED_WINDOW - 1)) * (w - PADL - PADR);
    const y = (v) => PADT + (1 - (v - lo) / (hi - lo)) * (H - PADT - PADB);
    const pts = data.map((b, i) => [xs(i), y(b.speed)]);
    const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = path + ` L${pts[pts.length - 1][0].toFixed(1)} ${H - PADB} L${pts[0][0].toFixed(1)} ${H - PADB} Z`;
    const grid = [60, 90, 120].map(v => `<line x1="${PADL}" x2="${w - PADR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/><text x="${PADL - 10}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#898781">${v}</text>`).join('');
    const lastP = pts[pts.length - 1];
    const best = data.reduce((m, b, i) => b.speed > data[m].speed ? i : m, 0);
    lineEl.innerHTML = `
      <svg viewBox="0 0 ${w} ${H}" height="${H}" role="img" aria-label="Bat speed over the last ${data.length} balls">
        <defs><linearGradient id="lgA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3987e5" stop-opacity=".28"/><stop offset="1" stop-color="#3987e5" stop-opacity="0"/></linearGradient></defs>
        ${grid}
        <line x1="${PADL}" x2="${w - PADR}" y1="${H - PADB}" y2="${H - PADB}" stroke="var(--axis)"/>
        <text x="${PADL}" y="${H - 8}" font-size="12" fill="#898781">Earlier</text>
        <text x="${w - PADR}" y="${H - 8}" text-anchor="end" font-size="12" fill="#898781">Latest ball</text>
        <text x="${PADL - 10}" y="${PADT - 2}" text-anchor="end" font-size="11" fill="#898781">km/h</text>
        <path d="${area}" fill="url(#lgA)"/>
        <path d="${path}" fill="none" stroke="#3987e5" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${lastP[0]}" cy="${lastP[1]}" r="5" fill="#3987e5" stroke="#111a16" stroke-width="2"/>
        <circle cx="${pts[best][0]}" cy="${pts[best][1]}" r="4" fill="none" stroke="#eef3ea" stroke-width="1.5"/>
        <text x="${pts[best][0]}" y="${pts[best][1] - 10}" text-anchor="middle" font-size="12" font-weight="600" fill="#eef3ea">${data[best].speed}</text>
        <g class="xh" style="display:none"><line y1="${PADT}" y2="${H - PADB}" stroke="rgba(255,255,255,.3)"/><circle r="6" fill="#3987e5" stroke="#111a16" stroke-width="2"/></g>
        <rect class="hot" x="${PADL}" y="0" width="${w - PADL - PADR}" height="${H}" fill="transparent"/>
      </svg>`;
    note.textContent = `Best this stretch: ${data[best].speed} km/h`;
    const svg = lineEl.querySelector('svg'), xh = svg.querySelector('.xh'), hot = svg.querySelector('.hot');
    hot.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(); const px = e.clientX - r.left;
      let bi = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.abs(p[0] - px); if (d < bd) { bd = d; bi = i; } });
      xh.style.display = ''; xh.setAttribute('transform', `translate(${pts[bi][0]} 0)`);
      xh.querySelector('circle').setAttribute('cy', pts[bi][1]);
      const b = data[bi];
      showTip(e, `<b>${b.speed} km/h</b>Ball ${b.n} · ${b.miss ? 'missed' : b.shot.name}`);
    });
    hot.addEventListener('pointerleave', () => { xh.style.display = 'none'; hideTip(); });
  }
  new ResizeObserver(() => { if (lineEl.clientWidth !== lineW) renderLine(); }).observe(lineEl);

  // ---------- ticker + table ----------
  const ticker = $('ticker'), tbody = $('tbody');
  function ballChip(b) {
    const c = document.createElement('div');
    c.className = 'ball' + (b.runs === 4 ? ' four' : b.runs === 6 ? ' six' : b.runs === 0 ? ' dot' : '');
    c.textContent = b.runs === 0 ? '•' : b.runs;
    c.setAttribute('aria-label', b.miss ? 'missed' : `${b.runs} run${b.runs === 1 ? '' : 's'}`);
    c.addEventListener('pointerenter', (e) => showTip(e, ballTip(b))); c.addEventListener('pointermove', moveTip); c.addEventListener('pointerleave', hideTip);
    return c;
  }
  let overLabel = document.createElement('span'); overLabel.className = 'over-n';
  function pushTicker(b) {
    if (b.inOver === 1) ticker.replaceChildren();
    overLabel.remove(); ticker.appendChild(ballChip(b));
    overLabel.textContent = `Over ${b.over}`; ticker.appendChild(overLabel);
  }
  function pushRow(b) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${b.over}.${b.inOver}</td><td>${b.miss ? 'Missed' : b.shot.name}</td><td>${b.miss ? '—' : b.quality}</td><td class="r">${b.speed} km/h</td><td class="r">${b.miss ? '—' : b.dist.toFixed(0) + ' m'}</td><td class="r">${b.runs}</td>`;
    tbody.prepend(tr); while (tbody.rows.length > 40) tbody.deleteRow(-1);
  }
  function ballTip(b) {
    if (b.miss) return `<b>Missed</b>Ball ${b.over}.${b.inOver} · ${b.speed} km/h swing`;
    return `<b>${b.shot.name}</b><i style="background:${QUAL[b.quality].color}"></i>${b.quality} · ${sideOf(b.angle)} · ${b.dist.toFixed(0)} m · ${b.runs} run${b.runs === 1 ? '' : 's'}`;
  }

  // ---------- tooltip ----------
  function showTip(e, html) { tip.innerHTML = html; tip.hidden = false; moveTip(e); }
  function moveTip(e) {
    const r = dash.getBoundingClientRect();
    const x = clamp(e.clientX - r.left, 70, r.width - 70);
    tip.style.left = x + 'px'; tip.style.top = (e.clientY - r.top) + 'px';
  }
  function hideTip() { tip.hidden = true; }

  // ---------- session loop ----------
  function addBall(animate) {
    const b = makeBall(balls.length + 1);
    balls.push(b);
    addWheelShot(b, animate); pushTicker(b); pushRow(b);
    renderKpis(); renderMix(); renderHist(); renderLine();
  }
  function reset() {
    rnd = mulberry32(2026 + Math.floor(Math.random() * 1000));
    balls = []; shotLayer.replaceChildren(); ticker.replaceChildren(); tbody.replaceChildren();
    last = { runs: -1, long: -1 };
    for (let i = 0; i < PREFILL; i++) addBall(false);
    renderKpis();
  }

  let playing = true, speed = 1, inView = false, timer = 0, started = false;
  const liveDot = $('liveDot'), btnPlay = $('btnPlay');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function schedule() {
    clearTimeout(timer);
    if (!playing || !inView || reduce) { liveDot.classList.toggle('off', !(playing && inView && !reduce)); return; }
    liveDot.classList.remove('off');
    timer = setTimeout(() => {
      if (balls.length >= MAX_BALLS) reset(); else addBall(true);
      schedule();
    }, 1700 / speed);
  }
  btnPlay.addEventListener('click', () => { playing = !playing; btnPlay.textContent = playing ? 'Pause' : 'Resume'; schedule(); });
  $('btnReset').addEventListener('click', () => { reset(); schedule(); });
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
    speed = +b.dataset.speed; document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); schedule();
  }));
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    if (inView && !started) { started = true; }
    schedule();
  }, { threshold: 0.25 }).observe(dash);
  document.addEventListener('visibilitychange', () => { inView = inView && !document.hidden; schedule(); });

  reset();
  renderLine();
}
