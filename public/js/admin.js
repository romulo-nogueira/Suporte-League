/* Suporte League — painel de administração. Carregado sob demanda (só quando o administrador abre o painel). */
(function () {
  'use strict';
  const { h, api, toast, nf, num, hoje, fmtMMSS, parseMMSS, avatar, CORES, perfilConteudo, muralCard, telaLogin } = window.UI;
  const S = Scoring;

  /* ---------- modal de administração ---------- */
  /** Administrador: um único botão ("Meu perfil") abre este painel; a 1ª aba é o perfil e as demais são as ferramentas de controle. */
  function abrirAdmin(user) {
    const prevFocus = document.activeElement;
    const abas = [['perfil', 'Meu perfil'], ['lanc', 'Lançamento de resultados'], ['ixc', 'Importar IXC'], ['cal', 'Dias do ranking'], ['geral', 'Visão geral'], ['ficha', 'Por atendente'], ['dash', 'Dashboard'], ['metas', 'Metas e regras'], ['bonus', 'Bônus e ônus'], ['missoes', 'Missões'], ['premios', 'Premiação'], ['mural', 'Mural'], ['acessos', 'Acessos'], ['atend', 'Atendentes']];
    const body = h('div', { class: 'm-body' });
    const tabs = h('div', { class: 'm-lateral', role: 'tablist', 'aria-orientation': 'vertical' });
    const GRUPOS = [['Você', ['perfil']], ['Operação', ['lanc', 'ixc', 'cal']], ['Análises', ['geral', 'ficha', 'dash']], ['Regras e prêmios', ['metas', 'bonus', 'missoes', 'premios']], ['Equipe e acesso', ['mural', 'acessos', 'atend']]];
    const ICONE = { perfil: '👤', lanc: '✍️', ixc: '📥', cal: '📅', geral: '📊', ficha: '🧑‍💼', dash: '📈', metas: '🎯', bonus: '🎁', missoes: '🚀', premios: '🏆', mural: '💬', acessos: '👀', atend: '👥' };
    const fechar = () => { ov.remove(); window.dispatchEvent(new Event('ranking:atualizar')); document.removeEventListener('keydown', onKey); prevFocus && prevFocus.focus && prevFocus.focus(); };
    const onKey = e => { if (e.key === 'Escape') fechar(); };
    /* celular: o menu vira uma gaveta aberta pelo botão ☰ (no computador fica fixo à esquerda) */
    const tituloAba = h('span', { class: 'm-aba' });
    const btnMenu = h('button', { class: 'btn m-menu', type: 'button', 'aria-label': 'Abrir menu', 'aria-expanded': 'false', onclick: () => menu() }, '☰');
    const menu = abrir => { const aberto = abrir === undefined ? !ov.firstChild.classList.contains('menu-aberto') : abrir; ov.firstChild.classList.toggle('menu-aberto', aberto); btnMenu.setAttribute('aria-expanded', String(aberto)); };
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) fechar(); } },
      h('div', { class: 'modal lat', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Meu perfil' },
        h('div', { class: 'm-head' }, btnMenu, h('h2', {}, 'Meu perfil'), tituloAba, h('button', { class: 'btn', type: 'button', style: 'margin-left:auto', onclick: async () => { try { await api('POST', '/logout'); } catch (e) { /* sai mesmo assim */ } location.replace('/'); } }, '🚪 Sair'), h('button', { class: 'x', 'aria-label': 'Fechar', onclick: fechar }, '×')), tabs, h('div', { class: 'm-fundo', onclick: () => menu(false) }), body));
    document.addEventListener('keydown', onKey);
    let fichaAbrir = null;   // ao clicar numa pessoa da Visão geral, abre a ficha dela
    const render = {
      perfil: async root => { root.replaceChildren(perfilConteudo(user, fechar, () => location.reload())); },
      lanc: abaLancamento, ixc: abaIxc, cal: abaCalendario, geral: r => window.Gerencial.visaoGeral(r, id => { fichaAbrir = id; ir('ficha'); }), ficha: r => { const id = fichaAbrir; fichaAbrir = null; return window.Gerencial.ficha(r, id); }, dash: r => window.Gerencial.dashboard(r), metas: abaMetas, premios: abaPremios, bonus: abaBonus, missoes: abaMissoes, mural: async root => { root.replaceChildren(muralCard(true)); }, acessos: abaAcessos, atend: abaAtendentes
    };
    function ir(id) {
      const nome = Object.fromEntries(abas), itens = [h('div', { class: 'nav-eu' }, avatar(user, 42), h('div', {}, h('b', {}, user.exibicao || user.nome), h('small', {}, 'Supervisão')))];
      for (const [grupo, ids] of GRUPOS) {
        itens.push(h('div', { class: 'nav-grupo', role: 'presentation' }, grupo));
        for (const k of ids) itens.push(h('button', { role: 'tab', type: 'button', 'aria-selected': String(k === id), onclick: () => ir(k) }, h('span', { 'aria-hidden': 'true' }, ICONE[k] || '•'), nome[k]));
      }
      tabs.replaceChildren(...itens);
      tituloAba.textContent = nome[id];
      menu(false);
      ov.firstChild.classList.toggle('largo', id === 'geral' || id === 'dash' || id === 'ficha');
      body.replaceChildren(h('p', { class: 'muted' }, 'Carregando…'));
      render[id](body).catch(e => { if (e.status === 401) { fechar(); telaLogin(); } else body.replaceChildren(h('p', { class: 'err' }, e.message)); });
    }
    document.body.append(ov);
    ir('perfil');
  }

  /* ---------- mural do time: escrever e apagar os próprios recados (moderar = true: o administrador destaca e apaga qualquer um) ---------- */

  async function abaIxc(root) {
    const a = await api('GET', '/admin/atendentes');
    const atend = a.atendentes.filter(x => x.ativo);
    const dataBR = d => d.split('-').reverse().join('/'), msg = h('div'), area = h('div');
    const arq = h('input', { type: 'file', accept: '.csv,text/csv', 'aria-label': 'Arquivo CSV do IXC' });
    const lerArquivo = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('Não consegui ler o arquivo.')); r.readAsText(f, 'utf-8'); });

    arq.addEventListener('change', async () => {
      area.replaceChildren(); msg.replaceChildren();
      if (!arq.files[0]) return;
      try {
        const r = window.IXC.agregar(await lerArquivo(arq.files[0]));
        if (r.erro) { msg.replaceChildren(h('p', { class: 'err' }, r.erro)); return; }
        if (!r.linhas.length) { msg.replaceChildren(h('p', { class: 'err' }, 'Nenhum registro com colaborador e data neste arquivo.')); return; }
        mostrar(r);
      } catch (e) { msg.replaceChildren(h('p', { class: 'err' }, e.message)); }
    });

    function mostrar(r) {
      const nomes = [...new Set(r.linhas.map(l => l.nome))].sort((x, y) => x.localeCompare(y, 'pt-BR'));
      const sug = window.IXC.sugerir(nomes, atend), sel = {};
      const datas = [...new Set(r.linhas.map(l => l.data))].sort();
      let guardada = ''; try { guardada = localStorage.getItem('suporte-league:ixc-desde') || ''; } catch (e) { /* sem armazenamento */ }
      const desde = h('input', { type: 'date', value: guardada >= datas[0] && guardada <= datas[datas.length - 1] ? guardada : datas[0], min: datas[0], max: datas[datas.length - 1], 'aria-label': 'Importar a partir do dia' });
      const incluidas = () => r.linhas.filter(l => !desde.value || l.data >= desde.value);   // dias antes da data escolhida não entram
      const tot = n => incluidas().filter(l => l.nome === n).reduce((s, l) => ({ t: s.t + l.total, o: s.o + l.semOs }), { t: 0, o: 0 });
      const celulas = {};
      const linhas = nomes.map(n => {
        const t = tot(n);
        celulas[n] = [h('td', {}, t.t), h('td', {}, t.t - t.o), h('td', {}, t.t ? nf(t.o / t.t * 100, 1) + '%' : '–')];
        sel[n] = h('select', { 'aria-label': 'Atendente para ' + n }, h('option', { value: '' }, '— ignorar —'), atend.map(u => h('option', { value: u.id, selected: sug[n] === u.id }, u.exibicao + (u.exibicao !== u.nome ? ' · ' + u.nome : ''))));
        return h('tr', {}, h('td', { style: 'text-align:left' }, n), celulas[n][0], celulas[n][1], celulas[n][2], h('td', { style: 'text-align:left;min-width:230px' }, sel[n]));
      });
      const importar = async () => {
        const vinculos = {}; for (const n of nomes) if (sel[n].value) vinculos[n] = sel[n].value;
        if (!Object.keys(vinculos).length) { toast('Escolha ao menos um atendente.'); return; }
        const usados = incluidas().filter(l => vinculos[l.nome]);
        if (!usados.length) { toast('Nenhum registro a partir do dia escolhido.'); return; }
        try { localStorage.setItem('suporte-league:ixc-desde', desde.value); } catch (e) { /* ok */ }
        btn.disabled = true;
        try {
          const o = await api('POST', '/admin/ixc/importar', { linhas: usados, vinculos });
          msg.replaceChildren(h('div', { class: 'aviso' }, h('b', {}, 'Importação concluída. '), `${o.guardados} registro(s) de dia por pessoa em ${o.dias} dia(s), ${o.pessoas} pessoa(s). ${o.recalculados} lançamento(s) já existentes foram atualizados (FCR, registros e pontos). Os demais dias ficam guardados e preenchem o formulário quando você lançar o dia.`, o.erros.length ? h('div', { class: 'err' }, o.erros.join(' · ')) : ''));
          toast('Base do IXC importada.');
        } catch (e) { msg.replaceChildren(h('p', { class: 'err' }, e.message)); }
        btn.disabled = false;
      };
      const btn = h('button', { class: 'btn primary', type: 'button', onclick: importar }, 'Importar para os atendentes escolhidos');
      const resumo = h('p', { class: 'muted', style: 'margin:6px 0 0' });
      const atualiza = () => {
        for (const n of nomes) { const t = tot(n); celulas[n][0].textContent = t.t; celulas[n][1].textContent = t.t - t.o; celulas[n][2].textContent = t.t ? nf(t.o / t.t * 100, 1) + '%' : '–'; }
        const inc = incluidas(), dias = new Set(inc.map(l => l.data)).size, ant = datas.filter(d => d < desde.value).length;
        const reg = inc.reduce((a, l) => a + l.total, 0), os = inc.reduce((a, l) => a + l.total - l.semOs, 0);
        resumo.textContent = `Total: ${reg} registros, ${os} viraram OS. Entram ${dias} dia(s)${desde.value ? ` (de ${dataBR(desde.value)} em diante)` : ''}${ant ? `; ${ant} dia(s) anteriores ficam de fora` : ''}.`;
      };
      desde.addEventListener('change', atualiza);
      area.replaceChildren(
        h('p', { class: 'muted' }, `${r.total} registros de ${dataBR(datas[0])} a ${dataBR(datas[datas.length - 1])} · ${nomes.length} colaboradores${r.semColaborador ? ` · ${r.semColaborador} registro(s) sem colaborador (ignorados)` : ''}. Confira quem é quem; o vínculo fica salvo para as próximas importações.`),
        h('label', { class: 'f', style: 'max-width:230px;margin:0' }, 'Importar a partir do dia', desde), resumo,
        h('table', { class: 'tbl-esq', style: 'margin-top:10px' }, h('thead', {}, h('tr', {}, h('th', {}, 'Colaborador no IXC'), h('th', {}, 'Registros'), h('th', {}, 'Viraram OS'), h('th', {}, 'FCR'), h('th', {}, 'Atendente'))), h('tbody', {}, linhas)),
        h('div', { class: 'row end', style: 'margin-top:12px' }, btn));
      atualiza();
    }

    root.replaceChildren(
      h('p', { style: 'margin:0 0 6px' }, h('b', {}, 'Importar a base do IXC')),
      h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Escolha o CSV exportado do IXC. O sistema conta, por colaborador e por dia, os registros feitos e o FCR, calculado assim: FCR = (registros − OS) ÷ registros × 100, ou seja, a porcentagem dos registros que não viraram OS. O arquivo é lido no seu navegador; só os totais são enviados. Nada é apagado.'),
      arq, h('div', { style: 'margin-top:12px' }, msg), area);
  }

  /* ----- premiação do mês: prêmios por colocação (até 10), cada um com chave de ativação ----- */
  /* ---------- aba "Acessos": quem está online, quantos acessos e o uso por pessoa ---------- */
  /* ---------- calendário do ranking: escolhe quais dias entram no cálculo (pontos, pódio e painéis) ---------- */
  async function abaCalendario(root) {
    let mes = hoje().slice(0, 7), salvo = [], marcados = new Set(), dados = {}, desdeDia = 1;
    const box = h('div');
    const dataBR = d => d.split('-').reverse().join('/');
    async function carrega() {
      const c = await api('GET', '/admin/calendario?mes=' + mes);
      salvo = c.excluidos; marcados = new Set(c.excluidos); dados = Object.fromEntries(c.dias.map(d => [d.data, d]));
      desenha();
    }
    const alterado = () => marcados.size !== salvo.length || salvo.some(d => !marcados.has(d));
    function desenha() {
      const [a, m] = mes.split('-').map(Number), total = new Date(a, m, 0).getDate(), inicio = new Date(a, m - 1, 1).getDay();
      const dia = n => mes + '-' + String(n).padStart(2, '0');
      const celulas = Array.from({ length: inicio }, () => h('span', { class: 'cal-vazio' }));
      for (let n = 1; n <= total; n++) {
        const d = dia(n), x = dados[d], fora = marcados.has(d);
        celulas.push(h('button', { type: 'button', class: 'cal-dia' + (fora ? ' fora' : '') + (x ? '' : ' sem'), 'aria-pressed': String(fora),
          'aria-label': `${dataBR(d)}: ${fora ? 'não conta no ranking' : 'conta no ranking'}`, title: x ? `${x.lancamentos} lançamento(s) · ${x.ixc} linha(s) da base do IXC` : 'Sem lançamentos neste dia',
          onclick: () => { if (fora) marcados.delete(d); else marcados.add(d); desenha(); } },
          h('b', {}, String(n)), h('small', {}, x ? `${x.lancamentos} lanç.` : '–')));
      }
      const contam = Object.keys(dados).filter(d => !marcados.has(d)).length;
      const aPartir = h('select', { 'aria-label': 'Considerar a partir do dia', onchange: e => { desdeDia = Number(e.target.value); } }, Array.from({ length: total }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === desdeDia }, 'dia ' + (i + 1))));
      box.replaceChildren(
        h('div', { class: 'row', style: 'align-items:end;gap:12px;flex-wrap:wrap' },
          h('label', { class: 'f', style: 'margin:0;max-width:190px' }, 'Mês', h('input', { type: 'month', value: mes, max: hoje().slice(0, 7), onchange: e => { if (e.target.value) { mes = e.target.value; carrega().catch(erroTela); } } })),
          h('label', { class: 'f', style: 'margin:0' }, 'Considerar a partir do', aPartir),
          h('button', { class: 'btn', type: 'button', onclick: () => { const n = Number(aPartir.value); marcados = new Set(Array.from({ length: n - 1 }, (_, i) => dia(i + 1))); desenha(); } }, 'Aplicar'),
          h('button', { class: 'btn', type: 'button', onclick: () => { marcados = new Set(); desenha(); } }, 'Todos os dias contam')),
        h('p', { class: 'muted' }, 'Toque nos dias para tirá-los do cálculo (pontos, pódio, painéis e conquistas). Os lançamentos continuam guardados e voltam a valer se você desmarcar o dia.'),
        h('div', { class: 'cal' }, ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map(x => h('span', { class: 'cal-sem' }, x)), celulas),
        h('div', { class: 'row', style: 'align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px' },
          h('span', { class: 'muted' }, `${contam} dia(s) com lançamento contam · ${marcados.size} desconsiderado(s)` + (marcados.size ? ': ' + [...marcados].sort().map(d => d.slice(8)).join(', ') : '')),
          h('span', { style: 'margin-left:auto' }),
          alterado() ? h('span', { class: 'tag' }, 'alterações não salvas') : '',
          h('button', { class: 'btn primary', type: 'button', disabled: !alterado(), onclick: salvar }, 'Salvar calendário')),
        h('div', { class: 'card', style: 'margin-top:12px' }, h('b', {}, 'Recalcular o FCR'),
          h('p', { class: 'muted' }, 'Refaz o FCR e os pontos dos lançamentos do mês com a base do IXC importada (FCR = registros sem OS ÷ registros). Use depois de importar uma base nova ou corrigida.'),
          h('button', { class: 'btn', type: 'button', onclick: recalcular }, 'Recalcular FCR deste mês')));
    }
    async function salvar() {
      try { await api('PUT', '/admin/calendario', { mes, excluidos: [...marcados].sort() }); toast('Calendário salvo. O ranking já usa os dias escolhidos.'); await carrega(); } catch (e) { toast(e.message); }
    }
    async function recalcular() {
      if (alterado() && !confirm('Há alterações não salvas no calendário. Recalcular mesmo assim?')) return;
      try {
        const r = await api('POST', '/admin/calendario/recalcular-fcr', { mes });
        toast(`FCR recalculado: ${r.recalculados} lançamento(s) atualizado(s), ${r.iguais} já estavam certos` + (r.semLancamento ? `, ${r.semLancamento} linha(s) da base sem lançamento` : '') + (r.erros.length ? `. Erros: ${r.erros.length}` : '.'));
      } catch (e) { toast(e.message); }
    }
    const erroTela = e => box.replaceChildren(h('p', { class: 'err' }, e.message));
    root.replaceChildren(box);
    await carrega();
  }

  async function abaAcessos(root) {
    let mes = hoje().slice(0, 7), timer = null;
    const box = h('div');
    const quando = iso => {
      if (!iso) return 'nunca acessou';
      const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
      if (min < 2) return 'agora há pouco'; if (min < 60) return 'há ' + min + ' min';
      const d = new Date(iso), h0 = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      return Date.parse(iso) >= new Date().setHours(0, 0, 0, 0) ? 'hoje ' + h0 : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + h0;
    };
    const visto = seg => seg < 90 ? 'agora' : 'há ' + Math.round(seg / 60) + ' min';
    async function carrega() {
      const d = await api('GET', '/admin/acessos?mes=' + mes);
      const kpi = (t, v, ex) => h('div', { class: 'card kpi' }, h('div', { class: 'muted' }, t), h('div', { class: 'big' }, String(v)), h('div', { class: 'muted', style: 'font-size:12px' }, ex || ''));
      const max = Math.max(1, ...d.porDia.map(x => x.acessos));
      const barras = d.porDia.length ? h('div', { style: 'display:flex;align-items:flex-end;gap:4px;height:84px;padding:4px 2px 0;overflow-x:auto', role: 'img', 'aria-label': 'Acessos por dia' },
        d.porDia.map(x => h('div', { style: 'flex:0 0 26px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%', title: `${x.data.split('-').reverse().join('/')}: ${x.acessos} acesso(s), ${x.pessoas} pessoa(s) logada(s), ${x.visitantes} visitante(s)` },
          h('span', { style: 'font-size:10px;color:var(--muted)' }, String(x.acessos)),
          h('div', { style: `width:100%;border-radius:4px 4px 0 0;background:var(--accent);height:${Math.max(4, Math.round(x.acessos / max * 52))}px` }),
          h('span', { style: 'font-size:10px;color:var(--muted)' }, x.data.slice(8))))) : h('p', { class: 'muted' }, 'Ainda não há acessos registrados neste mês.');
      const linhaOn = p => h('div', { class: 'row', style: 'align-items:center;gap:10px;padding:6px 0' }, avatar({ nome: p.nome, exibicao: p.nome, avatar: p.avatar }, 34),
        h('b', {}, p.nome), p.papel === 'admin' ? h('span', { class: 'tag' }, 'supervisão') : (p.real && p.real !== p.nome ? h('span', { class: 'muted' }, p.real) : ''), h('span', { style: 'margin-left:auto;font-size:12px;color:var(--good)' }, '● ' + visto(p.visto)));
      const pessoas = [...d.pessoas].sort((a, b) => (b.ultimo || '').localeCompare(a.ultimo || '') || a.nome.localeCompare(b.nome, 'pt-BR'));
      box.replaceChildren(
        h('div', { class: 'row', style: 'align-items:center;gap:10px;margin-bottom:10px' }, h('label', { class: 'f', style: 'margin:0' }, 'Mês ', h('input', { type: 'month', value: mes, 'aria-label': 'Mês', onchange: async e => { if (e.target.value) { mes = e.target.value; try { await carrega(); } catch (er) { toast(er.message); } } } })),
          h('span', { class: 'muted', style: 'font-size:12px' }, 'Atualiza sozinho a cada 30 segundos.')),
        h('div', { class: 'kpis' },
          kpi('Online agora', d.online.length, d.online.length === 1 ? 'pessoa logada' : 'pessoas logadas'),
          kpi('Visitantes sem login', d.visitantesOnline, 'TV e links abertos agora'),
          kpi('Acessos hoje', d.hoje.acessos, d.hoje.pessoas + ' pessoa(s) logada(s) · ' + d.hoje.visitantes + ' visitante(s)'),
          kpi('Acessos no mês', d.total, 'desde o dia 1º')),
        h('div', { class: 'sec' }, 'Quem está online agora'),
        d.online.length ? h('div', {}, d.online.map(linhaOn)) : h('p', { class: 'muted' }, 'Ninguém logado neste momento.'),
        h('div', { class: 'sec' }, 'Acessos por dia'), barras,
        h('div', { class: 'sec' }, 'Uso por atendente'),
        h('p', { class: 'muted', style: 'margin:0 0 6px;font-size:12px' }, 'Acesso = abrir a plataforma (uma vez por aba aberta). Quem aparece como “nunca acessou” ainda não entrou neste mês.'),
        h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl-esq' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Atendente'), h('th', {}, 'Último acesso'), h('th', { class: 'dir' }, 'Dias no mês'), h('th', { class: 'dir' }, 'Acessos'))),
          h('tbody', {}, pessoas.map(p => h('tr', {}, h('td', {}, h('div', { class: 'row', style: 'align-items:center;gap:8px' }, avatar({ nome: p.nome, exibicao: p.nome, avatar: p.avatar }, 22), h('span', {}, p.nome, p.real && p.real !== p.nome ? h('span', { class: 'muted', style: 'font-size:.85em;margin-left:6px' }, p.real) : ''))),
            h('td', { style: p.ultimo ? '' : 'color:var(--bad)' }, quando(p.ultimo)), h('td', { class: 'dir' }, String(p.dias)), h('td', { class: 'dir' }, String(p.acessos))))))));
    }
    await carrega();
    root.replaceChildren(box);
    timer = setInterval(() => { if (!box.isConnected) return clearInterval(timer); carrega().catch(() => {}); }, 30000);
  }

  async function abaPremios(root) {
    let mes = hoje().slice(0, 7), itens = [], info = null;
    async function carregar() {
      info = await api('GET', '/admin/premios?mes=' + mes);
      // sem nada definido ainda: sugere os três primeiros lugares, todos ativos
      itens = (info.definido ? info.itens : [1, 2, 3].map(pos => ({ pos, icone: info.icones[0], titulo: '', descricao: '', ativo: true }))).map(i => ({ ...i }));
    }
    const proxima = () => { for (let p = 1; p <= info.max; p++) if (!itens.some(i => i.pos === p)) return p; return 0; };
    function desenha() {
      itens.sort((x, y) => x.pos - y.pos);
      const msg = h('p', { class: 'err', role: 'alert' });
      const cartoes = itens.map(i => {
        const ico = h('span', { style: 'font-size:34px' }, i.icone);
        const grade = h('div', { class: 'emojis' }, info.icones.map(e => h('button', { type: 'button', class: 'bn', 'aria-pressed': String(i.icone === e), 'aria-label': 'Ícone ' + e, style: 'font-size:20px', onclick: () => { i.icone = e; ico.textContent = e; grade.querySelectorAll('button').forEach(bt => bt.setAttribute('aria-pressed', String(bt.textContent === e))); } }, e)));
        const sel = h('select', { 'aria-label': 'Colocação', onchange: () => { i.pos = Number(sel.value); desenha(); } },
          Array.from({ length: info.max }, (_, k) => k + 1).map(p => h('option', { value: p, selected: p === i.pos, disabled: p !== i.pos && itens.some(x => x.pos === p) }, p + 'º lugar')));
        const chave = h('input', { type: 'checkbox', role: 'switch', checked: i.ativo, 'aria-label': 'Prêmio ativo', onchange: () => { i.ativo = chave.checked; desenha(); } });
        const titulo = h('input', { type: 'text', maxlength: '40', value: i.titulo, placeholder: 'Ex.: Vale-presente de R$ 100', oninput: () => { i.titulo = titulo.value; } });
        const desc = h('input', { type: 'text', maxlength: '120', value: i.descricao, placeholder: 'Ex.: Para usar onde quiser', oninput: () => { i.descricao = desc.value; } });
        return h('div', { class: 'card prem-adm' + (i.ativo ? '' : ' off'), style: 'padding:14px' },
          h('div', { class: 'row', style: 'justify-content:space-between;gap:10px;flex-wrap:wrap' },
            h('div', { class: 'row', style: 'gap:10px' }, sel, h('label', { class: 'sw', title: i.ativo ? 'Ativo: aparece para o time' : 'Desativado: o time não vê este prêmio' }, chave, h('span'), h('b', {}, i.ativo ? 'Ativo' : 'Desativado'))),
            h('div', { class: 'row', style: 'gap:10px' }, ico, h('button', { class: 'btn danger', type: 'button', 'aria-label': 'Remover prêmio', onclick: () => { itens = itens.filter(x => x !== i); desenha(); } }, '🗑 Remover'))),
          i.ativo ? '' : h('div', { class: 'muted', style: 'font-size:12px;margin:6px 0 0' }, 'Desativado: fica guardado aqui, mas não aparece no ranking nem na área dos atendentes.'),
          h('label', { class: 'f' }, 'Nome do prêmio', titulo), h('label', { class: 'f' }, 'Descrição (opcional)', desc), h('div', { class: 'muted', style: 'font-size:12px;margin-bottom:4px' }, 'Ícone'), grade);
      });
      const ativos = itens.filter(i => i.ativo).map(i => i.pos + 'º').join(', ');
      const salvar = async () => {
        msg.textContent = '';
        try { await api('PUT', '/admin/premios', { mes, itens: itens.map(i => ({ pos: i.pos, icone: i.icone, titulo: i.titulo, descricao: i.descricao, ativo: i.ativo })) }); toast('Premiação salva.'); window.dispatchEvent(new Event('ranking:atualizar')); await carregar(); desenha(); }
        catch (e) { msg.textContent = e.message; }
      };
      const inp = h('input', { type: 'month', value: mes, 'aria-label': 'Mês', onchange: async () => { if (inp.value) { mes = inp.value; try { await carregar(); desenha(); } catch (e) { toast(e.message); } } } });
      const novo = h('button', { class: 'btn', type: 'button', disabled: !proxima(), onclick: () => { itens.push({ pos: proxima(), icone: info.icones[0], titulo: '', descricao: '', ativo: true }); desenha(); } }, '+ Adicionar prêmio');
      root.replaceChildren(
        h('p', { style: 'margin:0 0 6px' }, h('b', {}, 'Premiação do mês')),
        h('p', { class: 'muted', style: 'margin:0 0 10px' }, `Cadastre até ${info.max} prêmios, um por colocação, e use a chave para ativar ou desativar cada um. Só os ativos aparecem para o time, no ranking (com contagem regressiva e hall da fama) e na área de cada atendente. O que você salvar vale para este mês e para os seguintes, até você mudar.`),
        h('div', { class: 'row', style: 'align-items:end;gap:12px;margin-bottom:12px;flex-wrap:wrap' }, h('label', { class: 'f', style: 'margin:0;max-width:190px' }, 'A partir de', inp), novo,
          h('span', { class: 'muted' }, (info.definido ? (info.desde === mes ? 'Definida para este mês. ' : `Valendo a de ${info.desde.split('-').reverse().join('/')}; salvar cria uma nova a partir deste mês. `) : 'Ainda não há prêmios salvos. ') + (ativos ? `Ativos: ${ativos} lugar.` : 'Nenhum prêmio ativo.'))),
        itens.length ? h('div', { class: 'grid-dash', style: 'margin-top:0' }, cartoes) : h('p', { class: 'muted' }, 'Nenhum prêmio cadastrado. Use “+ Adicionar prêmio”.'), msg,
        h('div', { class: 'row end', style: 'margin-top:12px' }, h('button', { class: 'btn primary', type: 'button', onclick: salvar }, 'Salvar premiação')));
    }
    await carregar(); desenha();
  }

  /* ----- aba 1: lançamento ----- */
  async function abaLancamento(root) {
    const L = { data: hoje(), atendentes: [], lanc: new Map(), config: null, sel: null };
    const el = {};

    async function carregar() {
      const [a, d] = await Promise.all([api('GET', '/admin/atendentes'), api('GET', '/admin/lancamentos?data=' + L.data)]);
      L.atendentes = a.atendentes.filter(x => x.ativo);
      L.config = d.config;
      L.lanc = new Map(d.lancamentos.map(l => [l.userId, l]));
      L.ixc = new Map((d.ixc || []).map(x => [x.userId, x]));   // base do IXC importada: preenche FCR e registros
      if (!L.sel || !L.atendentes.some(x => x.id === L.sel)) L.sel = (L.atendentes.find(x => !L.lanc.has(x.id)) || L.atendentes[0] || {}).id || null;
    }

    function desenhaLista() {
      const feitos = L.atendentes.filter(a => L.lanc.has(a.id)).length;
      el.resumo.textContent = `${feitos} de ${L.atendentes.length} lançados`;
      el.lista.replaceChildren(...L.atendentes.map(a => h('button', { type: 'button', 'aria-current': String(a.id === L.sel), onclick: () => { L.sel = a.id; desenhaLista(); desenhaForm(); } },
        avatar(a, 26), h('span', { class: 'nm', title: a.nome }, a.exibicao), h('span', { class: 'tag' + (L.lanc.has(a.id) ? ' ok' : '') }, L.lanc.has(a.id) ? '✓ ' + nf(L.lanc.get(a.id).total) : 'falta'))));
      if (!L.atendentes.length) el.lista.replaceChildren(h('p', { class: 'muted' }, 'Nenhum atendente ativo. Cadastre na aba “Atendentes”.'));
    }

    function lerForm() {
      const notas = {}; for (const k of [1, 2, 3, 4, 5]) notas[k] = el['n' + k].value === '' ? 0 : num(el['n' + k].value);
      const mm = el.min.value === '' ? 0 : num(el.min.value), ss = el.seg.value === '' ? 0 : num(el.seg.value);
      return { tmaSeg: el.min.value === '' && el.seg.value === '' ? NaN : mm * 60 + ss, notas, fcr: num(el.fcr.value), atend: num(el.atend.value), registros: num(el.registros.value) };
    }

    function previa() {
      const e = lerForm(), c = S.calcular(L.config, e), I = L.config.indicadores;
      if (!c || !Number.isInteger(e.atend) || e.atend < 1 || !Number.isInteger(e.registros) || e.registros < 0) {
        el.previa.replaceChildren(h('p', { class: 'muted' }, 'Preencha todos os campos para ver a prévia dos pontos.'));
        el.salvar.disabled = true; return;
      }
      el.salvar.disabled = false;
      const tot = soma5(e.notas);
      el.previa.replaceChildren(
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('div', {}, h('div', { class: 'muted' }, 'Pontos do dia'), h('div', { class: 'tot' }, nf(c.total))), h('div', { class: 'muted' }, c.semCsat ? 'Sem avaliações de CSAT' : `CSAT médio ${nf(c.csatMedia, 2)} (${tot} avaliações)`)),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Indicador'), h('th', {}, 'Resultado'), h('th', {}, 'Meta'), h('th', {}, 'Pontos'), h('th', {}, 'Peso'))),
          h('tbody', {}, S.indicadoresDe(L.config).map(k => h('tr', {}, h('td', {}, I[k].nome), h('td', {}, c.semCsat && k === 'csat' ? '–' : fmtVal(k, c.valores[k])), h('td', {}, fmtVal(k, I[k].meta)),
            h('td', {}, c.semCsat && k === 'csat' ? '–' : nf(c.pontos[k]) + (c.trava && (k === 'tma' || k === 'prod') ? ' ½' : '')), h('td', {}, c.semCsat && k === 'csat' ? 'redistribuído' : I[k].peso + '%'))))),
        c.semCsat && h('div', { class: 'aviso' }, 'Sem avaliações de CSAT neste dia: os pontos contam só os demais indicadores, com o peso do CSAT redistribuído entre eles. A trava de CSAT não se aplica.') ||
        c.trava && h('div', { class: 'aviso' }, `Trava de qualidade: CSAT abaixo de ${nf(L.config.travaCsatMin, 1)}, então o TMA vale metade (½).`) || '');
    }
    const soma5 = n => [1, 2, 3, 4, 5].reduce((s, k) => s + (n[k] || 0), 0);
    const fmtVal = (k, v) => k === 'tma' ? fmtMMSS(v) : k === 'csat' ? nf(v, 2) : k === 'fcr' || k === 'qual' ? nf(v, 1) + '%' : nf(v, 0);

    function desenhaForm() {
      const u = L.atendentes.find(a => a.id === L.sel);
      if (!u) { el.form.replaceChildren(); return; }
      const reg = L.lanc.get(u.id);
      const campo = (id, rotulo, attrs) => { el[id] = h('input', { type: 'number', inputmode: 'decimal', oninput: previa, ...attrs }); return h('label', { class: 'f' }, rotulo, el[id]); };
      el.form.replaceChildren(
        h('div', { class: 'row', style: 'margin-bottom:12px' }, avatar(u, 40), h('div', {}, h('b', {}, u.exibicao), u.exibicao !== u.nome ? h('span', { class: 'muted' }, ' · ' + u.nome) : '', h('div', { class: 'muted' }, reg ? 'Já lançado — salvar substitui o lançamento.' : 'Sem lançamento nesta data.'), !reg && L.ixc.has(u.id) ? h('div', { class: 'good', style: 'font-size:12px' }, '✓ FCR e registros preenchidos pela base do IXC importada') : '')),
        h('div', { class: 'sec' }, 'TMA (tempo médio de atendimento)'),
        h('div', { class: 'mmss' }, (el.min = h('input', { type: 'number', min: '0', inputmode: 'numeric', 'aria-label': 'Minutos', oninput: previa })), h('span', { class: 'muted' }, 'min'),
          (el.seg = h('input', { type: 'number', min: '0', max: '59', inputmode: 'numeric', 'aria-label': 'Segundos', oninput: previa })), h('span', { class: 'muted' }, 'seg')),
        h('div', { class: 'sec' }, 'CSAT — quantidade de avaliações por nota'),
        h('div', { class: 'notas' }, [5, 4, 3, 2, 1].map(k => campo('n' + k, 'Nota ' + k, { min: '0', step: '1' }))),
        h('div', { class: 'sec' }, 'FCR'),
        h('div', { class: 'grid2' }, campo('fcr', 'FCR (%)', { min: '0', max: '100', step: 'any' })),
        (el.osInfo = h('div', { class: 'aviso', style: 'margin-top:8px' })),
        h('div', { class: 'sec' }, 'Qualidade de registro (OPA × IXC)'),
        h('div', { class: 'grid2' }, campo('atend', 'Volume atendido no OPA', { min: '1', step: '1' }), campo('registros', 'Registros feitos no IXC', { min: '0', step: '1' })),
        (el.previa = h('div', { class: 'prev' })),
        h('div', { class: 'row end' },
          reg ? h('button', { class: 'btn danger', type: 'button', onclick: remover }, 'Excluir lançamento') : null,
          (el.salvar = h('button', { class: 'btn primary', type: 'button', onclick: salvar }, 'Salvar e ir para o próximo'))));
      if (reg) {
        el.min.value = Math.floor(reg.tmaSeg / 60); el.seg.value = Math.round(reg.tmaSeg % 60);
        for (const k of [1, 2, 3, 4, 5]) el['n' + k].value = reg.notas[k];
        el.fcr.value = reg.fcr; el.atend.value = reg.atend; el.registros.value = reg.registros != null ? reg.registros : '';
      }
      const doIxc = L.ixc.get(u.id);   // com a base do IXC importada, FCR e registros vêm dela (e não podem ser digitados)
      if (doIxc) { el.fcr.value = doIxc.fcr; el.registros.value = doIxc.registros; }
      el.fcr.readOnly = el.registros.readOnly = !!doIxc;
      const base = L.ixc.get(u.id) || (reg && reg.os != null ? { registros: reg.registros, semOs: reg.registros - reg.os } : null);
      if (base) el.osInfo.replaceChildren(h('b', {}, `${base.registros - base.semOs} de ${base.registros} registros viraram OS. `), `FCR = (registros − OS) ÷ registros × 100 = (${base.registros} − ${base.registros - base.semOs}) ÷ ${base.registros} × 100 = ${nf(base.semOs / base.registros * 100, 1)}%`);
      else el.osInfo.hidden = true;
      previa();
    }

    async function salvar() {
      const e = lerForm();
      el.salvar.disabled = true;
      try {
        const r = await api('PUT', '/admin/lancamentos', { data: L.data, userId: L.sel, ...e });
        L.lanc.set(L.sel, r.entrada);
        const nome = L.atendentes.find(a => a.id === L.sel).exibicao;
        const prox = L.atendentes.find(a => !L.lanc.has(a.id));
        toast(`Salvo: ${nome} — ${nf(r.entrada.total)} pontos.`);
        if (prox) L.sel = prox.id;
        desenhaLista(); desenhaForm();
      } catch (err) { toast(err.message); el.salvar.disabled = false; }
    }
    async function remover() {
      if (!confirm('Excluir o lançamento deste atendente nesta data?')) return;
      await api('DELETE', `/admin/lancamentos?data=${L.data}&userId=${L.sel}`);
      L.lanc.delete(L.sel); desenhaLista(); desenhaForm(); toast('Lançamento excluído.');
    }

    el.data = h('input', { type: 'date', value: L.data, max: '2100-01-01', onchange: async () => { if (!el.data.value) return; L.data = el.data.value; await carregar(); desenhaLista(); desenhaForm(); } });
    el.resumo = h('span', { class: 'muted' }); el.lista = h('div', { class: 'lista' }); el.form = h('div');
    await carregar();
    root.replaceChildren(h('div', { class: 'split' },
      h('div', {}, h('label', { class: 'f' }, 'Data', el.data), h('div', { style: 'margin:10px 0 6px' }, el.resumo), el.lista), el.form));
    desenhaLista(); desenhaForm();
  }

  /* ----- níveis da temporada: ajuste automático pelos dias apurados no mês ----- */
  function cartaoNiveis() {
    const box = h('div', { class: 'card', style: 'padding:14px' });
    let mes = hoje().slice(0, 7), tick = 0;
    async function desenha() {
      const d = await api('GET', '/admin/niveis?mes=' + mes);
      const dias = h('input', { type: 'number', min: '1', max: '31', step: '1', value: d.dias || '', placeholder: 'sem ajuste', 'aria-label': 'Dias apurados no mês' });
      const base = h('input', { type: 'number', min: '5', max: '31', step: '1', value: d.base, 'aria-label': 'Dias de um mês completo' });
      const msg = h('p', { class: 'err', role: 'alert' }), tabela = h('div');
      const mostra = (lista) => tabela.replaceChildren(h('table', { class: 'tbl-esq' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nível'), h('th', {}, 'Pontos no mês completo'), h('th', {}, 'Pontos neste mês'))),
        h('tbody', {}, lista.padrao.map((n, i) => h('tr', {}, h('td', { style: `color:${n.cor};font-weight:700` }, '◆ ' + n.nome), h('td', {}, nf(n.min, 0)), h('td', { style: 'font-weight:700' }, nf(lista.ajustado[i].min, 0)))))));
      mostra(d);
      const previa = async () => { const mine = ++tick; try { const r = await api('GET', `/admin/niveis?mes=${mes}&dias=${encodeURIComponent(dias.value)}&base=${encodeURIComponent(base.value)}`); if (mine === tick) { msg.textContent = ''; mostra(r); } } catch (e) { msg.textContent = e.message; } };
      dias.addEventListener('input', previa); base.addEventListener('input', previa);
      const salvar = async (semAjuste) => {
        msg.textContent = '';
        try { await api('PUT', '/admin/niveis', { mes, dias: semAjuste ? null : dias.value, base: base.value }); toast(semAjuste ? 'Níveis voltaram ao padrão.' : 'Níveis ajustados.'); window.dispatchEvent(new Event('ranking:atualizar')); await desenha(); }
        catch (e) { msg.textContent = e.message; }
      };
      const mesInp = h('input', { type: 'month', value: mes, 'aria-label': 'Mês', onchange: async () => { if (mesInp.value) { mes = mesInp.value; try { await desenha(); } catch (e) { toast(e.message); } } } });
      box.replaceChildren(
        h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Se o mês começou no meio (ou só alguns dias valem), informe quantos dias serão apurados. Os pontos de cada nível diminuem na mesma proporção: pontos × dias apurados ÷ dias de um mês completo. Vale para o ranking, a área do atendente e as conquistas Ouro e Diamante daquele mês.'),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Mês', mesInp), h('label', { class: 'f' }, 'Dias apurados neste mês', dias), h('label', { class: 'f' }, 'Dias de um mês completo (referência)', base)),
        tabela, msg,
        h('div', { class: 'row end', style: 'margin-top:10px' }, d.dias ? h('button', { class: 'btn', type: 'button', onclick: () => salvar(true) }, 'Remover ajuste') : null, h('button', { class: 'btn primary', type: 'button', onclick: () => salvar(false) }, 'Salvar ajuste')));
    }
    desenha().catch(e => box.replaceChildren(h('p', { class: 'err' }, e.message)));
    return box;
  }

  /* ----- aba 2: metas e regras ----- */
  async function abaMetas(root, sel) {
    const { versoes } = await api('GET', '/admin/config');
    const vigenteHoje = S.configNaData(versoes, hoje());
    const editando = sel && versoes.find(v => v.from === sel);   // versão escolhida na lista; senão, a que vale hoje
    const atual = (editando || vigenteHoje).config;
    const KS = S.indicadoresDe(atual);
    const campos = {};
    const frase = h('div', {});
    const somaEl = h('div', { class: 'aviso' });
    const vigencia = h('input', { type: 'date', value: editando ? editando.from : hoje() });
    const trava = h('input', { type: 'number', step: '0.1', min: '0', max: '5', value: atual.travaCsatMin });
    const teto = h('input', { type: 'number', step: '1', min: '100', max: '200', value: atual.teto });
    const msg = h('p', { class: 'err' });

    const lerConfig = () => {
      const c = { indicadores: {}, travaCsatMin: num(trava.value), teto: num(teto.value) };
      for (const k of KS) {
        const base = atual.indicadores[k];
        c.indicadores[k] = { ...base, meta: k === 'tma' ? parseMMSS(campos[k].meta.value) : num(campos[k].meta.value), degrau: k === 'tma' ? num(campos[k].degrau.value) * 60 : num(campos[k].degrau.value), pontos: num(campos[k].pontos.value), peso: num(campos[k].peso.value) };
      }
      return c;
    };
    function atualiza() {
      const c = lerConfig();
      const soma = KS.reduce((s, k) => s + (c.indicadores[k].peso || 0), 0);
      const ok = Math.abs(soma - 100) < 0.001;
      somaEl.className = 'aviso ' + (ok ? 'ok' : 'bad');
      somaEl.textContent = ok ? 'Pesos somam 100%.' : `Os pesos somam ${nf(soma, 1)}%. Ajuste para fechar 100% antes de salvar.`;
      salvar.disabled = !ok;
      frase.replaceChildren(...KS.map(k => {
        const i = c.indicadores[k];
        const dg = k === 'tma' ? i.degrau / 60 : i.degrau;   // TMA: degrau em minutos na tela
        const um = dg === 1;
        const un = k === 'tma' ? (um ? ' minuto' : ' minutos') : k === 'fcr' || k === 'qual' ? (um ? ' ponto percentual' : ' pontos percentuais') : k === 'csat' ? '' : (um ? ' atendimento' : ' atendimentos');
        const dir = i.menorMelhor ? 'abaixo' : 'acima';
        const pts = String(i.pontos).replace('.', ',') + (i.pontos === 1 ? ' ponto' : ' pontos');
        return h('p', { class: 'muted', style: 'margin:3px 0' }, `${i.nome}: cada ${nf(dg, 2).replace(/,?0+$/, '')}${un} ${dir} da meta vale +${pts} (e o contrário tira o mesmo).`);
      }));
    }
    const input = (k, f, val, attrs) => (campos[k][f] = h('input', { type: attrs && attrs.type || 'number', step: 'any', min: '0', value: val, oninput: atualiza, 'aria-label': `${atual.indicadores[k].nome} ${f}`, ...attrs }));
    const linhas = KS.map(k => {
      const i = atual.indicadores[k]; campos[k] = {};
      return h('tr', {}, h('td', {}, h('b', {}, i.nome), h('div', { class: 'muted' }, k === 'tma' ? 'menor é melhor · meta em mm:ss' : i.unidade)),
        h('td', {}, input(k, 'meta', k === 'tma' ? fmtMMSS(i.meta) : i.meta, k === 'tma' ? { type: 'text' } : {})),
        h('td', {}, input(k, 'degrau', k === 'tma' ? Math.round(i.degrau / 60 * 100) / 100 : i.degrau, {}), k === 'tma' ? h('div', { class: 'muted' }, 'em minutos') : ''), h('td', {}, input(k, 'pontos', i.pontos, {})), h('td', {}, input(k, 'peso', i.peso, {})));
    });
    trava.addEventListener('input', atualiza); teto.addEventListener('input', atualiza);

    const salvar = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      msg.textContent = '';
      const c = lerConfig();
      if (isNaN(c.indicadores.tma.meta)) { msg.textContent = 'TMA: informe a meta no formato mm:ss (ex.: 6:00).'; return; }
      const br = d => d.split('-').reverse().join('/');
      const depois = versoes.filter(v => v.from > vigencia.value);
      if (depois.length && !confirm(`Atenção: já existe uma versão de metas a partir de ${depois.map(v => br(v.from)).join(', ')}. Ela continua valendo depois de ${br(vigencia.value)}, então estas metas só valem até lá.

Se a intenção é que estas metas valham a partir de hoje, cancele e exclua a versão mais nova na lista abaixo.

Salvar mesmo assim?`)) return;
      try { await api('PUT', '/admin/config', { from: vigencia.value, config: c }); toast('Metas salvas. Valem a partir de ' + br(vigencia.value) + '.'); abaMetas(root, vigencia.value); }
      catch (e) { msg.textContent = e.message; }
    } }, 'Salvar metas');

    root.replaceChildren(
      h('div', { class: 'tbl-wrap', style: 'overflow-x:auto' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Indicador'), h('th', {}, 'Meta'), h('th', {}, 'Degrau'), h('th', {}, 'Pontos por degrau'), h('th', {}, 'Peso (%)'))), h('tbody', {}, linhas))),
      h('div', { class: 'sec' }, 'Como o time vai ler'), frase, somaEl,
      h('div', { class: 'sec' }, 'Regras gerais'),
      h('div', { class: 'grid2' },
        h('label', { class: 'f' }, 'CSAT mínimo da trava de qualidade', trava), h('label', { class: 'f' }, 'Teto de pontos por indicador', teto),
        h('label', { class: 'f' }, 'Vale a partir de', vigencia)),
      h('p', { class: 'muted', style: 'margin-top:8px' }, 'Abaixo do CSAT mínimo, o TMA vale metade. Qualidade de registro = registros feitos no IXC ÷ volume atendido no OPA. Dias já lançados mantêm a pontuação da meta que valia naquela data.'),
      msg, h('div', { class: 'row end' }, salvar),
      h('div', { class: 'sec' }, 'Níveis da temporada'), cartaoNiveis(),
      h('div', { class: 'sec' }, 'Versões de metas'),
      h('p', { class: 'muted', style: 'margin:0 0 6px' }, 'Cada versão vale da sua data até a data da próxima. Para corrigir, clique em Editar, ajuste e salve com a mesma data. A que está marcada como “vale hoje” é a que o painel usa agora.'),
      ...versoes.map(v => {
        const i = v.config.indicadores, tag = v.from === vigenteHoje.from ? ' · vale hoje' : v.from > hoje() ? ' · futura' : '';
        return h('div', { class: 'row', style: 'align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--line)' },
          h('div', { style: 'flex:1;min-width:200px' }, h('b', {}, 'desde ' + v.from.split('-').reverse().join('/')), h('span', { class: 'muted' }, tag),
            h('div', { class: 'muted' }, `CSAT ${nf(i.csat.meta, 1)} · FCR ${nf(i.fcr.meta, 0)}% · ${i.qual ? `Qualid. ${nf(i.qual.meta, 0)}%` : `Prod. ${nf(i.prod.meta, 0)}`} · TMA ${fmtMMSS(i.tma.meta)}`)),
          h('button', { class: 'btn', type: 'button', 'aria-pressed': String(!!editando && editando.from === v.from), onclick: () => abaMetas(root, v.from) }, 'Editar'),
          versoes.length > 1 ? h('button', { class: 'link-excluir', type: 'button', onclick: async () => {
            if (!confirm('Excluir as metas “desde ' + v.from.split('-').reverse().join('/') + '”?\n\nOs dias já lançados mantêm os pontos que já foram calculados.')) return;
            try { await api('DELETE', '/admin/config?from=' + v.from); toast('Versão excluída.'); abaMetas(root); } catch (e) { msg.textContent = e.message; }
          } }, 'Excluir') : null);
      }));
    atualiza();
  }

  /* ----- aba: bônus manuais ----- */
  async function abaBonus(root) {
    const B = { mes: hoje().slice(0, 7), atendentes: [], lista: [], tipos: [], editando: null };
    const f = {}, t = {};   // f: formulário de lançamento · t: formulário de tipos
    const dataBR = d => d.split('-').reverse().join('/');
    const ehOnus = b => b.natureza === 'onus' || b.pontos < 0;
    const tipoAtual = () => B.tipos.find(x => x.id === f.tipo.value) || B.tipos[0];
    const sinal = b => (ehOnus(b) ? '−' : '+') + nf(Math.abs(b.pontos));

    async function carregarLista() { B.lista = (await api('GET', '/admin/bonus?mes=' + B.mes)).bonus; }
    async function carregarTipos() { B.tipos = (await api('GET', '/admin/bonus-tipos')).tipos; }
    function desenhaLista() {
      f.lista.replaceChildren(B.lista.length
        ? h('table', { class: 'tbl-esq' }, h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Atendente'), h('th', {}, 'Tipo'), h('th', {}, 'Motivo'), h('th', { class: 'dir' }, 'Pontos'), h('th', {}, ''))),
          h('tbody', {}, B.lista.map(b => h('tr', {}, h('td', {}, dataBR(b.data)), h('td', {}, b.nome),
            h('td', {}, h('span', { class: ehOnus(b) ? 'tag off' : 'tag ok' }, (b.tipoNome || (b.tipo === 'elogio' ? 'Elogio de cliente' : ehOnus(b) ? 'Ônus' : 'Bônus')))),
            h('td', {}, b.motivo), h('td', { class: (ehOnus(b) ? 'bad' : 'good') + ' dir' }, sinal(b)),
            h('td', {}, h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (!confirm(`Excluir este ${ehOnus(b) ? 'ônus' : 'bônus'}?`)) return; await api('DELETE', '/admin/bonus?id=' + encodeURIComponent(b.id)); await carregarLista(); desenhaLista(); toast('Lançamento excluído.'); } }, 'Excluir'))))))
        : h('p', { class: 'muted' }, 'Nenhum bônus ou ônus neste mês.'));
    }
    function atualizaForm() {
      const tp = tipoAtual(), onus = tp && tp.natureza === 'onus';
      f.pontos.value = tp ? tp.pontos : '';
      f.botao.textContent = onus ? 'Aplicar ônus' : 'Conceder bônus';
      f.botao.className = 'btn ' + (onus ? 'danger' : 'primary');
      f.aviso.textContent = onus ? 'Ônus é penalização por erro operacional: TIRA pontos do mês, do nível e do ranking.' : 'Bônus é reconhecimento: soma pontos no mês, no nível e no ranking.';
    }
    function opcoesTipos() {
      const grupo = (rot, lista) => lista.length ? h('optgroup', { label: rot }, lista.map(x => h('option', { value: x.id }, (x.id === 'elogio' ? '💬 ' : '') + x.nome))) : '';
      const atual = f.tipo.value;
      f.tipo.replaceChildren(grupo('Bônus (soma pontos)', B.tipos.filter(x => x.natureza === 'bonus')), grupo('Ônus (tira pontos)', B.tipos.filter(x => x.natureza === 'onus')));
      if (B.tipos.some(x => x.id === atual)) f.tipo.value = atual;
    }
    async function conceder() {
      f.msg.textContent = '';
      const tp = tipoAtual();
      try {
        const r = await api('POST', '/admin/bonus', { userId: f.user.value, data: f.data.value, tipo: f.tipo.value, motivo: f.motivo.value, pontos: num(f.pontos.value) });
        toast(tp.natureza === 'onus' ? `Ônus de −${nf(Math.abs(r.bonus.pontos))} pts aplicado.` : `Bônus de +${nf(r.bonus.pontos)} pts concedido.`);
        f.motivo.value = '';
        if (r.bonus.data.startsWith(B.mes)) { await carregarLista(); desenhaLista(); }
      } catch (e) { f.msg.textContent = e.message; }
    }

    /* tipos: lista + criar/editar */
    function desenhaTipos() {
      t.lista.replaceChildren(h('table', { class: 'tbl-esq' }, h('thead', {}, h('tr', {}, h('th', {}, 'Tipo'), h('th', {}, 'Natureza'), h('th', { class: 'dir' }, 'Pontos sugeridos'), h('th', {}, ''))),
        h('tbody', {}, B.tipos.map(x => h('tr', {}, h('td', {}, x.nome), h('td', {}, h('span', { class: x.natureza === 'onus' ? 'tag off' : 'tag ok' }, x.natureza === 'onus' ? 'Ônus' : 'Bônus')), h('td', { class: 'dir' }, nf(x.pontos)),
          h('td', { style: 'white-space:nowrap' }, x.fixo ? h('span', { class: 'muted' }, 'padrão') : [
            h('button', { class: 'btn', type: 'button', onclick: () => { B.editando = x.id; t.nome.value = x.nome; t.natureza.value = x.natureza; t.pontos.value = x.pontos; desenhaFormTipo(); t.nome.focus(); } }, 'Editar'), ' ',
            h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (!confirm(`Excluir o tipo "${x.nome}"? Os lançamentos já feitos continuam.`)) return; try { await api('DELETE', '/admin/bonus-tipos/' + encodeURIComponent(x.id)); await recarregaTipos(); toast('Tipo excluído.'); } catch (e) { toast(e.message); } } }, 'Excluir')]))))));
    }
    function desenhaFormTipo() {
      t.salvar.textContent = B.editando ? 'Salvar tipo' : 'Criar tipo';
      t.cancelar.hidden = !B.editando;
    }
    async function recarregaTipos() { await carregarTipos(); opcoesTipos(); atualizaForm(); desenhaTipos(); }
    async function salvarTipo() {
      t.msg.textContent = '';
      try {
        const corpo = { nome: t.nome.value, natureza: t.natureza.value, pontos: num(t.pontos.value) };
        if (B.editando) await api('PUT', '/admin/bonus-tipos/' + encodeURIComponent(B.editando), corpo); else await api('POST', '/admin/bonus-tipos', corpo);
        toast(B.editando ? 'Tipo atualizado.' : 'Tipo criado.');
        B.editando = null; t.nome.value = ''; desenhaFormTipo(); await recarregaTipos();
      } catch (e) { t.msg.textContent = e.message; }
    }

    B.atendentes = (await api('GET', '/admin/atendentes')).atendentes.filter(a => a.ativo);
    await carregarTipos();
    f.user = h('select', {}, B.atendentes.map(a => h('option', { value: a.id }, a.exibicao)));
    f.data = h('input', { type: 'date', value: hoje() });
    f.tipo = h('select', { onchange: atualizaForm });
    f.motivo = h('input', { type: 'text', maxlength: '120', placeholder: 'Opcional (ex.: elogio no atendimento de 08/12 · cliente transferido para a fila errada)' });
    f.pontos = h('input', { type: 'number', min: '0.1', max: '100', step: 'any', value: '10' });
    f.aviso = h('p', { class: 'muted', style: 'margin:8px 0 0' });
    f.msg = h('p', { class: 'err', role: 'alert' });
    f.botao = h('button', { type: 'button', onclick: conceder }, 'Conceder bônus');
    f.mes = h('input', { type: 'month', value: B.mes, onchange: async () => { if (!f.mes.value) return; B.mes = f.mes.value; await carregarLista(); desenhaLista(); } });
    f.lista = h('div', { style: 'overflow-x:auto' });
    t.nome = h('input', { type: 'text', maxlength: '40', placeholder: 'Ex.: Ajudou um colega · Cliente transferido errado' });
    t.natureza = h('select', {}, h('option', { value: 'bonus' }, 'Bônus (soma pontos)'), h('option', { value: 'onus' }, 'Ônus (tira pontos)'));
    t.pontos = h('input', { type: 'number', min: '0.1', max: '100', step: 'any', value: '5' });
    t.msg = h('p', { class: 'err', role: 'alert' });
    t.salvar = h('button', { class: 'btn primary', type: 'button', onclick: salvarTipo }, 'Criar tipo');
    t.cancelar = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { B.editando = null; t.nome.value = ''; desenhaFormTipo(); } }, 'Cancelar');
    t.lista = h('div', { style: 'overflow-x:auto;margin-bottom:12px' });
    await carregarLista();
    opcoesTipos(); atualizaForm();

    root.replaceChildren(
      !B.atendentes.length ? h('p', { class: 'muted' }, 'Cadastre atendentes primeiro (aba “Atendentes”).') : h('div', {},
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Atendente', f.user), h('label', { class: 'f' }, 'Data', f.data), h('label', { class: 'f' }, 'Tipo', f.tipo), h('label', { class: 'f' }, 'Pontos', f.pontos)),
        h('label', { class: 'f', style: 'margin-top:12px' }, 'Motivo', f.motivo), f.aviso, f.msg,
        h('div', { class: 'row end' }, f.botao)),
      h('div', { class: 'sec' }, 'Lançamentos do mês'), h('label', { class: 'f', style: 'max-width:200px;margin-bottom:8px' }, 'Mês', f.mes), f.lista,
      h('div', { class: 'sec' }, 'Tipos de bônus e ônus'),
      h('p', { class: 'muted' }, 'Crie os tipos que o time usa. O valor é só uma sugestão: você pode ajustar na hora de lançar. O elogio de cliente também libera a conquista 💬.'),
      t.lista,
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Nome do tipo', t.nome), h('label', { class: 'f' }, 'Natureza', t.natureza), h('label', { class: 'f' }, 'Pontos sugeridos', t.pontos)),
      t.msg, h('div', { class: 'row end' }, t.cancelar, t.salvar));
    desenhaLista(); desenhaTipos();
  }

  /* ----- aba 3: atendentes ----- */

  async function abaAtendentes(root) {
    const A = { lista: [], sel: null, boneco: '', cor: CORES[0] };
    const rotulo = u => u.apelido ? `${u.apelido} (${u.nome})` : u.nome;   // como a pessoa aparece nos avisos e confirmações
    const f = {};

    async function carregar() { A.lista = (await api('GET', '/admin/atendentes')).atendentes; }
    function desenhaLista() {
      f.lista.replaceChildren(h('button', { type: 'button', class: 'btn', style: 'margin-bottom:6px', onclick: () => { A.sel = null; desenhaForm(); desenhaLista(); } }, '+ Novo atendente'),
        ...A.lista.map(a => h('button', { type: 'button', 'aria-current': String(a.id === A.sel), onclick: () => { A.sel = a.id; desenhaForm(); desenhaLista(); } },
          avatar(a, 30), h('span', { class: 'nm' }, a.exibicao, a.exibicao !== a.nome ? h('span', { class: 'muted', style: 'display:block;font-size:.8em;font-weight:400' }, a.nome) : ''), a.apelidoPedido ? h('span', { class: 'tag', title: 'Apelido aguardando aprovação' }, '⏳ apelido') : null, a.ativo ? null : h('span', { class: 'tag off' }, 'inativo'), a.demo ? h('span', { class: 'tag off' }, 'demo') : null)));
    }
    function desenhaAvatar() {
      f.prev.replaceChildren(avatar({ nome: f.apelido.value.trim() || f.nome.value.trim() || '··', avatar: { boneco: A.boneco, cor: A.cor } }, 56));
      f.emojis.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(!A.boneco), title: 'Iniciais', onclick: () => { A.boneco = ''; desenhaAvatar(); } }, 'Aa'),
        ...Bonecos.LISTA.map(id => h('button', { type: 'button', class: 'bn', 'aria-pressed': String(A.boneco === id), title: Bonecos.nomeDe(id), 'aria-label': Bonecos.nomeDe(id), style: `--bg:${A.cor}`, onclick: () => { A.boneco = id; desenhaAvatar(); } }, Bonecos.elemento(id))));
      f.cores.replaceChildren(...CORES.map(c => h('button', { type: 'button', style: `background:${c}`, 'aria-label': 'Cor ' + c, 'aria-pressed': String(A.cor === c), onclick: () => { A.cor = c; desenhaAvatar(); } })));
    }
    function desenhaForm() {
      const u = A.lista.find(a => a.id === A.sel);
      A.boneco = u ? (u.avatar.boneco || '') : ''; A.cor = u ? u.avatar.cor : CORES[A.lista.length % CORES.length];
      f.padrao = h('input', { type: 'text', autocomplete: 'off', placeholder: 'senha padrão (mín. 8)', 'aria-label': 'Senha padrão', value: A.padrao || '', style: 'max-width:210px' });
      f.nome = h('input', { type: 'text', maxlength: '60', value: u ? u.nome : '', oninput: desenhaAvatar });
      f.apelido = h('input', { type: 'text', maxlength: '24', value: u ? u.apelido : '', placeholder: 'Ex.: Thigas', oninput: desenhaAvatar });
      f.usuario = h('input', { type: 'text', autocapitalize: 'none', autocomplete: 'off', value: u ? u.usuario : '' });
      f.ativo = h('input', { type: 'checkbox', ...(u ? (u.ativo ? { checked: true } : {}) : { checked: true }) });
      f.prev = h('div'); f.emojis = h('div', { class: 'emojis' }); f.cores = h('div', { class: 'cores' }); f.msg = h('p', { class: 'err', role: 'alert' });
      f.form.replaceChildren(
        h('h3', { style: 'margin-bottom:12px' }, u ? 'Editar atendente' : 'Novo atendente'),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Nome completo (só a supervisão vê)', f.nome), h('label', { class: 'f' }, 'Apelido (aparece no ranking e no painel)', f.apelido, h('span', { class: 'muted' }, 'Deixe em branco para a pessoa escolher.'))),
        h('div', { class: 'grid2', style: 'margin-top:10px' }, h('label', { class: 'f' }, 'Usuário (login)', f.usuario)),
        u && u.apelidoPedido ? h('div', { class: 'aviso', style: 'margin-top:10px' }, h('b', {}, 'Apelido sugerido pela pessoa: ' + u.apelidoPedido), h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => moderar('aprovar') }, '✔ Aprovar'), h('button', { class: 'btn danger', type: 'button', onclick: () => moderar('recusar') }, '✖ Recusar'))) : '',
        u && !u.apelido ? h('p', { class: 'muted', style: 'margin:6px 0 0' }, u.semApelido ? 'Sem apelido: o painel mostra "Novo jogador" até a pessoa escolher e você aprovar.' : 'Sem apelido: o painel mostra o nome completo. Preencha para trocar.') : '',
        u ? h('div', { class: 'sec' }, 'Senha de acesso') : '',
        u ? h('div', { style: 'display:grid;gap:10px' },
          h('div', { class: 'row', style: 'align-items:center;gap:10px' }, h('button', { class: 'btn', type: 'button', onclick: () => novaSenha(false) }, '🔑 Gerar nova senha temporária'),
            h('span', { class: 'muted' }, 'O sistema cria uma senha aleatória, que aparece uma única vez.')),
          h('div', { class: 'row', style: 'align-items:center;gap:10px' }, f.padrao, h('button', { class: 'btn', type: 'button', onclick: () => novaSenha(true) }, '↩ Voltar à senha padrão'),
            h('span', { class: 'muted' }, 'Digite a senha padrão do time (a mesma do cadastro em lote).')),
          h('span', { class: 'muted' }, u.trocarSenha ? 'Esta pessoa ainda não criou a própria senha.' : 'Nos dois casos a pessoa é desconectada e cria uma nova senha no próximo acesso, diferente das que já usou.'))
        : h('p', { class: 'muted', style: 'margin:10px 0 0' }, 'A senha é gerada pelo sistema e aparece uma única vez, depois de cadastrar. A pessoa cria a própria senha no primeiro acesso.'),
        h('div', { class: 'sec' }, 'Avatar'),
        h('div', { class: 'row', style: 'align-items:flex-start' }, f.prev, h('div', { style: 'flex:1;min-width:220px;display:grid;gap:10px' }, f.emojis, f.cores)),
        u ? h('label', { class: 'row', style: 'margin-top:14px' }, f.ativo, 'Ativo (desmarque para quem saiu do time; o histórico é mantido)') : '',
        f.msg, h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
          u ? h('button', { class: 'link-excluir', type: 'button', onclick: excluir }, 'Excluir atendente') : h('span'),
          h('button', { class: 'btn primary', type: 'button', onclick: salvar }, u ? 'Salvar alterações' : 'Cadastrar atendente')));
      desenhaAvatar();
    }
    /** Mostra a senha temporária uma única vez (não fica guardada em lugar nenhum). */
    function mostraSenha(u, senha, padrao) {
      const copiar = h('button', { class: 'btn', type: 'button', onclick: () => { navigator.clipboard.writeText(senha).then(() => toast('Senha copiada.'), () => toast('Não consegui copiar: selecione e copie à mão.')); } }, '📋 Copiar senha');
      const caixa = h('div', { class: 'senha-temp', role: 'status' },
        h('b', {}, (padrao ? 'Senha padrão de ' : 'Senha temporária de ') + rotulo(u)), h('div', { class: 'senha-valor' }, senha),
        h('p', { class: 'muted', style: 'margin:6px 0 10px' }, 'Usuário: ' + u.usuario + '. Repasse à pessoa (ela cria a própria senha no primeiro acesso). Esta senha não aparece de novo: se perder, gere outra.'),
        h('div', { class: 'row' }, copiar, h('button', { class: 'btn', type: 'button', onclick: () => caixa.remove() }, 'Já anotei')));
      f.form.querySelectorAll('.senha-temp').forEach(x => x.remove());   // só a mais recente fica na tela
      f.form.prepend(caixa);
    }
    async function novaSenha(padrao) {
      const u = A.lista.find(a => a.id === A.sel);
      if (!u) return;
      let corpo = {};
      if (padrao) {
        const sp = f.padrao.value;
        if (sp.length < 8) { f.msg.textContent = 'Digite a senha padrão (mínimo 8 caracteres) no campo ao lado do botão.'; f.padrao.focus(); return; }
        if (!confirm('Voltar ' + rotulo(u) + ' para a senha padrão que você digitou?\n\nA senha atual deixa de valer, a pessoa será desconectada e terá de criar uma nova no próximo acesso.')) return;
        A.padrao = sp; corpo = { senha: sp };
      } else if (!confirm('Gerar uma nova senha temporária para ' + rotulo(u) + '?\n\nA senha atual deixa de valer e ' + u.exibicao.split(' ')[0] + ' será desconectado(a).')) return;
      f.msg.textContent = '';
      try { const r = await api('POST', '/admin/atendentes/' + u.id + '/senha', corpo); await carregar(); desenhaLista(); desenhaForm(); mostraSenha(u, r.senhaTemporaria, padrao); }
      catch (e) { f.msg.textContent = e.message; }
    }
    async function moderar(acao) {
      try { await api('POST', `/admin/atendentes/${A.sel}/apelido`, { acao }); toast(acao === 'aprovar' ? 'Apelido aprovado.' : 'Apelido recusado: a pessoa pode sugerir outro.'); await carregar(); desenhaLista(); desenhaForm(); }
      catch (e) { f.msg.textContent = e.message; }
    }
    async function excluir() {
      const u = A.lista.find(a => a.id === A.sel);
      if (!u || !confirm(`Excluir ${rotulo(u)} para sempre?

Os lançamentos e bônus dele(a) também serão apagados e não dá para desfazer.
Para só tirar do ranking, desmarque "Ativo" em vez de excluir.`)) return;
      try {
        await api('DELETE', '/admin/atendentes/' + u.id);
        toast('Atendente excluído.'); A.sel = null; await carregar(); desenhaLista(); desenhaForm();
      } catch (e) { f.msg.textContent = e.message; }
    }
    async function salvar() {
      f.msg.textContent = '';
      const dados = { nome: f.nome.value, apelido: f.apelido.value, usuario: f.usuario.value, ativo: f.ativo.checked, avatar: { boneco: A.boneco, cor: A.cor } };
      try {
        const r = A.sel ? await api('PUT', '/admin/atendentes/' + A.sel, dados) : await api('POST', '/admin/atendentes', dados);
        toast(A.sel ? 'Atendente atualizado.' : 'Atendente cadastrado.');
        await carregar(); A.sel = r.user.id; desenhaLista(); desenhaForm();
        if (r.senhaTemporaria) mostraSenha(r.user, r.senhaTemporaria);
      } catch (e) { f.msg.textContent = e.message; }
    }

    f.lista = h('div', { class: 'lista' }); f.form = h('div');
    await carregar();
    // dados fictícios para apresentar a ferramenta (só eles são apagados em "Remover demonstração")
    const temDemo = A.lista.some(a => a.demo);
    f.demo = h('p', { class: 'muted', role: 'status', style: 'margin:0' }, temDemo
      ? 'Há atendentes de demonstração (fictícios) carregados. Remover não afeta os atendentes reais.'
      : 'Para apresentar a ferramenta: cria 20 atendentes fictícios com 16 dias de resultados e alguns recados. Dá para remover tudo depois.');
    async function demo(carga) {
      if (!carga && !confirm('Remover todos os atendentes de demonstração, com os lançamentos e recados deles? Os atendentes reais não são afetados.')) return;
      f.btnDemo.disabled = true; f.demo.textContent = carga ? 'Carregando demonstração… (pode levar alguns segundos)' : 'Removendo…';
      try {
        const r = await api(carga ? 'POST' : 'DELETE', '/admin/demo');
        toast(carga ? 'Demonstração carregada.' : 'Demonstração removida.');
        await abaAtendentes(root);
        if (carga) root.prepend(h('p', { class: 'muted', role: 'status' }, `${r.criados} atendentes criados. Senha de todos eles (para mostrar a área do atendente): ${r.senha}  ·  usuários: ana, bruno, carla…`));
      } catch (e) { f.demo.textContent = e.message; f.btnDemo.disabled = false; }
    }
    f.btnDemo = h('button', { class: 'btn', type: 'button', onclick: () => demo(!temDemo) }, temDemo ? '🧹 Remover demonstração' : '🎬 Carregar demonstração');
    async function limparTudo() {
      const n = A.lista.length;
      if (!n) { toast('Não há atendentes cadastrados.'); return; }
      if (prompt(`Isto apaga PARA SEMPRE os ${n} atendentes (reais, de teste e de demonstração), com todos os lançamentos, bônus e recados deles. O administrador, as metas e as missões extras ficam.\n\nPara confirmar, digite LIMPAR:`) !== 'LIMPAR') { toast('Limpeza cancelada.'); return; }
      try {
        const r = await api('POST', '/admin/limpar-atendentes', { confirmacao: 'LIMPAR' });
        toast(`Limpeza concluída: ${r.atendentes} atendentes, ${r.lancamentos} lançamentos, ${r.bonus} bônus e ${r.recados} recados apagados.`);
        abaAtendentes(root);
      } catch (e) { toast(e.message); }
    }
    f.lote = h('div');
    async function cadastrarLote() {
      const texto = h('textarea', { rows: '7', placeholder: 'Um por linha:\nAna Souza\nJoão Pedro Lopes\nMaria Clara; maria.clara   (login opcional)', style: 'width:100%' });
      const senha = h('input', { type: 'text', autocomplete: 'off', placeholder: 'mínimo 8 caracteres' });
      const saida = h('div');
      const criar = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        criar.disabled = true; saida.replaceChildren();
        try {
          const r = await api('POST', '/admin/atendentes/lote', { texto: texto.value, senha: senha.value });
          const lista = r.criados.map(c => `${c.nome}\t${c.usuario}`).join('\n');
          saida.replaceChildren(
            h('div', { class: 'senha-temp', role: 'status' }, h('b', {}, `${r.criados.length} atendente(s) criado(s)`),
              h('p', { class: 'muted', style: 'margin:6px 0' }, 'Todos entram com a senha padrão que você digitou e são obrigados a trocá-la no primeiro acesso. Depois escolhem o apelido, que você aprova aqui. Esta lista não aparece de novo.'),
              h('table', { class: 'tbl-esq' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nome'), h('th', {}, 'Usuário (login)'))), h('tbody', {}, r.criados.map(c => h('tr', {}, h('td', {}, c.nome), h('td', {}, c.usuario))))),
              h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', type: 'button', onclick: () => navigator.clipboard.writeText(lista).then(() => toast('Lista copiada.'), () => toast('Não consegui copiar.')) }, '📋 Copiar lista'))),
            r.erros.length ? h('div', { class: 'aviso bad' }, h('b', {}, 'Não criados:'), ...r.erros.map(e => h('div', {}, `Linha ${e.linha} (${e.texto}): ${e.erro}`))) : '');
          await carregar(); desenhaLista();
        } catch (e) { saida.replaceChildren(h('p', { class: 'err' }, e.message)); }
        criar.disabled = false;
      } }, 'Criar atendentes');
      f.lote.replaceChildren(h('div', { class: 'card', style: 'margin-bottom:12px' }, h('b', {}, 'Cadastro em lote'),
        h('p', { class: 'muted', style: 'margin:4px 0 8px' }, 'Cole os nomes completos, um por linha. O login é gerado a partir do nome (ex.: ana.souza). O apelido fica em branco: cada pessoa escolhe o seu e você aprova.'),
        h('label', { class: 'f' }, 'Nomes', texto), h('label', { class: 'f', style: 'margin-top:8px;max-width:320px' }, 'Senha padrão (igual para todos)', senha),
        h('div', { class: 'row end', style: 'margin-top:8px' }, h('button', { class: 'btn', type: 'button', onclick: () => f.lote.replaceChildren() }, 'Fechar'), criar), saida));
      texto.focus();
    }
    f.btnLote = h('button', { class: 'btn', type: 'button', onclick: cadastrarLote }, '📋 Cadastro em lote');
    f.btnLimpar = h('button', { class: 'btn danger', type: 'button', onclick: limparTudo }, '🗑️ Limpar todos os atendentes');
    root.replaceChildren(h('div', { class: 'row', style: 'align-items:center;margin-bottom:12px;gap:12px' }, f.btnLote, f.btnDemo, f.btnLimpar, f.demo), f.lote, h('div', { class: 'split' }, f.lista, f.form));
    desenhaLista(); desenhaForm();
  }

  /* ----- aba 5: missões extras ----- */
  async function abaMissoes(root) {
    const M = { lista: [], sel: null };
    const f = {};
    const ROT = { andamento: 'em andamento', cumprida: 'cumprida', nao_cumprida: 'não cumprida' };
    const br = d => d.split('-').reverse().join('/').slice(0, 5);

    async function carregar() { M.lista = (await api('GET', '/admin/missoes')).missoes; }
    function desenhaLista() {
      f.lista.replaceChildren(h('button', { type: 'button', class: 'btn', style: 'margin-bottom:6px', onclick: () => { M.sel = null; desenhaForm(); desenhaLista(); } }, '+ Nova missão'),
        ...M.lista.map(m => h('button', { type: 'button', 'aria-current': String(m.id === M.sel), onclick: () => { M.sel = m.id; desenhaForm(); desenhaLista(); } },
          h('span', { class: 'nm' }, m.titulo), h('span', { class: 'tag' + (m.status === 'cumprida' ? ' ok' : m.status === 'nao_cumprida' ? ' off' : '') }, ROT[m.status]))));
    }
    function desenhaForm() {
      const m = M.lista.find(x => x.id === M.sel);
      f.titulo = h('input', { type: 'text', maxlength: '60', value: m ? m.titulo : '', placeholder: 'Ex.: Zerar a fila de pendências' });
      f.desc = h('textarea', { maxlength: '240', rows: '3', placeholder: 'O que o time precisa fazer (aparece no ranking e na área do atendente)' }); f.desc.value = m ? m.descricao : '';
      f.bonus = h('input', { type: 'number', min: '0.1', max: '100', step: '0.1', value: m ? m.bonus : '10' });
      f.inicio = h('input', { type: 'date', value: m ? m.inicio : hoje() });
      f.fim = h('input', { type: 'date', value: m ? m.fim : hoje() });
      f.msg = h('p', { class: 'err', role: 'alert' });
      const nota = m && m.status === 'cumprida' ? h('p', { class: 'muted' }, 'Bônus já pago a todos os atendentes ativos. Para mudar o valor, reabra a missão antes.') : '';
      f.form.replaceChildren(
        h('h3', { style: 'margin-bottom:12px' }, m ? 'Editar missão' : 'Nova missão'),
        h('label', { class: 'f' }, 'Título', f.titulo), h('label', { class: 'f', style: 'margin-top:10px' }, 'Descrição', f.desc),
        h('div', { class: 'grid2', style: 'margin-top:10px' }, h('label', { class: 'f' }, 'Bônus para cada atendente (pontos)', f.bonus), h('label', { class: 'f' }, 'Início', f.inicio), h('label', { class: 'f' }, 'Fim', f.fim)),
        nota, f.msg,
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin-top:10px' },
          m ? h('button', { class: 'link-excluir', type: 'button', onclick: excluir }, 'Excluir missão') : h('span'),
          h('div', { class: 'row' },
            m && m.status !== 'cumprida' ? h('button', { class: 'btn', type: 'button', onclick: () => status('cumprida') }, '✅ Marcar como cumprida (paga o bônus)') : '',
            m && m.status === 'cumprida' ? h('button', { class: 'btn', type: 'button', onclick: () => status('andamento') }, 'Reabrir (desfaz o bônus)') : '',
            m && m.status === 'andamento' ? h('button', { class: 'btn', type: 'button', onclick: () => status('nao_cumprida') }, 'Não cumprida') : '',
            m && m.status === 'nao_cumprida' ? h('button', { class: 'btn', type: 'button', onclick: () => status('andamento') }, 'Reabrir') : '',
            h('button', { class: 'btn primary', type: 'button', onclick: salvar }, m ? 'Salvar' : 'Criar missão'))),
        m ? h('p', { class: 'muted', style: 'margin-top:8px' }, `Período ${br(m.inicio)} a ${br(m.fim)} · aparece no ranking enquanto estiver em andamento (e por 7 dias depois de cumprida).`) : '');
    }
    async function salvar() {
      f.msg.textContent = '';
      const dados = { titulo: f.titulo.value, descricao: f.desc.value, bonus: f.bonus.value, inicio: f.inicio.value, fim: f.fim.value };
      try {
        const r = M.sel ? await api('PUT', '/admin/missoes/' + M.sel, dados) : await api('POST', '/admin/missoes', dados);
        toast(M.sel ? 'Missão atualizada.' : 'Missão criada.');
        await carregar(); M.sel = r.missao.id; desenhaLista(); desenhaForm();
      } catch (e) { f.msg.textContent = e.message; }
    }
    async function status(novo) {
      const m = M.lista.find(x => x.id === M.sel);
      if (novo === 'cumprida' && !confirm(`Marcar "${m.titulo}" como cumprida?\n\nTodos os atendentes ativos recebem +${m.bonus} pontos agora. Dá para desfazer reabrindo a missão.`)) return;
      try { await api('POST', '/admin/missoes/' + M.sel + '/status', { status: novo }); toast(novo === 'cumprida' ? 'Missão cumprida: bônus pago ao time.' : 'Situação atualizada.'); await carregar(); desenhaLista(); desenhaForm(); }
      catch (e) { f.msg.textContent = e.message; }
    }
    async function excluir() {
      const m = M.lista.find(x => x.id === M.sel);
      if (!m || !confirm(`Excluir a missão "${m.titulo}"?` + (m.status === 'cumprida' ? '\n\nO bônus já pago aos atendentes também será desfeito.' : ''))) return;
      try { await api('DELETE', '/admin/missoes/' + M.sel); toast('Missão excluída.'); M.sel = null; await carregar(); desenhaLista(); desenhaForm(); }
      catch (e) { f.msg.textContent = e.message; }
    }

    f.lista = h('div', { class: 'lista' }); f.form = h('div');
    await carregar();
    root.replaceChildren(h('p', { class: 'muted', style: 'margin-bottom:10px' }, 'Missões extras aparecem no card “Missão do time”, junto com a missão automática de CSAT. Ao marcar como cumprida, cada atendente ativo ganha o bônus.'), h('div', { class: 'split' }, f.lista, f.form));
    desenhaLista(); desenhaForm();
  }


  window.UI.abrirAdmin = abrirAdmin;
})();
