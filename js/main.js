import { renderShotBook } from './shots.js';
import { initDashboard } from './dashboard.js';

document.getElementById('yr').textContent = new Date().getFullYear();

// nav background after the hero
const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('solid', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

renderShotBook(document.getElementById('shotGrid'));
initDashboard();

// scroll reveals (after the shot cards exist)
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

// the 3D hero loads on its own so a WebGL problem can't take the rest of the page down
import('./hero.js').then((m) => m.initHero()).catch((err) => {
  console.warn('Hero failed to start', err);
  const f = document.getElementById('stageFallback'); if (f) f.hidden = false;
  const h = document.getElementById('stageHint'); if (h) h.hidden = true;
});

// sign-up isn't wired to a backend yet
const joinBtn = document.getElementById('joinBtn');
joinBtn.addEventListener('click', (e) => {
  e.preventDefault();
  joinBtn.textContent = 'List opens soon';
  joinBtn.setAttribute('aria-disabled', 'true');
});
