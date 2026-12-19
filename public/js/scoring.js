/* Regras de pontuação. Usado pelo servidor (fonte da verdade) e pelo navegador (prévia ao digitar). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scoring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const INDICADORES = ['csat', 'fcr', 'qual', 'tma'];
  const INDICADORES_LEGADO = ['csat', 'fcr', 'tma', 'prod'];   // modelo anterior (Produtividade): só para versões de metas antigas
  const PROD_LEGADO = { nome: 'Produtividade', unidade: 'atend.', menorMelhor: false };
  /** Indicadores de uma configuração: versões antigas (com "prod" e sem "qual") continuam valendo para os dias que já usavam o modelo antigo. */
  const indicadoresDe = c => (c && c.indicadores && c.indicadores.prod && !c.indicadores.qual ? INDICADORES_LEGADO : INDICADORES);

  // Valores de exemplo; o admin ajusta na aba "Metas e regras".
  const CONFIG_PADRAO = {
    indicadores: {
      csat: { nome: 'CSAT', unidade: 'nota', meta: 4.5, degrau: 0.1, pontos: 5, peso: 30, menorMelhor: false },
      fcr: { nome: 'FCR', unidade: '%', meta: 80, degrau: 1, pontos: 2, peso: 25, menorMelhor: false },
      // registros feitos no IXC ÷ atendimentos no OPA
      qual: { nome: 'Qualidade de registro', unidade: '%', meta: 95, degrau: 1, pontos: 2, peso: 25, menorMelhor: false },
      tma: { nome: 'TMA', unidade: 'seg', meta: 360, degrau: 60, pontos: 2, peso: 20, menorMelhor: true }
    },
    travaCsatMin: 4.0,   // CSAT médio abaixo disso: o TMA vale metade
    teto: 120            // máximo de pontos por indicador
  };

  const r1 = n => Math.round(n * 10) / 10;
  const soma = o => [1, 2, 3, 4, 5].reduce((s, k) => s + (Number(o && o[k]) || 0), 0);

  function csatMedia(notas) {
    const n = soma(notas);
    if (!n) return null;
    return [1, 2, 3, 4, 5].reduce((s, k) => s + k * (Number(notas[k]) || 0), 0) / n;
  }

  /** Pontos de um indicador: 100 na meta; cada "degrau" a favor soma `pontos`, contra subtrai. Limitado a 0..teto. */
  function pontosIndicador(ind, valor, teto) {
    const dir = ind.menorMelhor ? -1 : 1;
    const p = 100 + dir * ((valor - ind.meta) / ind.degrau) * ind.pontos;
    return Math.max(0, Math.min(teto, p));
  }

  /** Qualidade de registro (%): registros no IXC ÷ atendimentos no OPA. NaN se não houver atendimentos. */
  const qualidade = (registros, atend) => (Number(atend) > 0 && isFinite(Number(registros)) ? Number(registros) / Number(atend) * 100 : NaN);

  /** Sem notas de CSAT, `csatMedia` é null e `semCsat` true. entrada: { tmaSeg, notas:{1..5}, fcr, atend (volume no OPA), registros (no IXC) }  →  { csatMedia, valores, pontos, trava, total } */
  function calcular(config, entrada) {
    const I = config.indicadores, teto = config.teto;
    const media = csatMedia(entrada.notas);
    const KS = indicadoresDe(config);
    const valores = { csat: media, fcr: Number(entrada.fcr), tma: Number(entrada.tmaSeg), qual: qualidade(entrada.registros, entrada.atend), prod: Number(entrada.atend) };
    // Dia sem nenhuma avaliação de CSAT: pontua só os indicadores lançados. O peso do CSAT é redistribuído
    // proporcionalmente entre eles (o total continua na mesma escala) e a trava de CSAT não se aplica.
    const semCsat = media == null;
    const usados = KS.filter(k => !(semCsat && k === 'csat'));
    if (usados.some(k => !isFinite(valores[k]))) return null;
    const pontos = {};
    for (const k of usados) pontos[k] = pontosIndicador(I[k], valores[k], teto);
    const trava = !semCsat && media < config.travaCsatMin;
    if (trava) { pontos.tma /= 2; if (pontos.prod != null) pontos.prod /= 2; }
    let total = 0, pesos = 0;
    for (const k of usados) { total += pontos[k] * I[k].peso; pesos += I[k].peso; }
    if (!(pesos > 0)) return null;
    total /= pesos;
    for (const k of usados) pontos[k] = r1(pontos[k]);
    if (semCsat) pontos.csat = null;
    return { csatMedia: semCsat ? null : Math.round(media * 100) / 100, semCsat, valores, pontos, trava, total: r1(total) };
  }

  /** Valida a configuração; devolve texto de erro ou ''. */
  function validarConfig(c) {
    if (!c || typeof c !== 'object' || !c.indicadores) return 'Configuração inválida.';
    let pesos = 0;
    for (const k of indicadoresDe(c)) {
      const i = c.indicadores[k];
      if (!i) return 'Falta o indicador ' + k + '.';
      for (const f of ['meta', 'degrau', 'pontos', 'peso']) if (typeof i[f] !== 'number' || !isFinite(i[f]) || i[f] < 0) return `${i.nome || k}: valor inválido em "${f}".`;
      if (i.degrau <= 0) return `${i.nome}: o degrau precisa ser maior que zero.`;
      if (i.meta <= 0) return `${i.nome}: a meta precisa ser maior que zero.`;
      pesos += i.peso;
    }
    if (Math.abs(pesos - 100) > 0.001) return 'Os pesos precisam somar 100% (hoje somam ' + r1(pesos) + '%).';
    if (typeof c.travaCsatMin !== 'number' || c.travaCsatMin < 0 || c.travaCsatMin > 5) return 'Mínimo de CSAT da trava deve ficar entre 0 e 5.';
    if (typeof c.teto !== 'number' || c.teto < 100 || c.teto > 200) return 'O teto de pontos por indicador deve ficar entre 100 e 200.';
    return '';
  }

  /** Configuração vigente numa data (YYYY-MM-DD): a versão mais recente cujo "from" é <= data. */
  function configNaData(versoes, data) {
    let best = null;
    for (const v of versoes) if (v.from <= data && (!best || v.from > best.from)) best = v;
    return best || (versoes.length ? versoes.reduce((a, b) => (a.from < b.from ? a : b)) : null);
  }

  return { INDICADORES, INDICADORES_LEGADO, PROD_LEGADO, indicadoresDe, qualidade, CONFIG_PADRAO, csatMedia, calcular, validarConfig, configNaData, pontosIndicador };
});
