// A quiet interface: it gets out of the way of the picture and comes back when touched.
const $ = (id) => document.getElementById(id);
const MODES = [
  ['film', 'Film'], ['tour', 'Director'], ['free', 'Free flight'], ['whale', 'Follow whale'], ['eye', 'Meet her eye'],
  ['coast', 'Shore'], ['city', 'City'], ['aerial', 'Aerial'], ['under', 'Reef'], ['deep', 'The deep'], ['sub', 'Submersible'],
];
const HINT = {
  free: ['Drag to look. Left thumb to fly.', 'Drag to look. WASD to fly, Q and E to sink and rise, Shift for speed.'],
  under: ['Drag to look. Left thumb to swim.', 'Drag to look. WASD to swim, Q and E to sink and rise.'],
  deep: ['Drag to look. Left thumb to swim.', 'Drag to look. WASD to swim, Q and E to sink and rise.'],
  sub: ['Steer by dragging. Left thumb for thrust.', 'Drag to steer, WASD for thrust, Q and E for ballast.'],
  whale: ['Drag to circle her. Pinch to close in.', 'Drag to circle her. Scroll to close in.'],
  eye: ['Drag gently to look around the eye.', 'Drag gently to look around the eye. Scroll to approach.'],
  coast: ['Drag to turn the shore. Pinch to zoom.', 'Drag to turn the shore. Scroll to zoom.'],
  city: ['Drag to circle the city. Pinch to zoom.', 'Drag to circle the city. Scroll to zoom.'],
  aerial: ['Drag to circle the coast. Pinch to zoom.', 'Drag to circle the coast. Scroll to zoom.'],
};

export function createUI(h) {
  const root = $('ui'), touch = matchMedia('(pointer:coarse)').matches;
  document.body.classList.toggle('touch', touch);
  const dock = $('dock');
  for (const [id, label] of MODES) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.mode = id; b.textContent = label;
    b.addEventListener('click', () => { h.mode(id); poke(); });
    dock.appendChild(b);
  }
  const ticks = $('ticks');
  const spans = [9, 8.5, 7.5, 6.5, 5, 8.5, 6.5, 10.5];
  spans.forEach((s, i) => {
    const b = document.createElement('button'); b.style.flexGrow = s; b.setAttribute('aria-label', `Shot ${i + 1}`); b.innerHTML = '<i></i>';
    b.addEventListener('click', () => { h.shot(i); poke(); });
    ticks.appendChild(b);
  });
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on('beginFilm', 'click', () => { leaveStart(); h.begin('film'); });
  on('beginExplore', 'click', () => { leaveStart(); h.begin('explore'); });
  on('breach', 'click', () => { h.breach(); poke(); });
  on('endExplore', 'click', () => { h.mode('free'); });
  on('endReplay', 'click', () => h.replay());
  on('endBreach', 'click', () => h.breach());
  on('exploreNow', 'click', () => { h.mode('free'); poke(); });
  on('pauseBtn', 'click', () => { h.pause(); poke(); });
  on('muteBtn', 'click', () => { h.mute(); poke(); });
  on('photoBtn', 'click', () => h.photo());
  on('hideBtn', 'click', () => h.hud());
  on('fullBtn', 'click', () => h.fullscreen());
  on('setBtn', 'click', () => { $('panel').hidden = !$('panel').hidden; poke(); });
  on('volume', 'input', (e) => { h.volume(+e.target.value / 100); poke(); });
  on('qualitySel', 'change', (e) => h.quality(e.target.value));
  on('recordBtn', 'click', () => { $('panel').hidden = true; leaveStart(); h.record(); });
  on('saveClip', 'click', () => { h.saveClip(); poke(); });
  for (const [id, v] of [['upBtn', 1], ['downBtn', -1]]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); h.lift(v); try { b.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => h.lift(0));
  }
  let wake = 0, hidden = false, started = false;
  function poke() { wake = performance.now() + 4200; root.classList.add('awake'); }
  // the settings stay open until dismissed: by the button again, or a touch on the world
  setInterval(() => { if (performance.now() > wake && $('panel').hidden) root.classList.remove('awake'); }, 500);
  document.getElementById('view').addEventListener('pointerdown', () => { $('panel').hidden = true; });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') poke(); });
  function leaveStart() { started = true; $('start').classList.add('gone'); setTimeout(() => ($('start').hidden = true), 900); root.classList.add('live'); poke(); }

  const cache = {};
  const memo = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };
  let capTimer = 0, toastTimer = 0, hintTimer = 0;
  const sonar = $('sonar'), sg = sonar.getContext('2d');

  return {
    progress(label, f) { $('loadLabel').textContent = label; $('loadBar').style.transform = `scaleX(${f})`; },
    ready() { $('loader').classList.add('gone'); setTimeout(() => ($('loader').hidden = true), 900); $('start').hidden = false; },
    testMode() { $('loader').hidden = true; $('start').hidden = true; root.classList.add('live'); },
    fail(m) { $('loader').hidden = true; const f = $('fail'); f.hidden = false; f.textContent = m; },
    quality(n) { $('qualitySel').value = n; },
    mode(n) {
      if (n !== 'tour' && n !== 'film') { clearTimeout(capTimer); $('caption').classList.remove('show'); }
      for (const c of dock.children) c.classList.toggle('on', c.dataset.mode === n);
      const el = dock.querySelector('.on'); if (el) dock.scrollTo({ left: el.offsetLeft - dock.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
      if (HINT[n]) { const t = $('hint'); t.textContent = HINT[n][touch ? 0 : 1]; t.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => t.classList.remove('show'), 5200); } else $('hint').classList.remove('show');
      poke();
    },
    hint(v) { if (!v) { clearTimeout(hintTimer); $('hint').classList.remove('show'); } },
    caption(name, line) {
      const c = $('caption'); c.classList.remove('show'); clearTimeout(capTimer);
      if (!name && !line) return;
      $('capName').textContent = name; $('capLine').textContent = line;
      requestAnimationFrame(() => c.classList.add('show'));
      capTimer = setTimeout(() => c.classList.remove('show'), 3600);
    },
    film(active, u, idx) {
      memo('film', active, (v) => root.classList.toggle('filming', v));
      if (!active) return;
      memo('idx', idx, () => { [...ticks.children].forEach((b, i) => { b.classList.toggle('done', i < idx); b.classList.toggle('now', i === idx); }); });
      const S = [0, 9, 17.5, 25, 31.5, 36.5, 45, 51.5, 62];
      const t = u * 62, k = Math.max(0, Math.min(1, (t - S[idx]) / (S[idx + 1] - S[idx])));
      ticks.children[idx].firstChild.style.transform = `scaleX(${k})`;
    },
    titleCard(v) { memo('title', v, () => $('title').classList.toggle('show', v)); },
    endCard(v) { memo('end', v, () => { const e = $('end'); e.classList.toggle('show', v); e.inert = !v; root.classList.toggle('ended', v); if (v) { clearTimeout(capTimer); $('caption').classList.remove('show'); } }); },
    sub(v, depth, heading, contacts) {
      memo('sub', v, () => ($('subhud').hidden = !v));
      if (!v) return;
      $('depth').textContent = depth.toFixed(1);
      $('heading').textContent = String(Math.round((heading * 180 / Math.PI + 360) % 360)).padStart(3, '0');
      const W = sonar.width, c = W / 2, now = performance.now() / 1000, sweep = (now * 1.5) % (Math.PI * 2);
      sg.clearRect(0, 0, W, W); sg.lineWidth = 1.2; sg.strokeStyle = 'rgba(120,240,255,.28)';
      for (const r of [0.32, 0.63, 0.95]) { sg.beginPath(); sg.arc(c, c, c * r, 0, 7); sg.stroke(); }
      const grad = sg.createLinearGradient(c, c, c + Math.cos(sweep) * c, c + Math.sin(sweep) * c); grad.addColorStop(0, 'rgba(120,240,255,.1)'); grad.addColorStop(1, 'rgba(120,240,255,.75)');
      sg.strokeStyle = grad; sg.beginPath(); sg.moveTo(c, c); sg.lineTo(c + Math.cos(sweep) * c * 0.95, c + Math.sin(sweep) * c * 0.95); sg.stroke();
      for (const [x, z, s] of contacts) {
        const d = Math.hypot(x, z); if (d > 260) continue;
        const a = Math.atan2(x, -z) - heading - Math.PI / 2, rr = (d / 260) * c * 0.95;
        const age = ((sweep - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        sg.fillStyle = s > 0.9 ? `rgba(255,120,200,${1 - age / 8})` : `rgba(150,250,255,${0.9 - age / 8})`;
        sg.beginPath(); sg.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 1.6 + s * 6, 0, 7); sg.fill();
      }
    },
    flying(v) { memo('fly', v, () => root.classList.toggle('flying', v)); },
    cinema(v) { memo('cinema', v, () => root.classList.toggle('cinema', v)); },
    paused(v) { $('pauseBtn').classList.toggle('on', v); $('pauseBtn').setAttribute('aria-pressed', v); },
    muted(v) { $('muteBtn').classList.toggle('off', v); },
    hidden(v) { hidden = v; root.classList.toggle('hidden', v); $('panel').hidden = true; if (v) this.toast('Tap or press H to bring the interface back'); },
    isHidden: () => hidden,
    recording(v) { root.classList.toggle('recording', v); },
    clipReady(v) { $('saveClip').hidden = !v; },
    toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); },
    poke() { if (hidden) { h.hud(); return; } if (started) poke(); },
  };
}
