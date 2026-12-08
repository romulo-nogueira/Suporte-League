'use strict';
const assert = require('assert');
const G = require('../server/gamificacao.js');

const e = (data, total, extra = {}) => ({ userId: 'a', data, total, notas: { 5: 3, 4: 2 }, fcr: 80, ...extra });

// sequência: dias >= 100 contam; do 2º seguido em diante +5 por dia acumulado (teto +25); abaixo de 100 zera
const dias = [e('2026-12-01', 101), e('2026-12-02', 100), e('2026-12-03', 105), e('2026-12-04', 99), e('2026-12-05', 100)];
const s = G.sequenciaDoMes(dias);
assert.deepStrictEqual(s.dias.map(d => d.seq), [1, 2, 3, 0, 1]);
assert.deepStrictEqual(s.dias.map(d => d.bonus), [0, 5, 10, 0, 0]);
assert.strictEqual(s.melhor, 3); assert.strictEqual(s.atual, 1);
const longa = G.sequenciaDoMes(Array.from({ length: 9 }, (_, i) => e(`2026-12-0${i + 1}`, 100)));
assert.strictEqual(longa.dias[8].bonus, 25, 'teto do bônus de sequência');
// ordem de entrada não importa
assert.strictEqual(G.sequenciaDoMes([...dias].reverse()).melhor, 3);

// pontos da temporada: base + sequência + bônus manual (usuário só com bônus também aparece)
const P = G.pontosPorUsuario(dias, [{ userId: 'a', pontos: 10 }, { userId: 'b', pontos: 7.5 }]);
assert.strictEqual(P.get('a').base, 505); assert.strictEqual(P.get('a').sequencia, 15); assert.strictEqual(P.get('a').bonus, 10);
assert.strictEqual(P.get('a').total, 530);
assert.strictEqual(P.get('b').total, 7.5);

// conquistas
const hist = [
  ...Array.from({ length: 5 }, (_, i) => e(`2026-11-0${i + 1}`, 101)),                           // 5 seguidos em novembro
  e('2026-12-01', 112, { notas: { 5: 6 }, fcr: 96 })                                             // dia 110+, CSAT 5,0, FCR 95+
];
const c = Object.fromEntries(G.conquistas(hist, [{ userId: 'a', data: '2026-12-02', pontos: 10, tipo: 'elogio' }]).map(x => [x.id, x]));
assert.ok(c.seq5.conquistada && c.seq5.data === '2026-11-05');
assert.ok(!c.seq10.conquistada && c.seq10.progresso.alvo === 10);
assert.ok(c.dia110.conquistada && c.csat5.conquistada && c.fcr95.conquistada && c.elogio.conquistada);
assert.ok(!c.ouro.conquistada && !c.diamante.conquistada);
// CSAT 5,0 exige ao menos 5 avaliações
assert.ok(!G.conquistas([e('2026-12-01', 100, { notas: { 5: 4 } })], []).find(x => x.id === 'csat5').conquistada);
// bônus que não é elogio não dá a conquista de elogio
assert.ok(!G.conquistas([], [{ userId: 'a', data: '2026-12-02', pontos: 5, tipo: 'outro' }]).find(x => x.id === 'elogio').conquistada);
// Ouro por pontos acumulados no mês (inclui bônus)
const mes = Array.from({ length: 19 }, (_, i) => e(`2026-12-${String(i + 1).padStart(2, '0')}`, 105));
const ouro = G.conquistas(mes, [{ userId: 'a', data: '2026-12-20', pontos: 50, tipo: 'outro' }]).find(x => x.id === 'ouro');
assert.ok(ouro.conquistada, 'ouro com sequência + bônus');

// ---------- missão coletiva (CSAT do time na semana) ----------
const Scoring = require('../public/js/scoring.js');
const cfgs = [{ from: '2000-01-01', config: Scoring.CONFIG_PADRAO }];   // meta de CSAT 4,5
const ent = (userId, data, notas) => ({ userId, data, notas, total: 100 });
const boas = { 5: 10 }, ruins = { 5: 2, 4: 2, 3: 6 };

assert.strictEqual(G.segundaDe('2026-12-06'), '2026-11-30', 'domingo pertence à semana que começou na segunda anterior');
assert.strictEqual(G.segundaDe('2026-12-07'), '2026-12-07');
assert.strictEqual(G.addDias('2026-12-31', 1), '2027-01-01');

const semana = [ent('a', '2026-12-01', boas), ent('b', '2026-12-02', boas), ent('b', '2026-12-04', boas)];
let m = G.missoesSemanais(semana, cfgs, '2026-12-10');
assert.strictEqual(m.length, 1); assert.strictEqual(m[0].status, 'cumprida');
assert.deepStrictEqual(m[0].participantes.sort(), ['a', 'b']); assert.strictEqual(m[0].dataBonus, '2026-12-04');
assert.strictEqual(G.missoesSemanais(semana, cfgs, '2026-12-04')[0].status, 'andamento', 'semana não encerrada não paga');
assert.strictEqual(G.missoesSemanais(semana, cfgs, '2026-12-06')[0].status, 'andamento', 'o próprio domingo ainda é a semana');
assert.strictEqual(G.missoesSemanais(semana, cfgs, '2026-12-07')[0].status, 'cumprida', 'segunda seguinte encerra a semana');

// um atendente abaixo da meta derruba a missão de todos
m = G.missoesSemanais([ent('a', '2026-12-01', boas), ent('b', '2026-12-02', ruins)], cfgs, '2026-12-10');
assert.strictEqual(m[0].status, 'nao_cumprida'); assert.deepStrictEqual(m[0].bateram, ['a']);
// CSAT da semana soma as notas de todos os dias (10 notas 5 + 10 notas 3 = 4,0 < 4,5)
m = G.missoesSemanais([ent('a', '2026-12-01', { 5: 10 }), ent('a', '2026-12-02', { 3: 10 })], cfgs, '2026-12-10');
assert.strictEqual(m[0].csat.a, 4); assert.strictEqual(m[0].status, 'nao_cumprida');
// semanas diferentes são avaliadas separadamente (sex e a segunda seguinte)
m = G.missoesSemanais([ent('a', '2026-12-04', boas), ent('a', '2026-12-07', ruins)], cfgs, '2026-12-20');
assert.deepStrictEqual(m.map(x => x.status), ['cumprida', 'nao_cumprida']);
// meta exata conta
assert.strictEqual(G.missoesSemanais([ent('a', '2026-12-01', { 5: 1, 4: 1 })], cfgs, '2026-12-20')[0].status, 'cumprida');

// bônus pago ao mês do último dia lançado da semana; só semanas cumpridas
const virada = G.missoesSemanais([ent('a', '2026-12-30', boas), ent('a', '2027-01-02', boas)], cfgs, '2027-01-20');
assert.strictEqual(G.missoesPagasNoMes(virada, '2027-01').length, 1); assert.strictEqual(G.missoesPagasNoMes(virada, '2026-12').length, 0);
const pagas = G.missoesPagasNoMes(G.missoesSemanais(semana, cfgs, '2026-12-10'), '2026-12');
const PM = G.pontosPorUsuario([ent('a', '2026-12-01', boas)], [], pagas);
assert.strictEqual(PM.get('a').missao, 20); assert.strictEqual(PM.get('a').total, 120);
assert.strictEqual(PM.get('b').missao, 20, 'participante sem lançamento no mês também recebe');
assert.deepStrictEqual(G.limitesDoMes('2026-12'), { desde: '2026-11-30', ate: '2027-01-07' });

console.log('gamificação: ok');
