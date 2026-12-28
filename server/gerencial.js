'use strict';
/* Painel gerencial (só administrador): visão geral de todos os atendentes e consolidado do time no mês.
 * Aqui aparece o nome real, por isso esta rota nunca é usada pelo ranking público nem pela área do atendente. */
const Scoring = require('../public/js/scoring.js');
const { nivelDe, pontosPorUsuario, limitesDoMes, missoesSemanais, missoesPagasNoMes } = require('./gamificacao.js');
const { hoje } = require('./store.js');

const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;
const S5 = [1, 2, 3, 4, 5];

/** Números de um conjunto de lançamentos (de uma pessoa, de um dia ou do time). CSAT pelas notas somadas; FCR e TMA ponderados pelo volume. */
function agregar(es) {
  const notas = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const e of es) for (const k of S5) notas[k] += e.notas[k] || 0;
  const aval = S5.reduce((s, k) => s + notas[k], 0);
  const atend = es.reduce((s, e) => s + (e.atend || 0), 0);
  const comReg = es.filter(e => e.registros != null);
  const atendReg = comReg.reduce((s, e) => s + e.atend, 0);
  const registros = comReg.reduce((s, e) => s + e.registros, 0);
  // FCR pela definição do IXC: registros que NÃO viraram OS ÷ registros (não depende do volume do OPA).
  // Com a base importada usa as OS reais; sem ela, deriva do FCR lançado no dia (sem OS = registros × FCR).
  const semOs = e => (e.os != null ? e.registros - e.os : e.registros * (e.fcr / 100));
  const comRegistros = es.filter(e => e.registros > 0), regTotal = comRegistros.reduce((sum, e) => sum + e.registros, 0);
  const pond = f => (atend ? es.reduce((s, e) => s + f(e) * e.atend, 0) / atend : es.length ? es.reduce((s, e) => s + f(e), 0) / es.length : null);
  return {
    lancamentos: es.length, dias: new Set(es.map(e => e.data)).size, atend, registros: comReg.length ? registros : null,
    qual: atendReg ? r1(registros / atendReg * 100) : null,
    os: es.some(e => e.os != null) ? es.reduce((s, e) => s + (e.os || 0), 0) : null,   // só dos lançamentos com a base do IXC importada
    osRegistros: es.filter(e => e.os != null).reduce((s, e) => s + e.registros, 0),
    csat: aval ? r2(Scoring.csatMedia(notas)) : null, avaliacoes: aval, notas,
    fcr: regTotal ? r1(comRegistros.reduce((sum, e) => sum + semOs(e), 0) / regTotal * 100) : es.length ? r1(pond(e => e.fcr)) : null, tma: es.length ? Math.round(pond(e => e.tmaSeg)) : null,
    diasSemCsat: es.filter(e => !S5.some(k => e.notas[k] > 0)).length
  };
}

const mesAnterior = mes => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };

/** `dias` (opcional): lista de datas escolhidas na tela. Quando vem, os números do mês usam SÓ esses dias (mesmo que o calendário do ranking os
 *  tenha desconsiderado); sem ela vale o calendário do ranking. */
async function painelGerencial(store, mes, dias = null) {
  const atendentes = (await store.listarAtendentes()).filter(u => u.ativo);
  const ids = new Set(atendentes.map(u => u.id));
  const hojeStr = hoje();
  const configs = await store.listarConfigs();
  const dasSemanas = (await store.entradas(limitesDoMes(mes))).filter(e => ids.has(e.userId));
  const escolhidos = dias ? new Set(dias) : null;
  const doMes = escolhidos
    ? (await store.entradasBrutas({ desde: mes + '-01', ate: mes + '-31' })).filter(e => ids.has(e.userId) && escolhidos.has(e.data))
    : dasSemanas.filter(e => e.data.startsWith(mes));
  const bonusMes = (await store.listarBonus({ desde: mes + '-01', ate: mes + '-31' })).filter(b => ids.has(b.userId));
  const P = pontosPorUsuario(doMes, bonusMes, missoesPagasNoMes(missoesSemanais(dasSemanas, configs, hojeStr), mes));
  const niveisMes = await store.niveisDoMes(mes);
  const cfg = await store.configNaData(doMes.length ? doMes[doMes.length - 1].data : mes + '-28');

  const pessoas = atendentes.map(u => {
    const es = doMes.filter(e => e.userId === u.id).sort((a, b) => a.data.localeCompare(b.data));
    const p = P.get(u.id) || { total: 0, base: 0, sequencia: 0, bonus: 0, onus: 0, missao: 0, seq: { atual: 0, melhor: 0 } };
    const ag = agregar(es);
    return {
      id: u.id, apelido: u.exibicao, nome: u.nome, avatar: u.avatar,
      pontos: p.total, base: p.base, sequencia: p.sequencia, bonus: p.bonus, onus: p.onus, missao: p.missao, melhorSequencia: p.seq.melhor,
      nivel: { nome: nivelDe(p.total, niveisMes).atual.nome, cor: nivelDe(p.total, niveisMes).atual.cor },
      ultimoLancamento: es.length ? es[es.length - 1].data : null,
      porDia: es.map(e => ({ data: e.data, atend: e.atend, registros: e.registros != null ? e.registros : null, os: e.os != null ? e.os : null, fcr: e.fcr, tma: e.tmaSeg, csat: e.csatMedia, avaliacoes: S5.reduce((s, k) => s + (e.notas[k] || 0), 0), pontos: e.total })),
      mediaPontosDia: es.length ? r1(es.reduce((s, e) => s + e.total, 0) / es.length) : null,
      ...ag
    };
  }).sort((a, b) => b.pontos - a.pontos || a.apelido.localeCompare(b.apelido, 'pt-BR'));
  let pos = 0; pessoas.forEach((p, i) => { if (i === 0 || p.pontos < pessoas[i - 1].pontos) pos = i + 1; p.pos = p.lancamentos ? pos : null; });

  const time = agregar(doMes);
  const anteriorEs = (await store.entradas({ desde: mesAnterior(mes) + '-01', ate: mesAnterior(mes) + '-31' })).filter(e => ids.has(e.userId));
  const ant = agregar(anteriorEs);
  const pontosTotais = r1(pessoas.reduce((s, p) => s + p.pontos, 0));

  const datas = [...new Set(doMes.map(e => e.data))].sort();
  const serie = datas.map(d => {
    const es = doMes.filter(e => e.data === d), a = agregar(es);
    return { data: d, lancaram: es.length, atend: a.atend, registros: a.registros, qual: a.qual, csat: a.csat, fcr: a.fcr, tma: a.tma, pontosMedios: r1(es.reduce((s, e) => s + e.total, 0) / es.length) };
  });

  const niveis = {};
  for (const p of pessoas) niveis[p.nivel.nome] = { n: ((niveis[p.nivel.nome] || {}).n || 0) + 1, cor: p.nivel.cor };

  return {
    mes, geradoEm: new Date().toISOString(), diasEscolhidos: dias ? [...escolhidos].sort() : null,
    metas: Object.fromEntries(Scoring.indicadoresDe(cfg).map(k => [k, { nome: cfg.indicadores[k].nome, meta: cfg.indicadores[k].meta }])),
    time: { ...time, atendentes: pessoas.length, comLancamento: pessoas.filter(p => p.lancamentos).length, semLancamento: pessoas.filter(p => !p.lancamentos).map(p => p.apelido), pontosTotais, pontosMedios: pessoas.length ? r1(pontosTotais / pessoas.length) : 0, bonus: r1(bonusMes.reduce((s, b) => s + b.pontos, 0)) },
    anterior: { mes: mesAnterior(mes), atend: ant.atend, qual: ant.qual, csat: ant.csat, fcr: ant.fcr, tma: ant.tma, lancamentos: ant.lancamentos },
    pessoas, serie, niveis
  };
}

module.exports = { painelGerencial, agregar };
