// Hero point cloud: a free match photo resampled to a 200 x 150 grid, raised by brightness and seen at an angle.
// Lime points are the 24 people YOLO11m (imgsz 1280, conf 0.25) found in that photo. Data: img/cloud-data.js.
(function () {
  const D = window.CLOUD;
  const stage = document.querySelector('[data-cloud]');
  if (!D || !stage) return;
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const btn = document.querySelector('[data-cloud-pause]');
  const calls = [...stage.querySelectorAll('[data-callout]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // colours come from the theme tokens
  const probe = document.createElement('span');
  probe.style.display = 'none';
  stage.appendChild(probe);
  const col = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
  const STEPS = 14;
  const ramp = Array.from({ length: STEPS }, (_, i) =>
    col(`color-mix(in oklab, var(--point-hi) ${Math.round((i / (STEPS - 1)) * 100)}%, var(--point-lo))`));
  const LIME = col('var(--color-accent)');
  const PAPER = col('var(--color-paper)');
  const RULE = col('var(--color-rule-2)');
  probe.remove();

  // points
  const raw = atob(D.lum);
  const N = D.cols * D.rows;
  const U = new Float32Array(N), V = new Float32Array(N), L = new Float32Array(N), F = new Uint8Array(N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0, i = 0; r < D.rows; r++) {
    for (let c = 0; c < D.cols; c++, i++) {
      const u = (c + rnd()) / D.cols, v = (r + rnd()) / D.rows;
      U[i] = u; V[i] = v; L[i] = raw.charCodeAt(i) / 255;
      for (const b of D.boxes) if (u >= b[0] && u <= b[2] && v >= b[1] && v <= b[3]) { F[i] = 1; break; }
    }
  }
  const best = D.boxes.reduce((a, b) => (b[4] > a[4] ? b : a));

  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  };

  const TILT = 0.82, F0 = 2.4;
  function project(u, v, z, yaw, out) {
    const x = u - 0.5, y = (v - 0.5) * 0.75;
    const xr = x * Math.cos(yaw) - y * Math.sin(yaw);
    const yr = x * Math.sin(yaw) + y * Math.cos(yaw);
    const sy = yr * Math.cos(TILT) - z * Math.sin(TILT);
    const d = yr * Math.sin(TILT) + z * Math.cos(TILT);
    const s = F0 / (F0 + d);
    const k = W * 1.22;
    out[0] = W / 2 + xr * s * k; out[1] = H * 0.56 + sy * s * k; out[2] = s;
  }

  const P = [0, 0, 0];
  const buckets = Array.from({ length: STEPS }, () => []);
  function draw(t) {
    const yaw = Math.sin((t / 120000) * Math.PI * 2) * 0.16;
    const sweep = ((t % 7000) / 7000) * 1.4 - 0.2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    for (const b of buckets) b.length = 0;
    const lime = [];
    for (let i = 0; i < N; i++) {
      const z = L[i] * 0.07;
      project(U[i], V[i], z, yaw, P);
      const edge = Math.min(U[i], 1 - U[i], V[i], 1 - V[i]);
      const fade = Math.min(1, edge / 0.08);
      if (fade <= 0.05) continue;
      const lift = Math.max(0, 1 - Math.abs(U[i] - sweep) / 0.035);
      const size = (0.6 + L[i] * 1.3) * P[2] * fade;
      if (F[i]) { lime.push(P[0], P[1], size + 0.3); continue; }
      const lvl = Math.min(STEPS - 1, Math.floor((L[i] * 0.85 + lift * 0.6) * fade * (STEPS - 1)));
      buckets[lvl].push(P[0], P[1], size);
    }
    buckets.forEach((b, lvl) => {
      if (!b.length) return;
      ctx.fillStyle = ramp[lvl]; ctx.beginPath();
      for (let j = 0; j < b.length; j += 3) ctx.rect(b[j], b[j + 1], b[j + 2], b[j + 2]);
      ctx.fill();
    });
    ctx.fillStyle = LIME; ctx.beginPath();
    for (let j = 0; j < lime.length; j += 3) ctx.rect(lime[j], lime[j + 1], lime[j + 2], lime[j + 2]);
    ctx.fill();

    // one leader: the most confident detection
    project((best[0] + best[2]) / 2, best[1], 0.07, yaw, P);
    const px = P[0], py = P[1];
    const c = calls[0];
    if (c) {
      const lx = Math.min(W - 150, px + 48), ly = Math.max(12, py - 72);
      ctx.strokeStyle = RULE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(lx, ly + 24); ctx.stroke();
      ctx.fillStyle = LIME; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      c.style.transform = `translate(${lx}px, ${ly}px)`;
    }
  }

  let running = !reduce.matches, visible = true, raf = 0, t0 = performance.now(), held = 3500;
  const loop = (now) => { draw(now - t0); raf = running && visible ? requestAnimationFrame(loop) : 0; };
  const start = () => { if (!raf && running && visible) { t0 = performance.now() - held; raf = requestAnimationFrame(loop); } };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; held = performance.now() - t0; };
  const still = () => { draw(held); };

  resize(); still(); start();
  addEventListener('resize', () => { resize(); if (!raf) still(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(stage);
  reduce.addEventListener('change', () => { running = !reduce.matches; running ? start() : (stop(), still()); sync(); });
  function sync() { if (btn) { btn.textContent = running ? (btn.dataset.pause || 'Pauzeer') : (btn.dataset.play || 'Speel af'); btn.setAttribute('aria-pressed', String(!running)); } }
  if (btn) btn.addEventListener('click', () => { running = !running; running ? start() : stop(); sync(); });
  sync();
  stage.classList.add('is-live');
})();
