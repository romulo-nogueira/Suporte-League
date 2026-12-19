'use strict';
const assert = require('assert');
const S = require('../public/js/scoring.js');

const cfg = S.CONFIG_PADRAO;
// exemplo da conversa (degrau do TMA de 10 s): CSAT 4,6 / FCR 83% / TMA 6:20 / 55 atendimentos
// 4,6 de média: 20 avaliações, 12 notas 5 e 8 notas 4 = 4,6
const cfg10 = JSON.parse(JSON.stringify(cfg)); cfg10.indicadores.tma.degrau = 10;
// com o degrau padrão em minutos (60 s), 6:20 contra 6:00 tira só 0,7 ponto
assert.ok(Math.abs(S.pontosIndicador(cfg.indicadores.tma, 380, 120) - 99.3333) < 0.001);
assert.strictEqual(S.pontosIndicador(cfg.indicadores.tma, 480, 120), 96);   // 2 min acima = -4
// pesos novos: CSAT 30 · FCR 25 · Qualidade 25 · TMA 20
assert.deepStrictEqual(Object.fromEntries(S.INDICADORES.map(k => [k, cfg.indicadores[k].peso])), { csat: 30, fcr: 25, qual: 25, tma: 20 });
// qualidade = registros IXC ÷ volume OPA
assert.strictEqual(S.qualidade(52, 55), 52 / 55 * 100);
assert.ok(isNaN(S.qualidade(10, 0)));
const r = S.calcular(cfg10, { tmaSeg: 380, notas: { 5: 12, 4: 8, 3: 0, 2: 0, 1: 0 }, fcr: 83, atend: 55, registros: 55 });
assert.strictEqual(r.csatMedia, 4.6);
assert.deepStrictEqual(r.pontos, { csat: 105, fcr: 106, qual: 110, tma: 96 });   // 100% de registro = 5 p.p. acima da meta de 95 → +10
assert.strictEqual(r.total, 104.7);   // 31,5 + 26,5 + 27,5 + 19,2 (sem arredondar parcelas)
assert.strictEqual(r.trava, false);
assert.strictEqual(r.valores.prod, 55);   // o volume continua disponível, só não pontua sozinho

// teto e piso
assert.strictEqual(S.pontosIndicador(cfg.indicadores.fcr, 100, 120), 120);
assert.strictEqual(S.pontosIndicador(cfg.indicadores.tma, 3600, 120), 0);

// trava de qualidade: CSAT < 4,0 → TMA pela metade (a qualidade de registro não é afetada)
const t = S.calcular(cfg, { tmaSeg: 360, notas: { 5: 0, 4: 0, 3: 10, 2: 0, 1: 0 }, fcr: 80, atend: 50, registros: 48 });
assert.strictEqual(t.trava, true);
assert.strictEqual(t.pontos.tma, 50); assert.strictEqual(t.pontos.qual, 102);   // 96% = +1 p.p. → +2

// sem volume ou sem registros informados → não calcula
assert.strictEqual(S.calcular(cfg, { tmaSeg: 360, notas: { 5: 1 }, fcr: 80, atend: 0, registros: 0 }), null);
assert.strictEqual(S.calcular(cfg, { tmaSeg: 360, notas: { 5: 1 }, fcr: 80, atend: 50 }), null);

// versões de metas antigas (com Produtividade) continuam calculando os dias antigos
const antigo = { indicadores: { csat: { ...cfg.indicadores.csat, peso: 43 }, fcr: { ...cfg.indicadores.fcr, peso: 35 }, tma: { ...cfg.indicadores.tma, peso: 17 }, prod: { ...S.PROD_LEGADO, meta: 50, degrau: 1, pontos: 1, peso: 5 } }, travaCsatMin: 4, teto: 120 };
assert.deepStrictEqual(S.indicadoresDe(antigo), S.INDICADORES_LEGADO);
assert.strictEqual(S.validarConfig(antigo), '');
assert.strictEqual(S.calcular(antigo, { tmaSeg: 360, notas: { 5: 10 }, fcr: 80, atend: 55 }).pontos.prod, 105);

// sem avaliações → calcula só com os demais indicadores (veja o bloco "sem CSAT" no fim)
assert.ok(S.calcular(cfg, { tmaSeg: 360, notas: {}, fcr: 80, atend: 50, registros: 50 }).semCsat);

// validação de pesos
const ruim = JSON.parse(JSON.stringify(cfg)); ruim.indicadores.csat.peso = 50;
assert.ok(S.validarConfig(ruim).includes('100'));
assert.strictEqual(S.validarConfig(cfg), '');

// vigência
const v = [{ from: '2000-01-01', config: 'a' }, { from: '2026-12-01', config: 'b' }];
assert.strictEqual(S.configNaData(v, '2026-11-30').config, 'a');
assert.strictEqual(S.configNaData(v, '2026-12-01').config, 'b');
console.log('scoring: ok');

/* Dia sem nenhuma avaliação de CSAT: pontua só os indicadores lançados, com o peso do CSAT redistribuído. */
(function () {
  const assert = require('assert');
  const S = require('../public/js/scoring.js');
  const cfg = S.CONFIG_PADRAO;
  const base = { tmaSeg: 360, fcr: 80, atend: 100, registros: 95 };   // tudo exatamente na meta
  const com = S.calcular(cfg, { ...base, notas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 10 } });
  const sem = S.calcular(cfg, { ...base, notas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  assert.ok(sem && sem.semCsat && sem.csatMedia === null && sem.pontos.csat === null, 'calcula sem CSAT');
  assert.strictEqual(sem.total, 100, 'tudo na meta = 100 pontos, mesmo sem CSAT (escala preservada)');
  assert.ok(!sem.trava, 'sem CSAT não há trava');
  assert.ok(!com.semCsat);
  // FCR 10 pontos acima da meta (+20 pts) com pesos 25/25/20: (120*25 + 100*25 + 100*20)/70 ≈ 107,1
  const sem2 = S.calcular(cfg, { ...base, fcr: 90, notas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  assert.strictEqual(sem2.total, 107.1, 'peso do CSAT redistribuído proporcionalmente');
  // dado faltando que não é CSAT continua sendo erro
  assert.strictEqual(S.calcular(cfg, { ...base, fcr: NaN, notas: { 5: 0 } }), null);
  console.log('scoring sem CSAT: ok');
})();
