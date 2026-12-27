/* Painel público de ranking (TV / link): só nomes e pontos, com animações de comemoração.
 * Atualiza sozinho a cada minuto (só redesenha, e comemora, quando os dados mudam).
 * Quem usa "reduzir movimento" no sistema vê tudo parado, sem confete. */
(function () {
  'use strict';
  const $ = document.getElementById('rk');
  const token = new URLSearchParams(location.search).get('t');
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nf = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mesNome = m => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
  const dataBR = d => d.split('-').reverse().join('/');

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  function avatar(p, size) {
    const a = p.avatar || {}, ini = p.nome.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
    return h('span', { class: 'av' + (a.boneco ? ' boneco' : ''), style: `--s:${size}px;background:${a.cor || '#2F6FDE'}`, 'aria-hidden': 'true' }, a.boneco && Bonecos.ehBoneco(a.boneco) ? Bonecos.elemento(a.boneco) : ini);
  }

  /* ---------- confete (canvas próprio, sem biblioteca) ---------- */
  let canvas = null, ctx = null, parts = [], raf = 0;
  const CORES = ['#F5B700', '#1F6FEB', '#E5484D', '#30A46C', '#8E4EC6', '#FF8A00', '#12A594', '#E93D82'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function confete(qtd = 160) {
    if (reduz) return;
    if (!canvas) { canvas = h('canvas', { class: 'confete', 'aria-hidden': 'true' }); document.body.append(canvas); ctx = canvas.getContext('2d'); }
    canvas.width = innerWidth; canvas.height = innerHeight;
    const W = canvas.width, H = canvas.height;
    for (let i = 0; i < qtd; i++) {
      const canhao = i % 3 === 0;   // 1/3 sai em jato dos cantos de baixo; o resto cai do alto
      const lado = Math.random() < 0.5 ? 0 : 1;
      parts.push(canhao
        ? { x: lado ? W - 10 : 10, y: H + 10, vx: (lado ? -1 : 1) * rnd(3, 10), vy: -rnd(13, 22), g: 0.28 }
        : { x: rnd(0, W), y: -rnd(10, H * 0.5), vx: rnd(-2, 2), vy: rnd(1.5, 4.5), g: 0.05 },
      );
      Object.assign(parts[parts.length - 1], { w: rnd(6, 12), h: rnd(4, 8), rot: rnd(0, 6.28), vr: rnd(-0.25, 0.25), cor: CORES[(Math.random() * CORES.length) | 0], t: 0 });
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

  /* ---------- números que contam ---------- */
  function contador(ate, atrasoMs, sufixo = '') {
    const el = h('span', { class: 'num' }, nf(reduz ? ate : 0) + sufixo);
    if (!reduz) setTimeout(() => {
      const t0 = performance.now();
      const f = t => { const k = Math.min(1, (t - t0) / 1400); el.textContent = nf(ate * (1 - Math.pow(1 - k, 3))) + sufixo; if (k < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }, atrasoMs);
    return el;
  }

  /* ---------- ambiente: estrelas e confetes emoji subindo devagar ---------- */
  function ambiente() {
    if (reduz || document.querySelector('.ambiente')) return;
    const emojis = ['✨', '⭐', '🎉', '🏆', '🎊', '✨'];
    document.body.append(h('div', { class: 'ambiente', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) =>
      h('span', { style: `left:${rnd(2, 96)}%;font-size:${rnd(16, 34)}px;animation-duration:${rnd(16, 30)}s;animation-delay:-${rnd(0, 30)}s` }, emojis[i % emojis.length]))));
  }

  /* ---------- peças do painel ---------- */
  /** Avatar do pódio inclina com o mouse/dedo (efeito de profundidade). Quem prefere menos movimento não vê. */
  function inclina(el) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const mv = e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; el.style.transform = `perspective(420px) rotateY(${(x * 28).toFixed(1)}deg) rotateX(${(-y * 28).toFixed(1)}deg) scale(1.06)`; };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }
  function podio(top) {
    const ordem = [top[1], top[0], top[2]].filter(Boolean);   // 2º, 1º, 3º (com menos de 3 pessoas o pódio encolhe e fica centralizado)
    const medalha = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const atraso = { 1: 0.9, 2: 0.4, 3: 0 };   // o 3º sobe primeiro; o 1º entra por último, com suspense
    return h('div', { class: 'podio n' + ordem.length }, ordem.map(p => {
      const lugar = Math.min(p.pos, 3), d = atraso[lugar];
      const anel = h('span', { class: 'ring ' + String(p.nivel.nome || '').toLowerCase() + (lugar === 1 ? ' ouro' : ''), style: `--c:${p.nivel.cor}` }, avatar(p, lugar === 1 ? 92 : 72));
      inclina(anel);
      return h('div', { class: 'pdl p' + lugar, style: `--d:${d}s` },
        h('div', { class: 'pdl-topo' },
          lugar === 1 ? '' : h('div', { class: 'pdl-medalha', 'aria-hidden': 'true' }, medalha[lugar]),   // o 1º usa a coroa no lugar da medalha
          lugar === 1 ? h('div', { class: 'av-wrap' }, h('div', { class: 'coroa', 'aria-hidden': 'true' }, '👑'), h('i', { class: 'fag f1' }, '✨'), h('i', { class: 'fag f2' }, '✨'), h('i', { class: 'fag f3' }, '⭐'), anel) : anel,
          h('div', { class: 'pdl-nome' }, p.nome),
          h('div', { class: 'pdl-pts' }, contador(p.pontos, (d + 0.5) * 1000), h('small', {}, ' pts'))),
        h('div', { class: 'pdl-base' }, p.pos + 'º'));
    }));
  }

  /* Uma missão = um "tile": ícone, título, descrição, selo com o bônus e etiquetas de prazo/situação. */
  const tile = (cls, ico, tit, desc, bonus, meta, barra) => h('div', { class: 'ms ' + cls },
    h('div', { class: 'ms-ico' }, ico), h('div', { class: 'ms-tit' }, tit), h('div', { class: 'ms-bonus' }, '+' + bonus, h('small', {}, 'pts')),
    desc ? h('div', { class: 'ms-desc' }, desc) : '', barra || '',
    h('div', { class: 'ms-meta' }, ...meta));
  const chip = (txt, tipo) => h('span', { class: 'ms-chip' + (tipo ? ' ' + tipo : '') }, txt);

  function tileExtra(x) {
    const hj = new Date().toLocaleDateString('sv-SE'), dias = d => Math.round((Date.parse(d) - Date.parse(hj)) / 864e5);
    const total = Math.max(1, dias(x.fim) - dias(x.inicio) + 1), passou = Math.min(total, Math.max(0, 1 - dias(x.inicio))), faltam = dias(x.fim);
    const periodo = dataBR(x.inicio).slice(0, 5) + ' a ' + dataBR(x.fim).slice(0, 5);
    const aberta = x.status !== 'cumprida' && !x.futura && !x.encerrada;
    const meta = x.status === 'cumprida' ? [chip('✅ Cumprida · +' + x.bonus + ' pts para todos', 'ok'), chip('📅 ' + periodo)]
      : x.futura ? [chip('📅 Começa em ' + dataBR(x.inicio).slice(0, 5)), chip('até ' + dataBR(x.fim).slice(0, 5))]
      : x.encerrada ? [chip('⏳ Prazo encerrado · aguardando resultado', 'alerta'), chip('📅 ' + periodo)]
      : [chip('📅 ' + periodo), chip(faltam <= 0 ? '⏰ Último dia!' : faltam === 1 ? '⏰ Falta 1 dia' : '⏳ Faltam ' + faltam + ' dias', faltam <= 2 ? 'alerta' : '')];
    return tile((x.status === 'cumprida' ? 'cumprida' : ''), x.status === 'cumprida' ? '🏆' : '🎯', x.titulo, x.descricao, nfp(x.bonus), meta,
      aberta ? h('div', { class: 'ms-barra', title: 'Tempo da missão' }, h('span', { style: 'width:' + (passou / total * 100) + '%' })) : '');
  }
  const nfp = n => String(Math.round(n * 10) / 10).replace('.', ',');

  function missaoCard(m) {
    const a = m.atual, pct = a.participantes ? a.bateram / a.participantes * 100 : 0, festa = a.participantes > 0 && a.bateram === a.participantes;
    const periodo = dataBR(a.inicio).slice(0, 5) + ' a ' + dataBR(a.fim).slice(0, 5);
    const ant = m.anterior ? (m.anterior.status === 'cumprida' ? '🎉 Semana passada: missão cumprida! +' + m.anterior.bonus + ' pts para todos' : 'Semana passada: missão não cumprida') : '';
    const auto = tile('auto' + (festa ? ' festa-ok' : ''), festa ? '🎉' : '📊', 'Meta de CSAT da semana', 'Todo o time no alvo de CSAT = +' + a.bonus + ' pts para cada um',
      a.bonus, [chip('📅 Semana ' + periodo), festa ? chip('🎉 Time inteiro no alvo!', 'ok') : chip(a.participantes ? a.bateram + ' de ' + a.participantes + ' no alvo' : 'Aguardando lançamentos')],
      a.participantes ? h('div', { class: 'ms-barra' }, h('span', { style: 'width:' + pct + '%' })) : '');
    return h('div', { class: 'card entra' + (festa ? ' festa' : ''), style: '--e:1.9s' },
      h('h2', {}, (m.extras && m.extras.length ? '🤝 Missões do time' : '🤝 Missão do time')),
      h('div', { class: 'ms-lista' }, auto, ...(m.extras || []).map(tileExtra)),
      ant ? h('p', { class: 'ms-rodape' }, ant) : '');
  }

  /* ---------- esteira com o ranking do dia anterior ----------
   * Os cartões entram pela direita e andam para a esquerda, do 1º ao último. Quando o 1º cruza o centro,
   * ele "explode" em confete (e de novo a cada volta). Com "reduzir movimento": lista parada, sem confete. */
  let esteiraRaf = 0;
  function esteira(o) {
    if (!o || !o.lista.length) return '';
    const itens = o.lista.map((p, i) => h('div', { class: 'esteira-item' + (p.pos === 1 ? ' ouro' : '') },
      h('b', { class: 'pos' }, p.pos === 1 ? '👑' : p.pos + 'º'), avatar(p, 34), h('span', { class: 'nm' }, p.nome), h('b', { class: 'pts' }, nf(p.pontos) + ' pts')));
    return h('div', { class: 'card esteira' + (reduz ? ' estatica' : ''), 'data-primeiro': '1' },
      h('div', { class: 'esteira-tit' }, '🏁 Ranking de ontem', h('span', { class: 'muted' }, ' · ' + dataBR(o.data).slice(0, 5) + ' · pontos do dia')),
      h('div', { class: 'esteira-janela' }, h('div', { class: 'esteira-trilho' }, itens)));
  }
  function iniciaEsteira() {
    cancelAnimationFrame(esteiraRaf);
    const box = $.querySelector('.esteira');
    if (!box || reduz) return;
    const janela = box.querySelector('.esteira-janela'), trilho = box.querySelector('.esteira-trilho'), primeiro = trilho.firstElementChild;
    const VEL = Math.max(60, janela.offsetWidth / 14), PAUSA = 2500;   // px por segundo (atravessa a janela em ~14 s); espera entre uma volta e outra
    let x = 0, ultimo = 0, espera = 0, disparou = false;
    const reinicia = () => { x = janela.offsetWidth; disparou = false; primeiro.classList.remove('explode'); };
    reinicia(); trilho.style.transform = 'translateX(' + x + 'px)';
    const quadro = t => {
      if (!box.isConnected) return;   // a tela foi redesenhada: esta esteira acabou
      const dt = Math.min(0.1, (t - (ultimo || t)) / 1000); ultimo = t;
      if (espera > 0) { espera -= dt * 1000; if (espera <= 0) reinicia(); }
      else {
        x -= VEL * dt;
        if (!disparou && x + primeiro.offsetLeft + primeiro.offsetWidth / 2 <= janela.offsetWidth / 2) { disparou = true; primeiro.classList.add('explode'); confete(150); }
        if (x + trilho.offsetWidth < 0) espera = PAUSA;
      }
      trilho.style.transform = 'translateX(' + x + 'px)';
      esteiraRaf = requestAnimationFrame(quadro);
    };
    esteiraRaf = requestAnimationFrame(quadro);
  }

  /* ---------- mural do time: recados em destaque (fixados pelo administrador) e os mais recentes ---------- */
  function tempo(iso) {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (min < 1) return 'agora'; if (min < 60) return 'há ' + min + ' min';
    const hh = Math.round(min / 60); if (hh < 24) return 'há ' + hh + ' h';
    const dd = Math.round(hh / 24); return dd === 1 ? 'ontem' : 'há ' + dd + ' dias';
  }
  function mural(lista) {
    return h('div', { class: 'card entra mural', style: '--e:1.7s' }, h('h2', {}, '💬 Mural do time'),
      lista && lista.length ? h('div', { class: 'mural-lista' }, lista.map(c => h('div', { class: 'recado' + (c.destaque ? ' fixo' : '') },
        avatar(c, 38),
        h('div', { class: 'recado-corpo' },
          h('div', { class: 'recado-topo' }, h('b', {}, c.nome), c.admin ? h('span', { class: 'recado-selo' }, 'supervisão') : '', c.destaque ? h('span', { class: 'recado-estrela', title: 'Em destaque' }, '⭐ destaque') : '', h('span', { class: 'muted' }, tempo(c.criadoEm))),
          h('p', { class: 'recado-texto' }, c.texto)))))
        : h('p', { class: 'muted', style: 'margin-top:8px' }, 'Ainda não há recados. Entre em “Minha área” para deixar o primeiro!'));
  }

  function desenha(d) {
    const resto = d.top.slice(3);
    $.replaceChildren(
      h('header', { class: 'rk-top' }, h('div', {}, h('h1', { class: 'logo', title: 'Clique para comemorar!', onclick: () => confete(220) }, h('span', { class: 'logo-ico', 'aria-hidden': 'true' }, '🏆'), h('span', { class: 'logo-txt' }, 'Suporte League')), h('div', { class: 'rk-sub' }, 'Ranking do time'), h('p', { class: 'muted' }, 'Temporada de ' + mesNome(d.mes) + (d.atualizadoEm ? ' · atualizado até ' + dataBR(d.atualizadoEm) : ''))),
        h('p', { class: 'muted rk-nota' }, 'Só pontos: os indicadores de cada pessoa ficam na área individual.')),
      !d.top.length ? h('div', { class: 'card entra', style: 'text-align:center;padding:48px' }, h('h2', {}, '🚀 A temporada está começando'), h('p', { class: 'muted' }, 'Assim que os primeiros resultados forem lançados, o ranking aparece aqui.')) : h('div', {},
        podio(d.top),
        window.Premiacao.cartao(d.premiacao, { avatar, entra: '1.1s' }),
        resto.length ? h('div', { class: 'card rk-lista' }, resto.map((p, i) => h('div', { class: 'rk-linha ent', style: `--i:${i};--base:1.3s` }, h('b', { class: 'pos' }, p.pos + 'º'), avatar(p, 40), h('span', { class: 'nm' }, p.nome), h('span', { class: 'nv', style: `color:${p.nivel.cor}` }, '◆ ' + p.nivel.nome), h('b', {}, nf(p.pontos) + ' pts')))) : '',
        esteira(d.ontem)),
      h('div', { class: 'rk-duas' },
        mural(d.mural),
        missaoCard(d.missao),
        h('div', { class: 'card entra', style: '--e:2.1s' }, h('h2', {}, '📈 Evolução do time'), h('p', { class: 'muted' }, 'Últimos 7 dias contra os 7 anteriores: quanto cada um evoluiu (▲) ou regrediu (▼) na própria média de pontos por dia.'),
          d.evolucao.length ? h('div', { class: 'evo-lista' }, d.evolucao.map((p, i) => {
            const cls = p.delta > 0 ? 'good' : p.delta < 0 ? 'bad' : 'muted', seta = p.delta > 0 ? '▲' : p.delta < 0 ? '▼' : '＝';
            return h('div', { class: 'rk-linha ent', style: `--i:${Math.min(i, 8)};--base:2.4s` }, avatar(p, 44), h('span', { class: 'nm' }, p.nome),
              h('b', { class: cls }, h('span', { class: 'seta' }, seta), ' ' + (p.delta > 0 ? '+' : p.delta < 0 ? '−' : '') + nf(Math.abs(p.delta)) + ' pts/dia'));
          })) : h('p', { class: 'muted', style: 'margin-top:8px' }, 'Aparece quando houver pelo menos duas semanas de dados.'))));
  }

  let assinatura = '', lider = null;
  async function carrega() {
    try {
      const r = await fetch('/api/ranking' + (token ? '?t=' + encodeURIComponent(token) : ''), { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro || 'Erro ' + r.status);
      const sig = JSON.stringify(d);
      if (sig === assinatura) return;   // nada mudou: não refaz a animação a cada minuto
      const primeira = !assinatura, novoLider = d.top[0] && lider !== d.top[0].nome;
      assinatura = sig;
      desenha(d); ambiente(); iniciaEsteira();
      if (d.top.length) {
        // comemora na abertura e quando muda quem lidera; atualização comum solta só um punhado
        if (primeira) setTimeout(() => confete(180), 1500);
        else confete(novoLider ? 220 : 70);
        if (d.missao.atual.participantes > 0 && d.missao.atual.bateram === d.missao.atual.participantes) setTimeout(() => confete(90), primeira ? 2600 : 600);
      }
      lider = d.top[0] ? d.top[0].nome : null;
    } catch (e) {
      if (!$.firstChild) $.replaceChildren(h('div', { class: 'card', style: 'margin:40px auto;max-width:480px;text-align:center' }, h('p', { class: 'err' }, e.message)));
    }
  }
  carrega();
  setInterval(carrega, 60000);
  window.addEventListener('ranking:atualizar', carrega);   // ao fechar a administração, mostra os dados recém-lançados
})();
