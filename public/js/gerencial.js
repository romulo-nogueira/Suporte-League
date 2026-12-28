/* Suporte League — abas gerenciais do administrador: "Visão geral" (tabela com todos os números) e "Dashboard" (gráficos).
 * Gráficos desenhados em SVG, sem bibliotecas. Só o administrador chega aqui (a rota /api/admin/gerencial exige sessão de admin). */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, ...kids) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  };
  const mmss = s => (s == null ? '–' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
  const dm = d => d.slice(8) + '/' + d.slice(5, 7);
  const mesBR = m => m.split('-').reverse().join('/');
  let mesSel = null;   // o mês escolhido vale para as duas abas
  let diasDash = null, diasDashMes = null;   // dias escolhidos só para o Dashboard (null = os que contam no ranking)

  async function carregar(dias) {
    const { api, hoje } = window.UI;
    if (!mesSel) mesSel = hoje().slice(0, 7);
    return api('GET', '/admin/gerencial?mes=' + encodeURIComponent(mesSel) + (dias ? '&dias=' + dias.join(',') : ''));
  }
  function seletor(refaz) {
    const { h, hoje } = window.UI;
    const inp = h('input', { type: 'month', value: mesSel, max: hoje().slice(0, 7), 'aria-label': 'Mês', onchange: () => { if (inp.value) { mesSel = inp.value; refaz(); } } });
    return h('label', { class: 'f', style: 'margin:0;max-width:190px' }, 'Mês', inp);
  }

  /* ---------- Visão geral: um número por pessoa e o consolidado ---------- */
  const COLS = [
    ['pos', 'Pos.', p => p.pos == null ? '–' : p.pos + 'º', p => p.pos == null ? '' : p.pos],
    ['apelido', 'Apelido', p => p.apelido, p => p.apelido],
    ['nome', 'Nome', p => p.nome, p => p.nome],
    ['dias', 'Dias', p => p.dias, p => p.dias],
    ['atend', 'Volume OPA', p => p.atend, p => p.atend],
    ['registros', 'Registros IXC', p => p.registros == null ? '–' : p.registros, p => p.registros == null ? '' : p.registros],
    ['os', 'Viraram OS', p => p.os == null ? '–' : p.os, p => p.os == null ? '' : p.os],
    ['qual', 'Qualidade %', p => fmt(p.qual, 1), p => num(p.qual)],
    ['csat', 'CSAT', p => fmt(p.csat, 2), p => num(p.csat)],
    ['avaliacoes', 'Avaliações', p => p.avaliacoes, p => p.avaliacoes],
    ['fcr', 'FCR %', p => fmt(p.fcr, 1), p => num(p.fcr)],
    ['tma', 'TMA', p => mmss(p.tma), p => p.tma == null ? '' : p.tma],
    ['mediaPontosDia', 'Média pts/dia', p => fmt(p.mediaPontosDia, 1), p => num(p.mediaPontosDia)],
    ['base', 'Pts dias', p => fmt(p.base, 1), p => p.base],
    ['sequencia', 'Pts sequência', p => fmt(p.sequencia, 1), p => p.sequencia],
    ['bonus', 'Pts bônus', p => fmt(p.bonus, 1), p => p.bonus],
    ['onus', 'Pts ônus', p => fmt(p.onus, 1), p => p.onus],
    ['missao', 'Pts missões', p => fmt(p.missao, 1), p => p.missao],
    ['pontos', 'Total pts', p => fmt(p.pontos, 1), p => p.pontos],
    ['nivel', 'Nível', p => p.nivel.nome, p => p.nivel.nome],
    ['ultimoLancamento', 'Último lanç.', p => p.ultimoLancamento ? dm(p.ultimoLancamento) : '–', p => p.ultimoLancamento || '']
  ];
  const num = v => (v == null ? '' : v);
  const fmt = (v, d) => (v == null ? '–' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));

  function csv(g) {
    const esc = v => { const t = String(v ?? '').replace(/\r?\n/g, ' '); return /[;"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const dec = v => (typeof v === 'number' ? String(v).replace('.', ',') : v);
    const linhas = [COLS.map(c => c[1]), ...g.pessoas.map(p => COLS.map(c => dec(c[3](p))))];
    const t = g.time;
    linhas.push(COLS.map(c => ({ apelido: 'TIME (consolidado)', dias: t.dias, atend: t.atend, registros: t.registros, os: t.os, qual: t.qual, csat: t.csat, avaliacoes: t.avaliacoes, fcr: t.fcr, tma: t.tma, pontos: t.pontosTotais, bonus: t.bonus }[c[0]] ?? '')).map(dec));
    return '\ufeff' + linhas.map(l => l.map(esc).join(';')).join('\r\n');
  }

  async function visaoGeral(root, abrirFicha) {
    const { h, toast } = window.UI;
    const g = await carregar(), t = g.time;
    let ordem = { k: 'pontos', asc: false };
    const tabela = h('div', { style: 'overflow:auto;max-height:58vh' });
    const corIndicador = (k, v) => { const m = g.metas[k]; if (v == null || !m) return ''; return (k === 'tma' ? v <= m.meta : v >= m.meta) ? 'good' : 'bad'; };
    function desenha() {
      const col = COLS.find(c => c[0] === ordem.k) || COLS[0];
      const lista = [...g.pessoas].sort((a, b) => { const x = col[3](a), y = col[3](b); const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR'); return (ordem.asc ? r : -r) || a.apelido.localeCompare(b.apelido, 'pt-BR'); });
      const th = COLS.map(c => h('th', { style: 'cursor:pointer;white-space:nowrap', title: 'Ordenar', onclick: () => { ordem = { k: c[0], asc: ordem.k === c[0] ? !ordem.asc : false }; desenha(); } }, c[1] + (ordem.k === c[0] ? (ordem.asc ? ' ▲' : ' ▼') : '')));
      const cel = (c, p) => h('td', { class: ['qual', 'csat', 'fcr', 'tma'].includes(c[0]) ? corIndicador(c[0], p[c[0]]) : '', style: c[0] === 'apelido' || c[0] === 'nome' ? 'text-align:left;white-space:nowrap' : 'white-space:nowrap' }, c[2](p));
      const total = COLS.map(c => h('td', { style: 'font-weight:700;white-space:nowrap;' + (c[0] === 'apelido' ? 'text-align:left' : '') }, { apelido: 'TIME', dias: t.dias, atend: t.atend, registros: t.registros ?? '–', os: t.os ?? '–', qual: fmt(t.qual, 1), csat: fmt(t.csat, 2), avaliacoes: t.avaliacoes, fcr: fmt(t.fcr, 1), tma: mmss(t.tma), pontos: fmt(t.pontosTotais, 1), bonus: fmt(t.bonus, 1) }[c[0]] ?? ''));
      tabela.replaceChildren(h('table', { class: 'tbl-esq', style: 'min-width:1100px' }, h('thead', {}, h('tr', {}, th)), h('tbody', {}, lista.map(p => h('tr', { style: (p.lancamentos ? '' : 'opacity:.6;') + (abrirFicha ? 'cursor:pointer' : ''), title: abrirFicha ? 'Abrir a ficha de ' + p.apelido : '', onclick: abrirFicha ? () => abrirFicha(p.id) : null }, COLS.map(c => cel(c, p)))), h('tr', { style: 'border-top:2px solid var(--line)' }, total))));
    }
    desenha();
    const baixar = () => {
      const url = URL.createObjectURL(new Blob([csv(g)], { type: 'text/csv;charset=utf-8' }));
      const a = h('a', { href: url, download: `suporte-league-${g.mes}.csv` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Planilha gerada (abre no Excel).');
    };
    root.replaceChildren(
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:end;margin-bottom:10px;flex-wrap:wrap;gap:10px' }, seletor(() => visaoGeral(root).catch(e => root.replaceChildren(h('p', { class: 'err' }, e.message)))), h('button', { class: 'btn', type: 'button', onclick: baixar }, '⬇ Baixar planilha (CSV)')),
      h('p', { class: 'muted', style: 'margin:0 0 8px' }, `${mesBR(g.mes)} · ${t.comLancamento} de ${t.atendentes} atendentes com lançamento · clique no título da coluna para ordenar e na linha de uma pessoa para abrir a ficha dela. Verde/vermelho: dentro/fora da meta. Os nomes reais só aparecem para a supervisão.`),
      tabela,
      t.semLancamento.length ? h('p', { class: 'muted', style: 'margin:8px 0 0' }, 'Sem lançamento no mês: ' + t.semLancamento.join(', ') + '.') : '');
  }

  /* ---------- gráficos ---------- */
  const W = 420, H = 190, M = { l: 40, r: 12, t: 14, b: 26 };
  function linha(serie, campo, meta, f, cor) {
    const pts = serie.filter(s => s[campo] != null);
    if (pts.length < 1) return window.UI.h('p', { class: 'muted' }, 'Sem dados no mês.');
    const vals = pts.map(s => s[campo]).concat(meta != null ? [meta] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const n = serie.length, X = i => M.l + (n === 1 ? (W - M.l - M.r) / 2 : i / (n - 1) * (W - M.l - M.r)), Y = v => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
    const caminho = pts.map((s, i) => (i ? 'L' : 'M') + X(serie.indexOf(s)).toFixed(1) + ' ' + Y(s[campo]).toFixed(1)).join(' ');
    const grade = [0, 1, 2, 3].map(i => { const v = lo + (hi - lo) * i / 3; return [sv('line', { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: 'var(--line)', 'stroke-width': 1 }), sv('text', { x: M.l - 5, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, f(v))]; });
    const passo = Math.max(1, Math.ceil(n / 8));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graf', role: 'img' },
      grade, meta != null ? [sv('line', { x1: M.l, x2: W - M.r, y1: Y(meta), y2: Y(meta), stroke: 'var(--warn)', 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }), sv('text', { x: W - M.r, y: Y(meta) - 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--warn)' }, 'meta ' + f(meta))] : '',
      sv('path', { d: caminho, fill: 'none', stroke: cor, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
      pts.map(s => sv('circle', { cx: X(serie.indexOf(s)), cy: Y(s[campo]), r: 3.4, fill: cor }, sv('title', {}, `${dm(s.data)}: ${f(s[campo])}`))),
      serie.map((s, i) => i % passo === 0 ? sv('text', { x: X(i), y: H - 8, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, dm(s.data)) : null));
  }
  function colunas(serie, campo, f, cor) {
    if (!serie.length) return window.UI.h('p', { class: 'muted' }, 'Sem dados no mês.');
    const hi = Math.max(...serie.map(s => s[campo] || 0), 1), n = serie.length, larg = (W - M.l - M.r) / n, passo = Math.max(1, Math.ceil(n / 8));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graf', role: 'img' },
      sv('line', { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, stroke: 'var(--line)' }),
      sv('text', { x: M.l - 5, y: M.t + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, f(hi)),
      serie.map((s, i) => { const a = (s[campo] || 0) / hi * (H - M.t - M.b); return sv('rect', { x: M.l + i * larg + larg * 0.15, y: H - M.b - a, width: larg * 0.7, height: a, rx: 2, fill: cor }, sv('title', {}, `${dm(s.data)}: ${f(s[campo] || 0)}`)); }),
      serie.map((s, i) => i % passo === 0 ? sv('text', { x: M.l + i * larg + larg / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, dm(s.data)) : null));
  }
  /** Barras horizontais: uma linha por pessoa. */
  function ranking(itens, f, cor, meta) {
    const { h } = window.UI;
    const max = Math.max(...itens.map(i => i.v || 0), meta || 0, 1);
    return h('div', { class: 'hbars' }, itens.map(i => h('div', { class: 'hbar' },
      h('span', { class: 'rot', title: i.nome }, i.rot),
      h('span', { class: 'trilho' }, h('span', { class: 'fill', style: `width:${(i.v || 0) / max * 100}%;background:${i.cor || cor}` }), meta != null ? h('span', { class: 'marca', style: `left:${meta / max * 100}%`, title: 'meta ' + f(meta) }) : ''),
      h('span', { class: 'qtd' }, i.v == null ? '–' : f(i.v)))));
  }
  const delta = (atual, ant, d, menorMelhor) => {
    const { h } = window.UI;
    if (atual == null || ant == null || !isFinite(atual) || !isFinite(ant) || ant === 0 && atual === 0) return h('span', { class: 'muted' }, 'sem comparação');
    const dif = atual - ant, bom = menorMelhor ? dif < 0 : dif > 0;
    if (Math.abs(dif) < Math.pow(10, -d) / 2) return h('span', { class: 'muted' }, '= mês anterior');
    return h('span', { class: bom ? 'good' : 'bad' }, (dif > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(dif), d) + ' vs mês anterior');
  };

  /* ---------- Avaliações por atendente, com filtro por nota ---------- */
  const NOTAS = [5, 4, 3, 2, 1];
  const COR_NOTA = { 5: 'var(--good)', 4: '#7BC47F', 3: 'var(--warn)', 2: '#E58A3D', 1: 'var(--bad)' };
  function cartaoNotas(pessoas, time) {
    const { h } = window.UI;
    let filtro = 'todas';
    const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por avaliação' });
    const lista = h('div', { class: 'notas-pessoa' });
    const resumo = h('div', { class: 'muted', style: 'font-size:12px;margin-top:8px' });
    const base = pessoas.filter(p => p.avaliacoes > 0);
    const semAval = pessoas.filter(p => p.lancamentos && !p.avaliacoes).map(p => p.apelido);
    function desenha() {
      const k = filtro === 'todas' ? null : Number(filtro);
      chips.replaceChildren(...[['todas', 'Todas'], ...NOTAS.map(n => [String(n), n + ' ★'])].map(([v, rot]) =>
        h('button', { type: 'button', class: 'chip' + (v === filtro ? ' on' : ''), 'aria-pressed': String(v === filtro), onclick: () => { filtro = v; desenha(); } }, rot)));
      const itens = [...base].sort((a, b) => (k ? b.notas[k] - a.notas[k] : b.avaliacoes - a.avaliacoes) || a.apelido.localeCompare(b.apelido, 'pt-BR'));
      const max = Math.max(...itens.map(p => (k ? p.notas[k] : p.avaliacoes)), 1);
      lista.replaceChildren(...itens.map(p => h('div', { class: 'np-linha' },
        h('span', { class: 'rot', title: p.nome }, p.apelido),
        h('span', { class: 'trilho' }, k
          ? h('span', { class: 'fill', style: `width:${p.notas[k] / max * 100}%;background:${COR_NOTA[k]}` })
          : NOTAS.map(n => p.notas[n] ? h('span', { class: 'seg', title: `${n} ★: ${p.notas[n]}`, style: `width:${p.notas[n] / max * 100}%;background:${COR_NOTA[n]}` }) : '')),
        h('span', { class: 'qtd' }, k ? `${p.notas[k]} (${Math.round(p.notas[k] / p.avaliacoes * 100)}%)` : String(p.avaliacoes)),
        k ? '' : h('span', { class: 'np-det' }, NOTAS.map(n => h('span', { style: `color:${COR_NOTA[n]}` }, `${n}★ ${p.notas[n]}`))))));
      if (!itens.length) lista.replaceChildren(h('p', { class: 'muted' }, 'Nenhuma avaliação neste mês.'));
      const tot = time.avaliacoes;
      resumo.textContent = (k ? `Time: ${time.notas[k]} nota(s) ${k} ★ de ${tot} avaliações (${tot ? Math.round(time.notas[k] / tot * 100) : 0}%)` : `Time: ${tot} avaliações · ` + NOTAS.map(n => `${n}★ ${time.notas[n]}`).join(' · '))
        + (semAval.length ? ` · Sem avaliações: ${semAval.join(', ')}` : '');
    }
    desenha();
    return h('div', { class: 'card span-todas' }, h('b', {}, 'Avaliações por atendente'), h('div', { class: 'muted', style: 'font-size:12px;margin:2px 0 8px' }, 'Quantidade de notas recebidas no mês. Filtre por avaliação para ver quem mais recebeu cada nota.'), chips, lista, resumo);
  }

  /* ---------- Dashboard: escolher os dias que entram nos números desta aba ---------- */
  async function painelDias(aplicar) {
    const { h, api } = window.UI;
    const c = await api('GET', '/admin/calendario?mes=' + mesSel);
    const comDados = c.dias.map(d => d.data), dados = Object.fromEntries(c.dias.map(d => [d.data, d]));
    let sel = new Set(diasDash || comDados.filter(d => !c.excluidos.includes(d)));
    const [a, m] = mesSel.split('-').map(Number), total = new Date(a, m, 0).getDate(), inicio = new Date(a, m - 1, 1).getDay();
    const dia = n => mesSel + '-' + String(n).padStart(2, '0');
    let desde = 1;
    const caixa = h('div', { class: 'card', style: 'margin-bottom:12px' });
    function desenha() {
      const cel = Array.from({ length: inicio }, () => h('span', { class: 'cal-vazio' }));
      for (let n = 1; n <= total; n++) {
        const d = dia(n), x = dados[d], fora = x && !sel.has(d);
        cel.push(h('button', { type: 'button', class: 'cal-dia' + (fora ? ' fora' : '') + (x ? '' : ' sem'), disabled: !x, 'aria-pressed': String(!!x && !fora),
          title: x ? `${x.lancamentos} lançamento(s)` + (c.excluidos.includes(d) ? ' · desconsiderado no ranking' : '') : 'Sem lançamentos', onclick: () => { if (sel.has(d)) sel.delete(d); else sel.add(d); desenha(); } },
          h('b', {}, String(n)), h('small', {}, x ? (c.excluidos.includes(d) ? 'fora do rank' : `${x.lancamentos} lanç.`) : '–')));
      }
      const doDia = h('select', { 'aria-label': 'A partir do dia', onchange: e => { desde = Number(e.target.value); } }, Array.from({ length: total }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === desde }, 'dia ' + (i + 1))));
      caixa.replaceChildren(
        h('b', {}, 'Dias considerados nesta aba'),
        h('p', { class: 'muted', style: 'margin:2px 0 8px' }, 'Marque os dias que entram nos números do Dashboard (FCR, CSAT, TMA, volume, pontos…). Vale só aqui: o ranking continua usando o calendário "Dias do ranking".'),
        h('div', { class: 'cal' }, ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map(x => h('span', { class: 'cal-sem' }, x)), cel),
        h('div', { class: 'row', style: 'align-items:end;gap:10px;flex-wrap:wrap;margin-top:10px' },
          h('label', { class: 'f', style: 'margin:0' }, 'A partir do', doDia),
          h('button', { class: 'btn', type: 'button', onclick: () => { sel = new Set(comDados.filter(d => Number(d.slice(8)) >= desde)); desenha(); } }, 'Marcar a partir daí'),
          h('button', { class: 'btn', type: 'button', onclick: () => { sel = new Set(comDados); desenha(); } }, 'Todos os dias'),
          h('button', { class: 'btn', type: 'button', onclick: () => { diasDash = null; aplicar(); } }, 'Voltar ao padrão do ranking'),
          h('span', { style: 'margin-left:auto' }),
          h('span', { class: 'muted' }, `${[...sel].filter(d => dados[d]).length} de ${comDados.length} dia(s)`),
          h('button', { class: 'btn primary', type: 'button', disabled: !sel.size, onclick: () => { diasDash = [...sel].filter(d => dados[d]).sort(); aplicar(); } }, 'Aplicar ao Dashboard')));
    }
    desenha();
    return caixa;
  }

  async function dashboard(root, abrirDias = false) {
    const { h } = window.UI;
    if (diasDashMes !== mesSel) { diasDash = null; diasDashMes = mesSel; }
    const g = await carregar(diasDash), t = g.time, a = g.anterior;
    const refaz = (abrir = false) => dashboard(root, abrir).catch(e => root.replaceChildren(h('p', { class: 'err' }, e.message)));
    const painel = abrirDias ? await painelDias(() => refaz(false)) : '';
    const kpi = (titulo, valor, extra) => h('div', { class: 'card kpi' }, h('div', { class: 'muted' }, titulo), h('div', { class: 'big' }, valor), h('div', { style: 'font-size:12px' }, extra));
    const cartao = (titulo, corpo, nota) => h('div', { class: 'card' }, h('b', {}, titulo), nota ? h('div', { class: 'muted', style: 'font-size:12px;margin:2px 0 6px' }, nota) : '', corpo);
    const com = g.pessoas.filter(p => p.lancamentos);
    const top = (campo, menor) => com.filter(p => p[campo] != null).sort((x, y) => menor ? x[campo] - y[campo] : y[campo] - x[campo]).map(p => ({ rot: p.apelido, nome: p.nome, v: p[campo] }));
    const n = t.notas, maxN = Math.max(...[1, 2, 3, 4, 5].map(k => n[k]), 1);
    const coresNota = { 5: 'var(--good)', 4: '#7BC47F', 3: 'var(--warn)', 2: '#E58A3D', 1: 'var(--bad)' };
    const cobertura = t.atendentes ? Math.round(t.comLancamento / t.atendentes * 100) : 0;

    root.replaceChildren(
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:end;margin-bottom:12px;flex-wrap:wrap;gap:10px' }, seletor(() => refaz(false)),
        h('button', { class: 'btn', type: 'button', 'aria-expanded': String(abrirDias), onclick: () => refaz(!abrirDias) }, '📅 Dias considerados: ' + (diasDash ? `${diasDash.length} escolhido(s)` : 'padrão do ranking')),
        h('span', { class: 'muted' }, `Painel gerencial · ${mesBR(g.mes)} · ${t.dias} dia(s) com lançamento`)),
      painel,
      diasDash ? h('div', { class: 'aviso' }, 'Filtro de dias ativo: os números abaixo usam só os dias escolhidos (' + diasDash.map(dm).join(', ') + ').') : '',
      !t.lancamentos ? h('div', { class: 'aviso' }, 'Ainda não há lançamentos neste mês.') : '',
      h('div', { class: 'kpis' },
        kpi('Volume atendido (OPA)', fmt(t.atend, 0), delta(t.atend, a.atend, 0)),
        kpi('Registros no IXC', t.registros == null ? '–' : fmt(t.registros, 0), h('span', { class: 'muted' }, 'Qualidade de registro ' + fmt(t.qual, 1) + '%')),
        kpi('Qualidade de registro', fmt(t.qual, 1) + '%', delta(t.qual, a.qual, 1)),
        kpi('CSAT do time', fmt(t.csat, 2), h('span', {}, delta(t.csat, a.csat, 2), h('span', { class: 'muted' }, ` · ${t.avaliacoes} avaliações`))),
        kpi('FCR', fmt(t.fcr, 1) + '%', delta(t.fcr, a.fcr, 1)),
        kpi('Registros que viraram OS', t.os == null ? '–' : fmt(t.os, 0), h('span', { class: 'muted' }, t.os == null ? 'Importe a base do IXC' : `${fmt(t.osRegistros ? t.os / t.osRegistros * 100 : 0, 1)}% dos ${fmt(t.osRegistros, 0)} registros · FCR = (registros − OS) ÷ registros`)),
        kpi('TMA', mmss(t.tma), delta(t.tma, a.tma, 0, true)),
        kpi('Pontos do time', fmt(t.pontosTotais, 1), h('span', { class: 'muted' }, `média ${fmt(t.pontosMedios, 1)} por pessoa`)),
        kpi('Cobertura de lançamentos', cobertura + '%', h('span', { class: 'muted' }, `${t.comLancamento} de ${t.atendentes} com lançamento`))),
      h('div', { class: 'grid-dash' },
        cartao('Pontuação por pessoa', ranking(g.pessoas.map(p => ({ rot: p.apelido, nome: p.nome, v: p.pontos, cor: p.nivel.cor })), v => fmt(v, 1), 'var(--accent)'), 'Barra na cor do nível de cada pessoa'),
        cartao('Pontos médios por dia (time)', linha(g.serie, 'pontosMedios', 100, v => fmt(v, 0), 'var(--accent)'), 'Linha tracejada: 100 pontos = na meta'),
        cartao('Volume por dia', colunas(g.serie, 'atend', v => fmt(v, 0), 'var(--accent)'), 'Atendimentos no OPA somados do time'),
        cartao('Qualidade de registro por dia', linha(g.serie, 'qual', (g.metas.qual || {}).meta, v => fmt(v, 0) + '%', 'var(--good)'), 'Registros no IXC ÷ atendimentos no OPA'),
        cartao('CSAT por dia', linha(g.serie, 'csat', (g.metas.csat || {}).meta, v => fmt(v, 1), 'var(--warn)'), t.diasSemCsat ? `${t.diasSemCsat} lançamento(s) sem avaliação não entram na média` : 'Média das notas do dia'),
        cartao('FCR por dia', linha(g.serie, 'fcr', (g.metas.fcr || {}).meta, v => fmt(v, 0) + '%', 'var(--accent)')),
        cartao('TMA por dia', linha(g.serie, 'tma', (g.metas.tma || {}).meta, mmss, 'var(--bad)'), 'Menor é melhor'),
        cartaoNotas(g.pessoas, t),
        cartao('Distribuição das notas', h('div', { class: 'barras' }, [5, 4, 3, 2, 1].map(k => h('div', { class: 'barra' }, h('span', { class: 'rot' }, k + ' ★'), h('span', { class: 'trilho' }, h('span', { class: 'fill', style: `width:${n[k] / maxN * 100}%;background:${coresNota[k]}` })), h('span', { class: 'qtd' }, `${n[k]} · ${t.avaliacoes ? fmt(n[k] / t.avaliacoes * 100, 0) : 0}%`)))), `${t.avaliacoes} avaliações no mês`),
        cartao('CSAT por pessoa', ranking(top('csat'), v => fmt(v, 2), 'var(--warn)', (g.metas.csat || {}).meta), 'Marca: meta'),
        cartao('Qualidade de registro por pessoa', ranking(top('qual'), v => fmt(v, 1) + '%', 'var(--good)', (g.metas.qual || {}).meta), 'Marca: meta'),
        cartao('FCR por pessoa', ranking(top('fcr'), v => fmt(v, 1) + '%', 'var(--accent)', (g.metas.fcr || {}).meta), 'Registros no IXC que não geraram OS ÷ registros · marca: meta'),
        cartao('TMA por pessoa', ranking(top('tma', true), mmss, 'var(--bad)', (g.metas.tma || {}).meta), 'Menor é melhor · marca: meta'),
        cartao('Equipe por nível', h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' }, Object.entries(g.niveis).map(([nome, v]) => h('span', { class: 'tag', style: `border-color:${v.cor};color:${v.cor}` }, `◆ ${nome}: ${v.n}`))), 'Pessoas por nível de temporada'),
        t.semLancamento.length ? cartao('Sem lançamento no mês', h('p', { style: 'margin:0' }, t.semLancamento.join(', '))) : ''));
  }

  /* ---------- Ficha individual: o painel de cada atendente, visto pela supervisão ---------- */
  let fichaId = null;
  async function ficha(root, escolher) {
    const { h, avatar } = window.UI;
    const g = await carregar(), t = g.time;
    if (escolher) fichaId = escolher;
    const lista = g.pessoas;
    let p = lista.find(x => x.id === fichaId) || lista[0];
    if (!p) { root.replaceChildren(h('p', { class: 'muted' }, 'Nenhum atendente ativo.')); return; }
    fichaId = p.id;
    const refaz = () => ficha(root).catch(e => root.replaceChildren(h('p', { class: 'err' }, e.message)));
    const seletor2 = h('select', { 'aria-label': 'Atendente', onchange: () => { fichaId = seletor2.value; refaz(); } }, lista.map(x => h('option', { value: x.id, selected: x.id === p.id }, `${x.apelido} · ${x.nome}`)));
    const cor = (k, v) => { const m = g.metas[k]; if (v == null || !m) return ''; return (k === 'tma' ? v <= m.meta : v >= m.meta) ? 'good' : 'bad'; };
    const selo = (k, v) => { const m = g.metas[k]; if (v == null || !m) return ''; const ok = k === 'tma' ? v <= m.meta : v >= m.meta; return h('span', { class: ok ? 'tag ok' : 'tag off' }, ok ? 'Na meta ou acima' : 'Abaixo da meta'); };
    const kpi = (titulo, valor, linhas, k, v) => h('div', { class: 'card kpi' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, titulo), k ? selo(k, v) : ''), h('div', { class: 'big ' + (k ? cor(k, v) : '') }, valor), linhas.map(l => h('div', { class: 'muted', style: 'font-size:12.5px' }, l)));
    const metaTxt = (k, f) => g.metas[k] ? 'Meta ' + f(g.metas[k].meta) : '';
    const osTxt = p.os != null && p.osRegistros > 0 ? `Mês: ${p.os} OS em ${p.osRegistros} registros` : 'OS: importe a base do IXC';
    const D = p.porDia;
    const somaReg = D.reduce((s, d) => s + (d.registros || 0), 0), somaOs = D.reduce((s, d) => s + (d.os || 0), 0);
    const fcrConta = d => d.registros && d.os != null ? `(${d.registros} − ${d.os}) ÷ ${d.registros}` : '';
    const n = p.notas, maxN = Math.max(...[1, 2, 3, 4, 5].map(k => n[k]), 1);
    const coresNota = { 5: 'var(--good)', 4: '#7BC47F', 3: 'var(--warn)', 2: '#E58A3D', 1: 'var(--bad)' };
    const serie = D.map(d => ({ data: d.data, pontos: d.pontos, qual: d.registros != null && d.atend ? Math.round(d.registros / d.atend * 1000) / 10 : null, fcr: d.fcr, csat: d.csat }));
    const tabela = h('div', { style: 'overflow:auto;max-height:46vh' }, h('table', { class: 'tbl-esq', style: 'min-width:820px' },
      h('thead', {}, h('tr', {}, ['Dia', 'Volume OPA', 'Registros IXC', 'Viraram OS', 'FCR', 'Como o FCR foi calculado', 'CSAT', 'Avaliações', 'TMA', 'Pontos do dia'].map(x => h('th', { style: 'white-space:nowrap' }, x)))),
      h('tbody', {}, D.length ? D.map(d => h('tr', {}, h('td', { style: 'text-align:left' }, dm(d.data)), h('td', {}, d.atend), h('td', {}, d.registros ?? '–'), h('td', {}, d.os ?? '–'), h('td', { class: cor('fcr', d.fcr) }, fmt(d.fcr, 1) + '%'), h('td', { class: 'muted', style: 'white-space:nowrap' }, fcrConta(d) ? fcrConta(d) + ' × 100' : 'digitado à mão'), h('td', { class: cor('csat', d.csat) }, fmt(d.csat, 2)), h('td', {}, d.avaliacoes), h('td', { class: cor('tma', d.tma) }, mmss(d.tma)), h('td', {}, fmt(d.pontos, 1))))
        : h('tr', {}, h('td', { colspan: 10, class: 'muted', style: 'text-align:left' }, 'Sem lançamentos neste mês.')),
        D.length ? h('tr', { style: 'border-top:2px solid var(--line);font-weight:700' }, h('td', { style: 'text-align:left' }, 'Mês'), h('td', {}, p.atend), h('td', {}, p.registros ?? '–'), h('td', {}, p.os ?? '–'), h('td', {}, fmt(p.fcr, 1) + '%'), h('td', { class: 'muted' }, somaOs || p.os != null ? `${somaReg} registros, ${somaOs} OS` : ''), h('td', {}, fmt(p.csat, 2)), h('td', {}, p.avaliacoes), h('td', {}, mmss(p.tma)), h('td', {}, fmt(D.reduce((s, d) => s + d.pontos, 0), 1))) : '')));
    root.replaceChildren(
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:end;margin-bottom:12px;flex-wrap:wrap;gap:10px' },
        h('div', { class: 'row' }, avatar({ nome: p.apelido, avatar: p.avatar }, 48), h('div', {}, h('b', { style: 'font-size:17px' }, p.apelido), h('span', { class: 'muted' }, ' · ' + p.nome), h('div', { class: 'muted' }, `${mesBR(g.mes)} · ${p.nivel.nome} · ${p.pos ? p.pos + 'º de ' + t.comLancamento : 'sem lançamentos'}`))),
        h('div', { class: 'row', style: 'align-items:end;gap:10px;flex-wrap:wrap' }, h('label', { class: 'f', style: 'margin:0;min-width:240px' }, 'Atendente', seletor2), seletor(refaz))),
      !p.lancamentos ? h('div', { class: 'aviso' }, 'Esta pessoa ainda não tem lançamentos em ' + mesBR(g.mes) + '.') : '',
      h('div', { class: 'kpis' },
        kpi('Pontos do mês', fmt(p.pontos, 1), [`dias ${fmt(p.base, 1)} + sequência ${fmt(p.sequencia, 1)} + bônus ${fmt(p.bonus, 1)}${p.onus ? ` − ônus ${fmt(Math.abs(p.onus), 1)}` : ''} + missões ${fmt(p.missao, 1)}`, `${p.dias} dia(s) · média ${fmt(p.mediaPontosDia, 1)} por dia`]),
        kpi('CSAT', fmt(p.csat, 2), [metaTxt('csat', v => fmt(v, 1)), `${p.avaliacoes} avaliações` + (p.diasSemCsat ? ` · ${p.diasSemCsat} dia(s) sem avaliação` : '')], 'csat', p.csat),
        kpi('FCR', fmt(p.fcr, 1) + '%', [metaTxt('fcr', v => fmt(v, 0) + '%'), osTxt, 'FCR = (registros − OS) ÷ registros'], 'fcr', p.fcr),
        kpi('Qualidade de registro', fmt(p.qual, 1) + '%', [metaTxt('qual', v => fmt(v, 0) + '%'), `${p.registros ?? '–'} registros no IXC ÷ ${p.atend} no OPA`], 'qual', p.qual),
        kpi('TMA', mmss(p.tma), [metaTxt('tma', mmss) + ' · menor é melhor'], 'tma', p.tma)),
      h('div', { class: 'sec' }, 'Dia a dia'), tabela,
      h('div', { class: 'grid-dash' },
        h('div', { class: 'card' }, h('b', {}, 'Pontos por dia'), h('div', { class: 'muted', style: 'font-size:12px;margin:2px 0 6px' }, 'Linha tracejada: 100 pontos = na meta'), linha(serie, 'pontos', 100, v => fmt(v, 0), 'var(--accent)')),
        h('div', { class: 'card' }, h('b', {}, 'Avaliações de CSAT no mês'), h('div', { class: 'barras' }, [5, 4, 3, 2, 1].map(k => h('div', { class: 'barra' }, h('span', { class: 'rot' }, k + ' ★'), h('span', { class: 'trilho' }, h('span', { class: 'fill', style: `width:${n[k] / maxN * 100}%;background:${coresNota[k]}` })), h('span', { class: 'qtd' }, `${n[k]} · ${p.avaliacoes ? fmt(n[k] / p.avaliacoes * 100, 0) : 0}%`)))))));
  }

  window.Gerencial = { visaoGeral, dashboard, ficha };
})();
