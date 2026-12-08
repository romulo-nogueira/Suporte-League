/* Efeitos de comemoração da área do atendente: confete em canvas e números que contam.
 * Quem usa "reduzir movimento" no sistema não vê confete nem contagem (tudo aparece parado). */
(function () {
  'use strict';
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CORES = ['#F5B700', '#1F6FEB', '#E5484D', '#30A46C', '#8E4EC6', '#FF8A00', '#12A594', '#E93D82'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  let canvas = null, ctx = null, parts = [], raf = 0;

  function confete(qtd = 160) {
    if (reduz) return;
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'confete'; canvas.setAttribute('aria-hidden', 'true');
      document.body.append(canvas); ctx = canvas.getContext('2d');
    }
    canvas.width = innerWidth; canvas.height = innerHeight;
    const W = canvas.width, H = canvas.height;
    for (let i = 0; i < qtd; i++) {
      const canhao = i % 3 === 0, lado = Math.random() < 0.5 ? 0 : 1;
      parts.push(Object.assign(canhao
        ? { x: lado ? W - 10 : 10, y: H + 10, vx: (lado ? -1 : 1) * rnd(3, 10), vy: -rnd(13, 22), g: 0.28 }
        : { x: rnd(0, W), y: -rnd(10, H * 0.5), vx: rnd(-2, 2), vy: rnd(1.5, 4.5), g: 0.05 },
      { w: rnd(6, 12), h: rnd(4, 8), rot: rnd(0, 6.28), vr: rnd(-0.25, 0.25), cor: CORES[(Math.random() * CORES.length) | 0], t: 0 }));
    }
    if (!raf) raf = requestAnimationFrame(passo);
  }
  function passo() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    parts = parts.filter(p => p.y < canvas.height + 30 && p.t < 400);
    for (const p of parts) {
      p.t++; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.992; p.rot += p.vr;
      ctx.save(); ctx.globalAlpha = Math.min(1, (400 - p.t) / 80); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.cor; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    raf = parts.length ? requestAnimationFrame(passo) : 0;
    if (!raf) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  /** Elemento <span> que conta de 0 até `ate`; `fmt` formata o número. */
  function contador(ate, fmt, atrasoMs = 0) {
    const el = document.createElement('span');
    el.textContent = fmt(reduz ? ate : 0);
    if (!reduz) setTimeout(() => {
      const t0 = performance.now();
      const f = t => { const k = Math.min(1, (t - t0) / 1200); el.textContent = fmt(ate * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }, atrasoMs);
    return el;
  }

  window.Festa = { confete, contador, reduz };
})();
