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
const r = S.calcular(cfg10,{ tmaSeg: 380, notas: { 5: 12, 4: 8, 3: 0, 2: 0, 1: 0 }, fcr: 83, atend: 55 });
assert.strictEqual(r.csatMedia, 4.6);
assert.deepStrictEqual(r.pontos, { csat: 105, fcr: 106, tma: 96, prod: 105 });
assert.strictEqual(r.total, 103.8);   // 45,15 + 37,1 + 16,32 + 5,25 (sem arredondar parcelas)
assert.strictEqual(r.trava, false);

// teto e piso
assert.strictEqual(S.pontosIndicador(cfg.indicadores.fcr, 100, 120), 120);
assert.strictEqual(S.pontosIndicador(cfg.indicadores.tma, 3600, 120), 0);

// trava de qualidade: CSAT < 4,0 → TMA e produtividade pela metade
const t = S.calcular(cfg, { tmaSeg: 360, notas: { 5: 0, 4: 0, 3: 10, 2: 0, 1: 0 }, fcr: 80, atend: 50 });
assert.strictEqual(t.trava, true);
assert.strictEqual(t.pontos.tma, 50); assert.strictEqual(t.pontos.prod, 50);

// sem avaliações → não calcula
assert.strictEqual(S.calcular(cfg, { tmaSeg: 360, notas: {}, fcr: 80, atend: 50 }), null);

// validação de pesos
const ruim = JSON.parse(JSON.stringify(cfg)); ruim.indicadores.csat.peso = 50;
assert.ok(S.validarConfig(ruim).includes('100'));
assert.strictEqual(S.validarConfig(cfg), '');

// vigência
const v = [{ from: '2000-01-01', config: 'a' }, { from: '2026-12-01', config: 'b' }];
assert.strictEqual(S.configNaData(v, '2026-11-30').config, 'a');
assert.strictEqual(S.configNaData(v, '2026-12-01').config, 'b');
console.log('scoring: ok');
