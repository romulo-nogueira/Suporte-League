/* Regras de pontuação. Usado pelo servidor (fonte da verdade) e pelo navegador (prévia ao digitar). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scoring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const INDICADORES = ['csat', 'fcr', 'tma', 'prod'];

  // Valores de exemplo; o admin ajusta na aba "Metas e regras".
  const CONFIG_PADRAO = {
    indicadores: {
      csat: { nome: 'CSAT', unidade: 'nota', meta: 4.5, degrau: 0.1, pontos: 5, peso: 43, menorMelhor: false },
      fcr: { nome: 'FCR', unidade: '%', meta: 80, degrau: 1, pontos: 2, peso: 35, menorMelhor: false },
      tma: { nome: 'TMA', unidade: 'seg', meta: 360, degrau: 60, pontos: 2, peso: 17, menorMelhor: true },
      prod: { nome: 'Produtividade', unidade: 'atend.', meta: 50, degrau: 1, pontos: 1, peso: 5, menorMelhor: false }
    },
    travaCsatMin: 4.0,   // CSAT médio abaixo disso: TMA e Produtividade valem metade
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

  /** entrada: { tmaSeg, notas:{1..5}, fcr, atend }  →  { csatMedia, valores, pontos, trava, total } */
  function calcular(config, entrada) {
    const I = config.indicadores, teto = config.teto;
    const media = csatMedia(entrada.notas);
    const valores = { csat: media, fcr: Number(entrada.fcr), tma: Number(entrada.tmaSeg), prod: Number(entrada.atend) };
    if (media == null || INDICADORES.some(k => !isFinite(valores[k]))) return null;
    const pontos = {};
    for (const k of INDICADORES) pontos[k] = pontosIndicador(I[k], valores[k], teto);
    const trava = media < config.travaCsatMin;
    if (trava) { pontos.tma /= 2; pontos.prod /= 2; }
    let total = 0;
    for (const k of INDICADORES) total += pontos[k] * I[k].peso / 100;
    for (const k of INDICADORES) pontos[k] = r1(pontos[k]);
    return { csatMedia: Math.round(media * 100) / 100, valores, pontos, trava, total: r1(total) };
  }

  /** Valida a configuração; devolve texto de erro ou ''. */
  function validarConfig(c) {
    if (!c || typeof c !== 'object' || !c.indicadores) return 'Configuração inválida.';
    let pesos = 0;
    for (const k of INDICADORES) {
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

  return { INDICADORES, CONFIG_PADRAO, csatMedia, calcular, validarConfig, configNaData, pontosIndicador };
});
