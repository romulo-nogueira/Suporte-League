'use strict';
/* Cálculos de ranking e do painel individual. Só devolve ao atendente os DADOS DELE e a POSIÇÃO no time,
 * nunca números de colegas. */
const Scoring = require('../public/js/scoring.js');
const { NIVEIS, nivelDe, SEQUENCIA, MISSAO, pontosPorUsuario, conquistas, addDias, segundaDe, limitesDoMes, missoesSemanais, missoesPagasNoMes } = require('./gamificacao.js');
const { hoje } = require('./store.js');

const r1 = n => Math.round(n * 10) / 10;
const somaNotas = es => { const t = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; for (const e of es) for (const k of [1, 2, 3, 4, 5]) t[k] += e.notas[k] || 0; return t; };

/** Posição (1 = melhor): 1 + quantos têm valor estritamente maior. Empates dividem a posição. */
function posicao(valores, id) {
  const meu = valores.get(id) || 0;
  let pos = 1;
  for (const [k, v] of valores) if (k !== id && v > meu) pos++;
  return pos;
}

/** Resumo de uma semana da missão. `userId` opcional: inclui o resultado da própria pessoa (nunca o dos colegas). */
function resumoMissao(semana, inicio, metaPadrao, userId) {
  if (!semana) return { inicio, fim: addDias(inicio, 6), status: 'andamento', meta: metaPadrao, participantes: 0, bateram: 0, bonus: MISSAO.bonus, voce: null };
  const r = { inicio: semana.inicio, fim: semana.fim, status: semana.status, meta: semana.meta, participantes: semana.participantes.length, bateram: semana.bateram.length, bonus: semana.bonus, voce: null };
  if (userId && semana.csat[userId] != null) r.voce = { csat: semana.csat[userId], bateu: semana.bateram.includes(userId) };
  return r;
}
/** Semana atual (do calendário) e a anterior, a partir das semanas já avaliadas. */
function missaoRecente(missoes, hojeStr, metaPadrao, userId) {
  const atual = segundaDe(hojeStr), ant = addDias(atual, -7);
  const sAnt = missoes.find(m => m.inicio === ant);
  return {
    atual: resumoMissao(missoes.find(m => m.inicio === atual), atual, metaPadrao, userId),
    anterior: sAnt ? resumoMissao(sAnt, ant, metaPadrao, userId) : null
  };
}

/** Missões extras que aparecem para o time: em andamento (até 7 dias depois do prazo) e as cumpridas na última semana. */
async function missoesExtras(store, hojeStr) {
  const limite = addDias(hojeStr, -7);
  return (await store.listarMissoes())
    .filter(m => (m.status === 'andamento' && m.fim >= limite) || (m.status === 'cumprida' && (m.cumpridaEm || m.fim) >= limite))
    .map(m => ({ id: m.id, titulo: m.titulo, descricao: m.descricao, bonus: m.bonus, inicio: m.inicio, fim: m.fim, status: m.status, encerrada: m.status === 'andamento' && m.fim < hojeStr, futura: m.inicio > hojeStr }));
}

/** Mural público: até 3 recados em destaque + os mais recentes dos últimos 7 dias. Só texto, nome e avatar de quem escreveu. */
async function muralPublico(store, hojeStr) {
  const todos = await store.listarComentarios(), limite = addDias(hojeStr, -7);
  const fmt = c => ({ id: c.id, texto: c.texto, destaque: c.destaque, criadoEm: c.criadoEm, nome: c.autor.nome, avatar: c.autor.avatar, admin: c.autor.papel === 'admin' });
  return [...todos.filter(c => c.destaque).slice(0, 3), ...todos.filter(c => !c.destaque && c.criadoEm.slice(0, 10) >= limite).slice(0, 5)].map(fmt);
}

async function painelAtendente(store, userId, mes) {
  const ajusteNiveis = await store.ajusteNiveis(mes), niveisMes = await store.niveisDoMes(mes);
  const ativos = (await store.listarAtendentes()).filter(u => u.ativo).map(u => u.id), ehAtivo = new Set(ativos);
  const hojeStr = hoje();
  const configs = await store.listarConfigs();

  // entradas das semanas inteiras que tocam o mês (para a missão); as do mês são as que começam com "mes"
  const dasSemanas = (await store.entradas(limitesDoMes(mes))).filter(e => ehAtivo.has(e.userId));
  const doMes = dasSemanas.filter(e => e.data.startsWith(mes));
  const bonusMes = (await store.listarBonus({ desde: mes + '-01', ate: mes + '-31' })).filter(b => ehAtivo.has(b.userId));
  const pagas = missoesPagasNoMes(missoesSemanais(dasSemanas, configs, hojeStr), mes);

  const P = pontosPorUsuario(doMes, bonusMes, pagas);   // base + sequência + bônus + missão de cada atendente
  const pontos = new Map(ativos.map(id => [id, P.has(id) ? P.get(id).total : 0])), cinco = new Map(ativos.map(id => [id, 0]));
  for (const e of doMes) cinco.set(e.userId, cinco.get(e.userId) + (e.notas[5] || 0));

  const meus = doMes.filter(e => e.userId === userId).sort((a, b) => a.data.localeCompare(b.data));
  const ultimo = meus[meus.length - 1] || null;
  const pontosMes = pontos.get(userId) || 0;
  const meu = P.get(userId) || { base: 0, sequencia: 0, bonus: 0, missao: 0, seq: { dias: [], atual: 0, melhor: 0 } };
  const diaUltimo = ultimo && meu.seq.dias.find(d => d.data === ultimo.data);

  // agregados do mês: CSAT pelas notas somadas; FCR e TMA ponderados por atendimentos
  const notasMes = somaNotas(meus), nAval = Object.values(notasMes).reduce((a, b) => a + b, 0);
  const atend = meus.reduce((s, e) => s + e.atend, 0);
  const pond = f => (atend ? meus.reduce((s, e) => s + f(e) * e.atend, 0) / atend : meus.length ? meus.reduce((s, e) => s + f(e), 0) / meus.length : null);
  const mensal = meus.length ? {
    csat: nAval ? Math.round(Scoring.csatMedia(notasMes) * 100) / 100 : null,
    fcr: Math.round(pond(e => e.fcr) * 10) / 10,
    tma: Math.round(pond(e => e.tmaSeg)),
    os: meus.some(e => e.os != null) ? meus.reduce((s, e) => s + (e.os || 0), 0) : null,   // registros que viraram OS (só dos dias com a base do IXC importada)
    osRegistros: meus.filter(e => e.os != null).reduce((s, e) => s + e.registros, 0),
    prod: Math.round(atend / meus.length * 10) / 10,   // volume médio por dia (OPA)
    qual: (() => { const c = meus.filter(e => e.registros != null); const a = c.reduce((s, e) => s + e.atend, 0); return a ? Math.round(c.reduce((s, e) => s + e.registros, 0) / a * 1000) / 10 : null; })()   // registros IXC ÷ atendimentos OPA
  } : null;

  const cfg = await store.configNaData(ultimo ? ultimo.data : mes + '-28');

  // missão da semana atual e da anterior (independem do mês escolhido)
  const recentes = (await store.entradas({ desde: addDias(segundaDe(hojeStr), -7) })).filter(e => ehAtivo.has(e.userId));
  const missao = missaoRecente(missoesSemanais(recentes, configs, hojeStr), hojeStr, (await store.configNaData(hojeStr)).indicadores.csat.meta, userId);
  missao.mes = { cumpridas: pagas.filter(m => m.participantes.includes(userId)).length, pontos: meu.missao };
  missao.extras = await missoesExtras(store, hojeStr);

  // conquistas usam o histórico inteiro do atendente
  const todasMinhas = await store.entradas({ userId }), todosBonus = await store.listarBonus({ userId });
  return {
    pontosDetalhe: { base: meu.base, sequencia: meu.sequencia, bonus: meu.bonus, missao: meu.missao },
    sequencia: { atual: meu.seq.atual, melhor: meu.seq.melhor, bonusUltimoDia: diaUltimo ? diaUltimo.bonus : 0, ...SEQUENCIA },
    missao,
    bonusMes: bonusMes.filter(b => b.userId === userId).sort((x, y) => y.data.localeCompare(x.data)).map(b => ({ data: b.data, pontos: b.pontos, motivo: b.motivo, tipo: b.tipo })),
    conquistas: conquistas(todasMinhas, todosBonus, await store.niveisPorMes()),
    mes,
    metas: cfg,
    ultimo: ultimo && { data: ultimo.data, total: ultimo.total, bonusSequencia: diaUltimo ? diaUltimo.bonus : 0, pontos: ultimo.pontos, trava: ultimo.trava, valores: { csat: ultimo.csatMedia, fcr: ultimo.fcr, tma: ultimo.tmaSeg, prod: ultimo.atend, qual: ultimo.registros != null && ultimo.atend > 0 ? Scoring.qualidade(ultimo.registros, ultimo.atend) : null, registros: ultimo.registros != null ? ultimo.registros : null, os: ultimo.os != null ? ultimo.os : null }, notas: ultimo.notas },
    mensal,
    pontosMes,
    diasLancados: meus.length,
    premiacao: await (async () => {
      const p = await premiacao(store, mes), lista = [...pontos.values()].sort((x, y) => y - x), meu = pontos.get(userId) || 0, pos = posicao(pontos, userId);
      const meuPremio = meu > 0 ? p.itens.find(i => i.pos === pos) || null : null;
      const alvo = meu > 0 && !meuPremio ? Math.max(0, ...p.itens.filter(i => i.pos < pos).map(i => i.pos)) : 0;   // o prêmio ativo mais próximo, acima de você
      const acima = lista.filter(v => v > meu).pop();
      return { ...p, voce: { pos, pontos: meu, premio: meuPremio, premiado: !!meuPremio, alvoPos: alvo || null, faltamAlvo: alvo ? r1(Math.max(0, (lista[alvo - 1] || 0) - meu)) : 0, proximoPos: pos > 1 && acima != null ? pos - 1 : null, faltamProximo: acima != null ? r1(acima - meu) : 0 } };
    })(),
    posicao: { geral: posicao(pontos, userId), de: ativos.length, notas5: posicao(cinco, userId), semDados: !meus.length },
    nivel: nivelDe(pontosMes, niveisMes),
    niveis: niveisMes,
    ajusteNiveis: ajusteNiveis.dias ? { dias: ajusteNiveis.dias, base: ajusteNiveis.base } : null,   // mês começou no meio: níveis proporcionais aos dias apurados
    notasMes,
    evolucao: meus.map(e => ({ data: e.data, total: e.total }))
  };
}

/** Painel público: só nome, avatar e PONTOS. Mostra o top 5, o mural de recados, as maiores evoluções e o andamento
 *  da missão do time (só contagens); nunca indicadores, notas ou a parte de baixo da tabela. */
/** Premiação do mês: prêmios de cada colocação, quanto falta para fechar a temporada e o hall da fama (pódios dos meses anteriores).
 *  Só traz apelidos e pontos, como o resto do ranking público. */
async function premiacao(store, mes, lideres) {
  const { definido, itens: todos } = await store.premiosDoMes(mes);
  const itens = todos.filter(i => i.ativo).map(i => ({ ...i, ...(lideres ? { quem: lideres(i.pos) } : {}) }));   // o time só vê os prêmios ativos
  const hojeStr = hoje(), atual = hojeStr.slice(0, 7);
  const [a, m] = mes.split('-').map(Number), diasMes = new Date(a, m, 0).getDate();
  let diasRestantes = 0, encerrada = mes < atual, pctMes = mes < atual ? 100 : 0;
  if (mes === atual) { const dia = Number(hojeStr.slice(8)); diasRestantes = diasMes - dia; pctMes = Math.round(dia / diasMes * 100); }
  else if (mes > atual) diasRestantes = diasMes;
  const hall = [];
  const meses = []; let mm = mes;
  for (let i = 0; i < 3; i++) {
    const [y, n] = mm.split('-').map(Number);
    mm = n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, '0')}`;
    meses.push(mm);
  }
  const tops = await Promise.all(meses.map(m => painelRanking(store, m, true)));   // 3 meses anteriores calculados em paralelo
  meses.forEach((m, i) => {
    const top = tops[i].top.filter(p => p.pos <= 3);
    if (top.length) hall.push({ mes: m, vencedores: top.map(p => ({ pos: p.pos, nome: p.nome, avatar: p.avatar, pontos: p.pontos })) });
  });
  return { mes, definido, itens, diasRestantes, encerrada, pctMes, hall };
}

async function painelRanking(store, mes, semPremiacao) {
  const hojeStr = hoje();
  // busca a temporada + 45 dias antes do início dela (cobre as semanas das pontas e as duas últimas semanas lançadas)
  const desde = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1) - 45 * 864e5).toISOString().slice(0, 10);
  // as leituras não dependem umas das outras: vão juntas (com banco na nuvem, cada ida e volta pesa)
  const [atend, entradasTodas, configs, bonusTodos, niveisMes, cfgHoje] = await Promise.all([store.listarAtendentes(), store.entradas({ desde }), store.listarConfigs(), store.listarBonus({ desde: mes + '-01', ate: mes + '-31' }), store.niveisDoMes(mes), store.configNaData(hojeStr)]);
  const ativos = new Map(atend.filter(u => u.ativo).map(u => [u.id, u]));
  const pessoa = (id, extra) => { const u = ativos.get(id); return { nome: u.exibicao, avatar: u.avatar, ...extra }; };
  const todas = entradasTodas.filter(e => ativos.has(e.userId));
  const missoes = missoesSemanais(todas, configs, hojeStr);

  // temporada (mês): dias + sequência + bônus + missão
  const bonusMes = bonusTodos.filter(b => ativos.has(b.userId));
  const P = pontosPorUsuario(todas.filter(e => e.data.startsWith(mes)), bonusMes, missoesPagasNoMes(missoes, mes));
  const ordenado = [...P].filter(([id]) => ativos.has(id)).map(([id, v]) => [id, v.total]).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]);
  const top = ordenado.slice(0, 5).map(([id, p]) => pessoa(id, { pos: 1 + ordenado.filter(x => x[1] > p).length, pontos: p, nivel: { nome: nivelDe(p, niveisMes).atual.nome, cor: nivelDe(p, niveisMes).atual.cor } }));

  const datas = [...new Set(todas.map(e => e.data))].sort();
  const ultima = datas[datas.length - 1];

  // ranking do dia anterior (esteira): último dia com lançamentos ANTES de hoje; pontos do dia, do melhor para o pior
  const dAnt = datas.filter(x => x < hojeStr).pop();
  let ontem = null;
  if (dAnt) {
    const dia = todas.filter(e => e.data === dAnt).sort((a, b) => b.total - a.total);
    ontem = { data: dAnt, lista: dia.map(e => pessoa(e.userId, { pontos: e.total, pos: 1 + dia.filter(x => x.total > e.total).length })) };
  }

  // evolução do time: média por dia nos últimos 7 dias lançados contra os 7 anteriores (cada um contra si mesmo).
  // Mostra TODOS que têm as duas semanas: de quem mais evoluiu (▲) a quem mais regrediu (▼).
  const rec = new Set(datas.slice(-7)), ant = new Set(datas.slice(-14, -7));
  const media = (id, set) => { const l = todas.filter(e => e.userId === id && set.has(e.data)); return l.length ? l.reduce((s, e) => s + e.total, 0) / l.length : null; };
  const evolucao = [...ativos.keys()].map(id => [id, media(id, rec), media(id, ant)])
    .filter(([, a, b]) => a != null && b != null)
    .map(([id, a, b]) => pessoa(id, { delta: r1(a - b) }))
    .sort((x, y) => y.delta - x.delta || x.nome.localeCompare(y.nome, 'pt-BR'));

  const missao = missaoRecente(missoes, hojeStr, cfgHoje.indicadores.csat.meta);   // sem dados individuais
  const [prem, mural, extras] = await Promise.all([
    semPremiacao ? null : premiacao(store, mes, pos => ordenado.filter(([, p]) => 1 + ordenado.filter(x => x[1] > p).length === pos).map(([id, p]) => pessoa(id, { pontos: p }))),
    muralPublico(store, hojeStr), missoesExtras(store, hojeStr)]);
  return { mes, atualizadoEm: ultima || null, top, ...(semPremiacao ? {} : { premiacao: prem }), mural, ontem, evolucao, missao: { atual: missao.atual, anterior: missao.anterior, extras } };
}

module.exports = { painelAtendente, painelRanking, nivelDe, NIVEIS };
