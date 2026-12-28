'use strict';
/* Regras de gamificação: níveis, sequência (streak), pontos da temporada e conquistas.
 * Tudo é calculado a partir dos lançamentos e dos bônus: nada disso fica gravado, então ajustar uma regra
 * aqui vale para o histórico inteiro. A temporada é o mês: a sequência recomeça a cada mês. */

const Scoring = require('../public/js/scoring.js');

const r1 = n => Math.round(n * 10) / 10;
const mesDe = data => data.slice(0, 7);
const porData = (a, b) => a.data.localeCompare(b.data);

/* ---------- níveis (pontos acumulados no mês, já com sequência e bônus) ---------- */
const NIVEIS = [
  { id: 'bronze', nome: 'Bronze', min: 0, cor: '#B5651D' },
  { id: 'prata', nome: 'Prata', min: 1500, cor: '#8A97A8' },
  { id: 'ouro', nome: 'Ouro', min: 2000, cor: '#D9A400' },
  { id: 'diamante', nome: 'Diamante', min: 2400, cor: '#18A0D0' }
];
/** Os níveis acima foram pensados para um mês completo (DIAS_BASE dias apurados). Quando o mês começa no meio, a supervisão
 *  informa quantos dias serão apurados e os pontos de cada nível encolhem na mesma proporção (arredondados de 10 em 10;
 *  nunca sobem: mais dias que a base não aumenta a exigência). ajuste = { dias, base } ou null (sem ajuste). */
const DIAS_BASE = 22;
function niveisDoAjuste(ajuste) {
  const fator = ajuste && ajuste.dias ? Math.min(1, ajuste.dias / (ajuste.base || DIAS_BASE)) : 1;
  return NIVEIS.map(n => ({ ...n, minPadrao: n.min, min: n.min ? Math.round(n.min * fator / 10) * 10 : 0 }));
}
function nivelDe(pontos, niveis = NIVEIS) {
  let i = 0;
  niveis.forEach((n, k) => { if (pontos >= n.min) i = k; });
  const prox = niveis[i + 1] || null;
  return { atual: niveis[i], proximo: prox, faltam: prox ? Math.max(0, r1(prox.min - pontos)) : 0 };
}

/* ---------- sequência: dias seguidos batendo a meta ---------- */
// Dia com 100+ pontos conta na sequência; um dia abaixo zera. Do 2º dia seguido em diante o dia ganha +5 por dia
// de sequência já acumulado (2º: +5, 3º: +10 ...), até +25. Dias sem lançamento (folga, fim de semana) não quebram.
const SEQUENCIA = { minimo: 100, porDia: 5, max: 25 };

/** Lançamentos de UM atendente em UM mês → dias com sequência e bônus, sequência atual e melhor. */
function sequenciaDoMes(entradas) {
  let s = 0, melhor = 0;
  const dias = [];
  for (const e of [...entradas].sort(porData)) {
    s = e.total >= SEQUENCIA.minimo ? s + 1 : 0;
    melhor = Math.max(melhor, s);
    dias.push({ data: e.data, seq: s, bonus: s >= 2 ? Math.min((s - 1) * SEQUENCIA.porDia, SEQUENCIA.max) : 0 });
  }
  return { dias, atual: s, melhor };
}

/** Pontos da temporada de cada atendente: Map id → { base, sequencia, bonus, missao, total, seq }.
 *  Recebe só os dados do mês; `missoesPagas` = semanas cumpridas cujo bônus cai neste mês ({ participantes, bonus }). */
function pontosPorUsuario(entradasMes, bonusMes, missoesPagas = []) {
  const grupos = new Map();
  for (const e of entradasMes) { if (!grupos.has(e.userId)) grupos.set(e.userId, []); grupos.get(e.userId).push(e); }
  const out = new Map();
  for (const [id, es] of grupos) {
    const seq = sequenciaDoMes(es);
    out.set(id, { base: es.reduce((s, e) => s + e.total, 0), sequencia: seq.dias.reduce((s, d) => s + d.bonus, 0), bonus: 0, onus: 0, missao: 0, seq });
  }
  for (const b of bonusMes) {
    const v = vazio(out, b.userId);
    if (b.pontos < 0) v.onus += b.pontos; else v.bonus += b.pontos;   // ônus guardado com sinal negativo
  }
  for (const m of missoesPagas) for (const id of m.participantes) vazio(out, id).missao += m.bonus;
  for (const v of out.values()) { v.total = r1(v.base + v.sequencia + v.bonus + v.onus + v.missao); v.onus = r1(v.onus); v.base = r1(v.base); v.sequencia = r1(v.sequencia); v.bonus = r1(v.bonus); v.missao = r1(v.missao); }
  return out;
}

function vazio(mapa, id) {
  if (!mapa.has(id)) mapa.set(id, { base: 0, sequencia: 0, bonus: 0, onus: 0, missao: 0, seq: { dias: [], atual: 0, melhor: 0 } });
  return mapa.get(id);
}

/* ---------- missão coletiva: o time inteiro bate a meta de CSAT na semana ---------- */
// Semana = segunda a domingo. Cada atendente que lançou na semana precisa ter CSAT semanal (média de todas as notas
// da semana) igual ou acima da meta vigente. Se TODOS baterem, todos os participantes ganham o bônus. O bônus só vale
// com a semana encerrada (depois do domingo) e cai no mês do último dia lançado da semana.
const MISSAO = { bonus: 20 };

function addDias(data, n) {
  const [y, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function segundaDe(data) {
  const [y, m, d] = data.split('-').map(Number);
  return addDias(data, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
}
/** Intervalo de datas que cobre as semanas inteiras que tocam o mês (para avaliar a missão nas pontas). */
function limitesDoMes(mes) { return { desde: segundaDe(mes + '-01'), ate: addDias(mes + '-28', 10) }; }

/** entradas (só de atendentes ativos) → semanas avaliadas, em ordem. versoesConfig = store.listarConfigs(); hoje = YYYY-MM-DD. */
function missoesSemanais(entradas, versoesConfig, hoje) {
  const semanas = new Map();
  for (const e of entradas) { const k = segundaDe(e.data); if (!semanas.has(k)) semanas.set(k, []); semanas.get(k).push(e); }
  const out = [];
  for (const k of [...semanas.keys()].sort()) {
    const es = semanas.get(k), fim = addDias(k, 6);
    const dataBonus = es.reduce((m, e) => (e.data > m ? e.data : m), '');
    const meta = Scoring.configNaData(versoesConfig, dataBonus).config.indicadores.csat.meta;
    const notas = new Map();
    for (const e of es) {
      const n = notas.get(e.userId) || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const q of [1, 2, 3, 4, 5]) n[q] += e.notas[q] || 0;
      notas.set(e.userId, n);
    }
    const csat = {}, participantes = [], bateram = [];
    for (const [id, n] of notas) {
      const m = Scoring.csatMedia(n);
      if (m == null) continue;
      csat[id] = Math.round(m * 100) / 100; participantes.push(id);
      if (m >= meta) bateram.push(id);
    }
    if (!participantes.length) continue;
    const completo = bateram.length === participantes.length;
    out.push({ inicio: k, fim, meta, csat, participantes, bateram, bonus: MISSAO.bonus, dataBonus, status: hoje <= fim ? 'andamento' : completo ? 'cumprida' : 'nao_cumprida' });
  }
  return out;
}
const missoesPagasNoMes = (missoes, mes) => missoes.filter(m => m.status === 'cumprida' && m.dataBonus.startsWith(mes));

/* ---------- conquistas ---------- */
const CONQUISTAS = [
  { id: 'seq5', icone: '🔥', nome: '5 dias seguidos', desc: 'Bata a meta (100 pontos ou mais) por 5 dias seguidos', alvo: 5 },
  { id: 'seq10', icone: '⚡', nome: '10 dias seguidos', desc: 'Bata a meta por 10 dias seguidos', alvo: 10 },
  { id: 'dia110', icone: '🌟', nome: 'Dia 110+', desc: 'Faça 110 pontos ou mais em um único dia' },
  { id: 'csat5', icone: '💯', nome: 'CSAT 5,0', desc: 'Feche um dia com média 5,0 (mínimo de 5 avaliações)' },
  { id: 'fcr95', icone: '🎯', nome: 'Resolução máxima', desc: 'Chegue a 95% ou mais de FCR em um dia' },
  { id: 'ouro', icone: '🥇', nome: 'Nível Ouro', desc: 'Chegue ao nível Ouro em um mês' },
  { id: 'diamante', icone: '💎', nome: 'Nível Diamante', desc: 'Chegue ao nível Diamante em um mês' },
  { id: 'elogio', icone: '💬', nome: 'Elogio de cliente', desc: 'Receba um elogio registrado pela supervisão' }
];

/** Conquistas de UM atendente, com todo o histórico dele (lançamentos e bônus). */
function conquistas(entradas, bonus, niveisPorMes) {   // niveisPorMes: Map mês → níveis ajustados (sem entrada = padrão)
  const ord = [...entradas].sort(porData);
  const quando = {};   // id → primeira data em que foi conquistada
  const marca = (id, data) => { if (!quando[id] || data < quando[id]) quando[id] = data; };

  // por mês: sequência, e acumulado de pontos para Ouro/Diamante
  const meses = new Map();
  for (const e of ord) { const m = mesDe(e.data); if (!meses.has(m)) meses.set(m, []); meses.get(m).push(e); }
  let seqAtual = 0;
  const chaves = [...meses.keys()].sort();
  for (const m of chaves) {
    const sq = sequenciaDoMes(meses.get(m));
    const bonusPorDia = new Map(sq.dias.map(d => [d.data, d.bonus]));
    for (const d of sq.dias) { if (d.seq >= 5) marca('seq5', d.data); if (d.seq >= 10) marca('seq10', d.data); }
    seqAtual = sq.atual;
    const eventos = [
      ...meses.get(m).map(e => ({ data: e.data, pts: e.total + (bonusPorDia.get(e.data) || 0) })),
      ...bonus.filter(b => b.pontos > 0 && mesDe(b.data) === m).map(b => ({ data: b.data, pts: b.pontos }))
    ].sort(porData);
    let acum = 0;
    const nv = (niveisPorMes && niveisPorMes.get(m)) || NIVEIS, minOuro = nv.find(n => n.id === 'ouro').min, minDiamante = nv.find(n => n.id === 'diamante').min;
    for (const ev of eventos) { acum += ev.pts; if (acum >= minOuro) marca('ouro', ev.data); if (acum >= minDiamante) marca('diamante', ev.data); }
  }
  for (const e of ord) {
    if (e.total >= 110) marca('dia110', e.data);
    const n = [1, 2, 3, 4, 5].reduce((s, k) => s + (e.notas[k] || 0), 0);
    if (n >= 5 && (e.notas[5] || 0) === n) marca('csat5', e.data);
    if (e.fcr >= 95) marca('fcr95', e.data);
  }
  for (const b of bonus) if (b.tipo === 'elogio') marca('elogio', b.data);

  return CONQUISTAS.map(c => ({
    ...c, conquistada: !!quando[c.id], data: quando[c.id] || null,
    progresso: c.alvo && !quando[c.id] ? { atual: Math.min(seqAtual, c.alvo), alvo: c.alvo } : null
  }));
}

module.exports = { NIVEIS, DIAS_BASE, niveisDoAjuste, nivelDe, SEQUENCIA, MISSAO, sequenciaDoMes, pontosPorUsuario, conquistas, CONQUISTAS, addDias, segundaDe, limitesDoMes, missoesSemanais, missoesPagasNoMes };
