/* Suporte League — cartão da premiação do mês (ranking, área do atendente). Só apelidos e pontos.
 * Uso: Premiacao.cartao(d.premiacao, { avatar, top, entra }) onde `avatar(pessoa, tamanho)` devolve o elemento do avatar. */
(function () {
  'use strict';
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else el.setAttribute(k, v); }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mesNome = m => MESES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(0, 4);
  const nf = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const medalha = pos => ({ 1: '🥇', 2: '🥈', 3: '🥉' }[pos] || '🏅'), ord = pos => pos + 'º lugar';

  /** Contagem regressiva da temporada: selo + barra do mês. */
  function prazo(p) {
    return h('div', { class: 'prem-prazo' },
      h('span', { class: 'prem-selo' + (p.encerrada ? ' fim' : '') }, p.encerrada ? '🏁 Temporada encerrada' : p.diasRestantes === 0 ? '🔥 Último dia da temporada!' : `⏳ Faltam ${p.diasRestantes} dia${p.diasRestantes === 1 ? '' : 's'} para fechar a temporada`),
      h('span', { class: 'prem-barra', 'aria-hidden': 'true' }, h('i', { style: `width:${p.pctMes}%` })));
  }

  /** Um prêmio: ícone saltitante, nome, descrição e quem está levando hoje. */
  function premio(i, avatar, destaque) {   // sem i.quem (área do atendente): não mostra quem está levando
    const quem = i.quem, lideres = quem || [];
    return h('div', { class: 'prem-item prem-' + Math.min(i.pos, 4) + (destaque ? ' meu' : '') },
      h('div', { class: 'prem-ico', 'aria-hidden': 'true' }, i.icone),
      h('div', { class: 'prem-lugar' }, medalha(i.pos) + ' ' + ord(i.pos)),
      h('div', { class: 'prem-nome' }, i.titulo || 'Prêmio a definir'),
      i.descricao ? h('div', { class: 'prem-desc' }, i.descricao) : '',
      quem ? h('div', { class: 'prem-quem' }, lideres.length
        ? [avatar(lideres[0], 28), h('span', {}, lideres[0].nome + (lideres.length > 1 ? ` +${lideres.length - 1}` : '')), h('b', {}, nf(lideres[0].pontos) + ' pts')]
        : h('span', { class: 'muted' }, '👀 Vaga aberta')) : '');
  }

  function hall(lista, avatar) {
    if (!lista || !lista.length) return '';
    return h('div', { class: 'prem-hall' }, h('div', { class: 'prem-hall-t' }, '🏛️ Hall da fama'),
      h('div', { class: 'prem-hall-l' }, lista.map(m => h('div', { class: 'prem-hall-m' }, h('b', {}, mesNome(m.mes)),
        m.vencedores.map(v => h('div', { class: 'prem-hall-v' }, h('span', { 'aria-hidden': 'true' }, medalha(v.pos)), v.pos === 1 ? avatar(v, 22) : '', h('span', {}, v.nome)))))));
  }

  /** Mensagem pessoal (área do atendente): onde a pessoa está, o que levaria e quanto falta. */
  function voce(p) {
    const v = p.voce; if (!v || !p.itens.length) return '';
    const txt = i => (i.icone + ' ' + (i.titulo || 'o prêmio'));
    if (p.encerrada) return v.premiado ? h('div', { class: 'prem-voce ok' }, `🎉 Você fechou a temporada em ${v.pos}º lugar e levou ${txt(v.premio)}!`) : h('div', { class: 'prem-voce' }, `Você fechou em ${v.pos}º lugar. Na próxima temporada tem mais!`);
    if (!v.pontos) return h('div', { class: 'prem-voce' }, '🚀 Lance o seu primeiro dia para entrar na disputa pelos prêmios!');
    if (v.premiado) return h('div', { class: 'prem-voce ok' }, `🎉 Você está em ${v.pos}º lugar! Se a temporada acabasse agora, você levava ${txt(v.premio)}.`,
      v.proximoPos ? h('div', { class: 'muted' }, `Faltam ${nf(v.faltamProximo)} pts para chegar ao ${v.proximoPos}º lugar.`) : h('div', { class: 'muted' }, 'Você lidera! Segure a ponta até o fim do mês. 👑'));
    if (!v.alvoPos) return h('div', { class: 'prem-voce' }, `Você está em ${v.pos}º lugar. Siga firme: a classificação muda a cada dia lançado! 💪`);
    const total = v.pontos + v.faltamAlvo, pct = total ? Math.min(100, Math.round(v.pontos / total * 100)) : 0;
    return h('div', { class: 'prem-voce' }, `Você está em ${v.pos}º lugar. Faltam `, h('b', {}, nf(v.faltamAlvo) + ' pts'), ` para chegar ao ${v.alvoPos}º lugar e disputar o prêmio! 💪`,
      h('span', { class: 'prem-barra', 'aria-hidden': 'true', style: 'margin-top:8px' }, h('i', { style: `width:${pct}%` })));
  }

  function cartao(p, o) {
    if (!p) return h('span');
    if (p.definido && !p.itens.length) return h('span');   // premiação definida, mas todos os prêmios estão desativados neste mês: nada a mostrar
    const avatar = (o && o.avatar) || (() => h('span'));
    const minha = p.voce && p.voce.premiado ? p.voce.pos : 0;
    return h('div', { class: 'card premiacao' + (o && o.entra ? ' entra' : ''), style: o && o.entra ? '--e:' + o.entra : '' },
      h('h2', {}, '🎁 Premiação do mês'),
      prazo(p),
      !p.definido ? h('p', { class: 'muted', style: 'margin:8px 0 0' }, 'Os prêmios ainda vão ser anunciados pela supervisão. Quem estiver no topo no fim da temporada leva!') : '',
      p.itens.length ? h('div', { class: 'prem-grid' }, p.itens.map(i => premio(i, avatar, minha === i.pos))) : '',
      voce(p), hall(p.hall, avatar));
  }
  window.Premiacao = { cartao };
})();
