/* Área individual do atendente: mostra só os dados da própria pessoa. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  window.renderAtendente = async function (root, user) {
    const { h, api, nf, avatar, fmtMMSS, hoje } = window.UI;
    let mes = hoje().slice(0, 7);
    const alvo = h('div');
    root.replaceChildren(alvo);

    const fmt = (k, v) => v == null ? '–' : k === 'tma' ? fmtMMSS(v) : k === 'csat' ? nf(v, 2) : k === 'fcr' || k === 'qual' ? nf(v, 1) + '%' : nf(v, 0);
    const dataBR = d => d.split('-').reverse().join('/');
    const ord = n => n + 'º';

    function situacao(ind, v) {
      if (v == null) return null;
      const melhor = ind.menorMelhor ? v < ind.meta : v > ind.meta, igual = v === ind.meta;
      return igual ? ['Na meta', 'tag'] : melhor ? ['Acima da meta', 'tag ok'] : ['Abaixo da meta', 'tag off'];
    }

    function grafico(evol, teto) {
      const W = 640, H = 200, p = { l: 36, r: 24, t: 24, b: 24 };
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'graf'); svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Evolução diária dos pontos');
      const add = (tag, at, txt) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); if (txt != null) e.textContent = txt; svg.append(e); return e; };
      const max = Math.max(teto, ...evol.map(e => e.total)) * 1.05;
      const y = v => p.t + (H - p.t - p.b) * (1 - v / max);
      const x = i => p.l + (evol.length === 1 ? (W - p.l - p.r) / 2 : (W - p.l - p.r) * i / (evol.length - 1));
      for (const v of [0, 50, 100]) { add('line', { x1: p.l, x2: W - p.r, y1: y(v), y2: y(v), class: v === 100 ? 'g-meta' : 'g-grid' }); add('text', { x: p.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'g-ax' }, v); }
      add('text', { x: p.l + 4, y: 12, class: 'g-ax' }, '- - -  100 pontos = meta batida');
      if (evol.length > 1) add('polyline', { points: evol.map((e, i) => `${x(i)},${y(e.total)}`).join(' '), class: 'g-line' });
      evol.forEach((e, i) => {
        const c = add('circle', { cx: x(i), cy: y(e.total), r: 4, class: 'g-pt' });
        const t = document.createElementNS(NS, 'title'); t.textContent = `${dataBR(e.data)}: ${nf(e.total)} pts`; c.append(t);
        if (evol.length <= 12 || i % Math.ceil(evol.length / 10) === 0) add('text', { x: x(i), y: H - 6, 'text-anchor': 'middle', class: 'g-ax' }, e.data.slice(8) + '/' + e.data.slice(5, 7));
      });
      return svg;
    }

    function barras(notas) {
      const tot = [1, 2, 3, 4, 5].reduce((s, k) => s + notas[k], 0);
      if (!tot) return h('p', { class: 'muted' }, 'Sem avaliações.');
      const max = Math.max(...[1, 2, 3, 4, 5].map(k => notas[k]));
      return h('div', { class: 'barras' }, [5, 4, 3, 2, 1].map(k => h('div', { class: 'barra' },
        h('span', { class: 'rot' }, k + ' ★'),
        h('span', { class: 'trilho' }, h('span', { class: 'fill n' + k, style: `width:${max ? notas[k] / max * 100 : 0}%` })),
        h('span', { class: 'qtd' }, `${notas[k]} · ${nf(notas[k] / tot * 100, 0)}%`))));
    }

    function conquistasGrid(lista) {
      const ok = lista.filter(c => c.conquistada).length;
      return h('div', {}, h('div', { class: 'sec' }, `Conquistas (${ok} de ${lista.length})`),
        h('div', { class: 'conqs' }, lista.map(c => h('div', { class: 'conq' + (c.conquistada ? ' on' : ''), style: `--i:${lista.indexOf(c)}` },
          h('div', { class: 'ico', 'aria-hidden': 'true' }, c.icone),
          h('div', {}, h('b', {}, c.nome), h('div', { class: 'muted' }, c.desc),
            c.conquistada ? h('div', { class: 'good', style: 'font-size:12px;font-weight:650' }, 'Conquistada em ' + dataBR(c.data))
              : c.progresso ? h('div', { class: 'muted', style: 'font-size:12px' }, `Sequência atual: ${c.progresso.atual} de ${c.progresso.alvo}`) : '')))));
    }
    function sequenciaCard(q, ultimo) {
      const msg = q.atual >= 2 ? `Hoje vale +${q.bonusUltimoDia} pts de bônus de sequência.` : q.atual === 1 ? 'Mais um dia batendo a meta e o bônus de sequência começa.' : 'Bata a meta (100 pontos) para começar uma sequência.';
      return h('div', { class: 'card' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, '🔥 Sequência'), h('span', { class: 'muted' }, `Melhor do mês: ${q.melhor} dia(s)`)),
        h('div', { class: 'big' }, q.atual + (q.atual === 1 ? ' dia' : ' dias')),
        h('div', { class: 'muted' }, msg + ` Do 2º dia seguido em diante: +${q.porDia} por dia de sequência, até +${q.max}.`));
    }
    /* missão extra da supervisão: ícone, título, descrição, bônus e etiquetas de prazo */
    function tileExtra(x) {
      const chip = (t, k) => h('span', { class: 'ms-chip' + (k ? ' ' + k : '') }, t);
      const hj = new Date().toLocaleDateString('sv-SE'), dias = d => Math.round((Date.parse(d) - Date.parse(hj)) / 864e5);
      const total = Math.max(1, dias(x.fim) - dias(x.inicio) + 1), passou = Math.min(total, Math.max(0, 1 - dias(x.inicio))), faltam = dias(x.fim);
      const periodo = dataBR(x.inicio).slice(0, 5) + ' a ' + dataBR(x.fim).slice(0, 5), ok = x.status === 'cumprida', aberta = !ok && !x.futura && !x.encerrada;
      const meta = ok ? [chip('✅ Cumprida · +' + nf(x.bonus, 1) + ' pts para todos', 'ok'), chip('📅 ' + periodo)]
        : x.futura ? [chip('📅 Começa em ' + dataBR(x.inicio).slice(0, 5)), chip('até ' + dataBR(x.fim).slice(0, 5))]
        : x.encerrada ? [chip('⏳ Prazo encerrado · aguardando resultado', 'alerta'), chip('📅 ' + periodo)]
        : [chip('📅 ' + periodo), chip(faltam <= 0 ? '⏰ Último dia!' : faltam === 1 ? '⏰ Falta 1 dia' : '⏳ Faltam ' + faltam + ' dias', faltam <= 2 ? 'alerta' : '')];
      return h('div', { class: 'ms' + (ok ? ' cumprida' : '') },
        h('div', { class: 'ms-ico' }, ok ? '🏆' : '🎯'), h('div', { class: 'ms-tit' }, x.titulo), h('div', { class: 'ms-bonus' }, '+' + nf(x.bonus, 1), h('small', {}, 'pts')),
        x.descricao ? h('div', { class: 'ms-desc' }, x.descricao) : '',
        aberta ? h('div', { class: 'ms-barra', title: 'Tempo da missão' }, h('span', { style: 'width:' + (passou / total * 100) + '%' })) : '',
        h('div', { class: 'ms-meta' }, ...meta));
    }
    function missaoCard(m) {
      const a = m.atual, pct = a.participantes ? a.bateram / a.participantes * 100 : 0;
      const periodo = dataBR(a.inicio).slice(0, 5) + ' a ' + dataBR(a.fim).slice(0, 5);
      const ant = m.anterior ? (m.anterior.status === 'cumprida' ? `✅ Semana passada: cumprida (+${m.anterior.bonus} pts para todos)` : 'Semana passada: não cumprida (todos precisam bater a meta de CSAT)') : '';
      const festa = a.participantes > 0 && a.bateram === a.participantes;
      return h('div', { class: 'card' + (festa ? ' festa-card' : '') },
        festa ? h('div', { class: 'selo-festa' }, '🎉 Time inteiro no alvo!') : '',
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, '🤝 Missão do time'), h('span', { class: 'muted' }, 'Semana ' + periodo)),
        h('p', { class: 'muted' }, `Se todo o time fechar a semana com CSAT de ${nf(a.meta, 1)} ou mais, cada atendente ganha +${a.bonus} pontos. A conta usa todas as notas da semana de cada pessoa e o bônus entra quando a semana termina.`),
        h('div', { class: 'prog' }, h('span', { style: `width:${pct}%;background:var(--good)` })),
        h('div', { class: 'row', style: 'justify-content:space-between' },
          h('b', {}, a.participantes ? `${a.bateram} de ${a.participantes} atendentes no alvo` : 'Aguardando os primeiros lançamentos da semana'),
          a.voce ? h('span', { class: a.voce.bateu ? 'good' : 'warn', style: 'font-weight:650' }, `Seu CSAT na semana: ${nf(a.voce.csat, 2)} ${a.voce.bateu ? '· no alvo ✓' : '· abaixo do alvo'}`) : h('span', { class: 'muted' }, 'Você ainda não tem lançamentos nesta semana')),
        h('div', { class: 'muted', style: 'margin-top:6px' }, [ant, m.mes.cumpridas ? `Neste mês: ${m.mes.cumpridas} missão(ões) cumprida(s), +${nf(m.mes.pontos)} pts` : ''].filter(Boolean).join(' · ')),
        ...(m.extras && m.extras.length ? [h('div', { class: 'ms-lista' }, ...m.extras.map(tileExtra))] : []));
    }
    function bonusCard(lista) {
      const onus = b => b.pontos < 0;
      return h('div', { class: 'card' }, h('b', {}, lista.some(onus) ? '💬 Bônus e ônus do mês' : '💬 Bônus recebidos no mês'),
        lista.length ? lista.map(b => h('div', { class: 'row', style: 'justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)' }, h('span', {}, dataBR(b.data) + ' · ' + (onus(b) && b.tipoNome && !b.motivo.includes(b.tipoNome) ? b.tipoNome + ' · ' : '') + b.motivo), h('b', { class: onus(b) ? 'bad' : 'good' }, (onus(b) ? '−' : '+') + nf(Math.abs(b.pontos)) + ' pts')))
          : h('p', { class: 'muted' }, 'Nenhum bônus neste mês ainda.'));
    }

    /* ---------- comemorações: só do que é novo desde a última visita deste navegador ---------- */
    const F = window.Festa;
    const chave = 'sl:festa:' + (user.id || user.usuario);
    function novidades(d) {
      if (mes !== hoje().slice(0, 7) || !d.ultimo) return [];
      let g = {}; try { g = JSON.parse(localStorage.getItem(chave)) || {}; } catch (e) { g = {}; }
      const primeira = !g.visto, msgs = [];
      const idxNivel = d.niveis.findIndex(n => n.id === d.nivel.atual.id);
      const conqIds = d.conquistas.filter(c => c.conquistada).map(c => c.id);
      if (d.ultimo.total >= 100 && g.dia !== d.ultimo.data) msgs.push(['🎯', `Meta batida em ${dataBR(d.ultimo.data)}: ${nf(d.ultimo.total)} pontos!`]);
      if (!primeira && g.mes === mes && idxNivel > (g.nivel ?? 0)) msgs.push(['⬆️', `Você subiu para o nível ${d.nivel.atual.nome}!`]);
      if (!primeira) for (const c of d.conquistas) if (c.conquistada && !(g.conq || []).includes(c.id)) msgs.push([c.icone, `Nova conquista: ${c.nome}`]);
      localStorage.setItem(chave, JSON.stringify({ visto: true, dia: d.ultimo.total >= 100 ? d.ultimo.data : g.dia, mes, nivel: idxNivel, conq: conqIds }));
      return msgs;
    }
    function bannerFesta(msgs) {
      if (!msgs.length) return '';
      const el = h('div', { class: 'festa-banner', role: 'status' },
        h('div', {}, msgs.map(([i, t]) => h('div', { class: 'festa-linha' }, h('span', { 'aria-hidden': 'true' }, i), h('b', {}, t)))),
        h('button', { class: 'btn', 'aria-label': 'Fechar', onclick: () => el.remove() }, '×'));
      setTimeout(() => F.confete(msgs.length > 1 ? 240 : 160), 500);
      return el;
    }
    const conta = (v, d = 1, atraso = 200) => F.contador(v, x => nf(x, d), atraso);

    /** Sem apelido aprovado: a pessoa escolhe o dela (o admin aprova); até lá o painel mostra "Novo jogador". */
    function apelidoCard() {
      if (user.apelido) return user.apelidoPedido ? h('div', { class: 'aviso', style: 'margin-top:12px' }, `Seu pedido de apelido “${user.apelidoPedido}” está aguardando a aprovação da supervisão.`) : '';
      if (user.apelidoPedido) return h('div', { class: 'aviso', style: 'margin-top:12px' }, `⏳ Seu apelido “${user.apelidoPedido}” está aguardando a aprovação da supervisão. Até lá você aparece como “${user.exibicao}”.`);
      const campo = h('input', { type: 'text', maxlength: '24', placeholder: 'Ex.: Thigas', 'aria-label': 'Apelido' }), msg = h('p', { class: 'err', role: 'alert' });
      const enviar = async () => {
        msg.textContent = '';
        try { const r = await api('PUT', '/meu-perfil', { apelido: campo.value }); Object.assign(user, r.user); carrega(); }
        catch (e) { msg.textContent = e.message; }
      };
      return h('div', { class: 'card', style: 'margin-top:12px' }, h('b', {}, '🎮 Escolha seu apelido'),
        h('p', { class: 'muted', style: 'margin:4px 0 8px' }, 'É o nome que o time vai ver no ranking. A supervisão aprova antes de valer. Depois de aprovado, só dá para trocar no mês seguinte.'),
        h('div', { class: 'row' }, campo, h('button', { class: 'btn primary', type: 'button', onclick: enviar }, 'Enviar')), msg);
    }

    /* consolidado do mês: os mesmos indicadores do dia, agora somando/ponderando o mês inteiro, com a meta e a situação */
    function consolidado(d) {
      const { metas, mensal: m } = d, I = metas.indicadores;
      const extra = k => ({
        csat: `${nf(m.avaliacoes, 0)} avaliações` + (m.diasSemCsat ? ` · ${m.diasSemCsat} dia(s) sem avaliação` : ''),
        fcr: (m.os != null && m.osRegistros > 0 ? `${nf(m.os, 0)} OS em ${nf(m.osRegistros, 0)} registros · ` : '') + 'FCR = (registros − OS) ÷ registros',
        qual: `${m.registros == null ? '–' : nf(m.registros, 0)} registros no IXC ÷ ${nf(m.atend, 0)} atendimentos no OPA`,
        tma: 'menor é melhor', prod: `${nf(m.atend, 0)} atendimentos no mês`
      })[k] || '';
      return h('div', { class: 'kpis' }, Scoring.indicadoresDe(metas).map(k => {
        const i = I[k], st = situacao(i, m[k]);
        return h('div', { class: 'card kpi' },
          h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, i.nome), st && h('span', { class: st[1] }, st[0])),
          h('div', { class: 'big' }, fmt(k, m[k])),
          h('div', { class: 'muted' }, `Meta ${fmt(k, i.meta)}`), h('div', { class: 'muted', style: 'font-size:12px' }, extra(k)));
      }));
    }
    /* dia a dia do mês, com o total no rodapé */
    function diaADia(d) {
      const m = d.mensal, num = v => (v == null ? '–' : nf(v, 0));
      const cab = ['Dia', 'Volume OPA', 'Registros IXC', 'Viraram OS', 'FCR', 'CSAT', 'Avaliações', 'TMA', 'Pontos'];
      const lin = (rot, x, forte) => h('tr', forte ? { style: 'border-top:2px solid var(--line);font-weight:700' } : {},
        h('td', { style: 'text-align:left' }, rot), h('td', {}, num(x.atend)), h('td', {}, num(x.registros)), h('td', {}, num(x.os)), h('td', {}, fmt('fcr', x.fcr)),
        h('td', {}, fmt('csat', x.csat)), h('td', {}, num(x.avaliacoes)), h('td', {}, fmt('tma', x.tma)), h('td', {}, x.pontos == null ? '–' : nf(x.pontos, 1)));
      return h('div', { class: 'card', style: 'overflow-x:auto' }, h('table', { style: 'min-width:640px' },
        h('thead', {}, h('tr', {}, cab.map((c, i) => h('th', { style: i ? '' : 'text-align:left' }, c)))),
        h('tbody', {}, d.porDia.map(x => lin(dataBR(x.data).slice(0, 5), x)), lin('Mês', { atend: m.atend, registros: m.registros, os: m.os, fcr: m.fcr, csat: m.csat, avaliacoes: m.avaliacoes, tma: m.tma, pontos: d.pontosMes }, true))));
    }

    function desenha(d) {
      const { metas, ultimo, mensal } = d, I = metas.indicadores, N = d.nivel;
      const progresso = N.proximo ? Math.min(100, (d.pontosMes - N.atual.min) / (N.proximo.min - N.atual.min) * 100) : 100;
      const kpi = (rot, val, sub) => h('div', { class: 'card kpi' }, h('div', { class: 'muted' }, rot), h('div', { class: 'big' }, val), h('div', { class: 'muted' }, sub || ''));

      const mesInput = h('input', { type: 'month', value: mes, max: hoje().slice(0, 7), 'aria-label': 'Mês', onchange: () => { if (mesInput.value) { mes = mesInput.value; carrega(); } } });
      /* celular: "Meu perfil / Ver ranking / Sair" ficam atrás do botão ☰ */
      const acoes = h('div', { class: 'acoes' },
        h('button', { class: 'btn', onclick: () => window.UI.abrirPerfil(user, carrega) }, '✏️ Meu perfil'),
        h('button', { class: 'btn', onclick: () => location.assign('/guia') }, '📖 Como funciona'),
        h('button', { class: 'btn', onclick: () => api('GET', '/ranking-link').then(r => location.assign(r.caminho), () => location.assign('/')) }, '📊 Ver ranking'),
        h('button', { class: 'btn', onclick: async () => { await api('POST', '/logout'); location.assign('/'); } }, 'Sair'));
      const btnMenu = h('button', { class: 'btn menu-btn', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', onclick: () => btnMenu.setAttribute('aria-expanded', String(acoes.classList.toggle('aberto'))) }, '☰ Menu');
      const topo = h('div', {}, h('div', { class: 'marca logo' }, h('span', { class: 'logo-ico', 'aria-hidden': 'true' }, '🏆'), h('span', { class: 'logo-txt' }, 'Suporte League')), h('div', { class: 'bar' },
        h('div', { class: 'who' }, h('span', { class: 'ring', style: `--c:${N.atual.cor}` }, avatar(user, 52)),
          h('div', {}, h('div', {}, user.exibicao || user.nome), h('span', { class: 'nivel', style: `--c:${N.atual.cor}` }, '◆ ' + N.atual.nome))),
        h('div', { class: 'row' }, mesInput, btnMenu, acoes)));

      const nivelCard = h('div', { class: 'card' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, 'Nível da temporada'), h('span', { class: 'muted' }, N.proximo ? `${nf(N.faltam)} pts para ${N.proximo.nome}` : 'Nível máximo!')),
        h('div', { class: 'prog' }, h('span', { style: `width:${progresso}%;background:${N.atual.cor}` })),
        h('div', { class: 'row muted', style: 'justify-content:space-between;font-size:12px' }, d.niveis.map(n => h('span', {}, `${n.nome} ${n.min}`))),
        d.ajusteNiveis ? h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, `ℹ️ Neste mês os níveis foram ajustados para ${d.ajusteNiveis.dias} dias apurados (em vez de ${d.ajusteNiveis.base}).`) : '');

      if (!ultimo) {
        alvo.replaceChildren(topo, apelidoCard(), h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Ainda sem resultados em ' + mes.split('-').reverse().join('/') + '.'), h('p', { class: 'muted' }, 'Quando o primeiro dia for lançado, seus pontos e indicadores aparecem aqui.')), h('div', { style: 'margin-top:12px' }, window.Premiacao.cartao(d.premiacao, { avatar: window.UI.avatar })), h('div', { style: 'margin-top:12px' }, window.UI.muralCard(false)), nivelCard, conquistasGrid(d.conquistas));   // o mural não depende de já ter resultados no mês
        return;
      }

      const pos = d.posicao;
      const kpis = h('div', { class: 'kpis' },
        kpi('Pontos do dia', conta(ultimo.total, 1, 200), dataBR(ultimo.data)),
        kpi('Pontos do mês', conta(d.pontosMes, 1, 350), `${d.diasLancados} dia(s) lançado(s)` + (d.pontosDetalhe.sequencia || d.pontosDetalhe.bonus || d.pontosDetalhe.onus || d.pontosDetalhe.missao ? ` · base ${nf(d.pontosDetalhe.base)} + sequência ${nf(d.pontosDetalhe.sequencia)} + bônus ${nf(d.pontosDetalhe.bonus)}` + (d.pontosDetalhe.onus ? ` − ônus ${nf(Math.abs(d.pontosDetalhe.onus))}` : '') + (d.pontosDetalhe.missao ? ` + missão ${nf(d.pontosDetalhe.missao)}` : '') : '')),
        kpi('Sua posição', ord(pos.geral), `de ${pos.de} atendentes`),
        kpi('Posição em notas 5', ord(pos.notas5), 'no mês, entre o time'));

      const inds = h('div', { class: 'kpis' }, Scoring.indicadoresDe(metas).map(k => {
        const i = I[k], s = situacao(i, ultimo.valores[k]);
        return h('div', { class: 'card kpi' },
          h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, i.nome), s && h('span', { class: s[1] }, s[0])),
          h('div', { class: 'big' }, fmt(k, ultimo.valores[k])),
          h('div', { class: 'muted' }, (k === 'csat' && ultimo.pontos[k] == null ? `Meta ${fmt(k, i.meta)} · sem avaliações neste dia (peso redistribuído)` : `Meta ${fmt(k, i.meta)} · ${nf(ultimo.pontos[k])} pts`) + (ultimo.trava && ultimo.pontos[k] != null && (k === 'tma' || k === 'prod') ? ' (½ pela trava)' : '')),
          k === 'fcr' && ultimo.valores.os != null && ultimo.valores.registros > 0 ? h('div', { class: 'muted' }, `Dia: ${ultimo.valores.os} de ${ultimo.valores.registros} registros viraram OS → (${ultimo.valores.registros} − ${ultimo.valores.os}) ÷ ${ultimo.valores.registros} = ${nf((ultimo.valores.registros - ultimo.valores.os) / ultimo.valores.registros * 100, 1)}%`) : '',
          k === 'fcr' && mensal.os != null && mensal.osRegistros > 0 ? h('div', { class: 'muted' }, `Mês: ${mensal.os} OS em ${mensal.osRegistros} registros`) : '',
          h('div', { class: 'muted' }, k === 'qual' ? `Mês: ${fmt(k, mensal[k])}${ultimo.valores.registros != null ? ` · dia: ${ultimo.valores.registros} registros no IXC / ${ultimo.valores.prod} no OPA` : ''}` : `Mês: ${fmt(k, mensal[k])}${k === 'prod' ? ' /dia' : ''}`,
          k === 'fcr' ? h('div', { class: 'muted', style: 'font-size:11.5px' }, 'FCR = (registros − OS) ÷ registros') : ''));
      }));

      alvo.replaceChildren(topo, apelidoCard(), bannerFesta(novidades(d)),
        h('div', { class: 'sec' }, 'Resumo'), kpis, h('div', { style: 'margin-top:12px' }, nivelCard), h('div', { class: 'duas', style: 'margin-top:12px' }, sequenciaCard(d.sequencia, ultimo), bonusCard(d.bonusMes)), h('div', { style: 'margin-top:12px' }, window.Premiacao.cartao(d.premiacao, { avatar: window.UI.avatar })), h('div', { style: 'margin-top:12px' }, missaoCard(d.missao)), h('div', { style: 'margin-top:12px' }, window.UI.muralCard(false)),
        ultimo.trava ? h('div', { class: 'aviso', style: 'margin-top:12px' }, `No dia ${dataBR(ultimo.data)} o CSAT ficou abaixo de ${nf(metas.travaCsatMin, 1)}: o TMA valeu metade.`) : '',
        h('div', { class: 'sec' }, `Indicadores do último dia lançado (${dataBR(ultimo.data)})`), inds,
        h('div', { class: 'sec' }, `Consolidado do mês (${mes.split('-').reverse().join('/')} · ${mensal.dias} dia(s) lançado(s))`), consolidado(d),
        h('div', { class: 'sec' }, 'Dia a dia'), diaADia(d),
        h('div', { class: 'sec' }, 'Evolução diária (pontos por dia)'), h('div', { class: 'card' }, grafico(d.evolucao, metas.teto)),
        h('div', { class: 'sec' }, 'Suas avaliações de CSAT'),
        h('div', { class: 'duas' }, h('div', { class: 'card' }, h('b', {}, 'Dia ' + dataBR(ultimo.data)), barras(ultimo.notas)), h('div', { class: 'card' }, h('b', {}, 'Mês'), barras(d.notasMes))),
        conquistasGrid(d.conquistas));
    }

    async function carrega() {
      try { desenha(await api('GET', '/meu-painel?mes=' + mes)); }
      catch (e) { if (e.status === 401) location.reload(); else alvo.replaceChildren(h('p', { class: 'err' }, e.message)); }
    }
    await carrega();
  };
})();
