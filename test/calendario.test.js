'use strict';
/* Calendário do ranking: dias desconsiderados saem da pontuação; recálculo do FCR pela base do IXC. */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js');
const Fake = require('./fake-mongo.js');
const { painelRanking } = require('../server/ranking.js');
const { painelGerencial } = require('../server/gerencial.js');

async function cenario(nome, driver) {
  await driver.init(); await driver.dropAll();
  const s = await Store.comDriver(driver), t = m => `[${nome}] ${m}`;
  const ana = (await s.criarUsuario({ nome: 'Ana', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  const bia = (await s.criarUsuario({ nome: 'Bia', apelido: 'Bibi', usuario: 'bia', senha: 'abc12345' })).user;
  const lanc = (d, u, extra = {}) => s.lancar(d, u.id, { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53, ...extra });
  for (const d of ['2026-11-05', '2026-11-10', '2026-11-11']) { await lanc(d, ana); await lanc(d, bia); }
  await lanc('2026-11-05', ana, { fcr: 10, tmaSeg: 2000 });   // dia ruim da Ana (ex.: instabilidade do sistema)

  const antes = await painelRanking(s, '2026-11', true);
  const pontosAna = () => painelRanking(s, '2026-11', true).then(r => r.top.find(p => p.nome === 'Aninha').pontos);
  const p0 = await pontosAna();
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 3, t('3 dias contam'));

  assert.ok((await s.salvarDiasExcluidos('2026-11', ['2026-11-05'])).ok, t('salva dia desconsiderado'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 2, t('dia desconsiderado sai das entradas'));
  assert.strictEqual((await s.entradasBrutas({ userId: ana.id })).length, 3, t('lançamento continua guardado'));
  assert.ok(await pontosAna() < p0, t('o dia desconsiderado deixa de somar pontos'));
  const g = await painelGerencial(s, '2026-11');
  assert.strictEqual(g.pessoas.find(p => p.apelido === 'Aninha').lancamentos, 2, t('painel gerencial também ignora o dia'));
  assert.deepStrictEqual(await s.diasExcluidosDoMes('2026-11'), ['2026-11-05'], t('lista do mês'));
  assert.ok(antes.top.length === 2, t('ranking com 2 pessoas'));

  assert.ok((await s.salvarDiasExcluidos('2026-11', ['2026-12-01'])).erro, t('rejeita dia fora do mês'));
  assert.ok((await s.salvarDiasExcluidos('2026-11', ['x'])).erro, t('rejeita dia inválido'));
  const cal = await s.calendarioDoMes('2026-11');
  assert.deepStrictEqual(cal.dias.map(d => [d.data, d.lancamentos]), [['2026-11-05', 2], ['2026-11-10', 2], ['2026-11-11', 2]], t('calendário mostra os lançamentos por dia'));

  // seleção de dias só para o Dashboard: vale mesmo para dia desconsiderado, sem alterar o calendário do ranking
  const gd = await painelGerencial(s, '2026-11', ['2026-11-05', '2026-11-10']);
  assert.strictEqual(gd.pessoas.find(p => p.apelido === 'Aninha').lancamentos, 2, t('Dashboard com dias escolhidos'));
  assert.ok(gd.pessoas.find(p => p.apelido === 'Aninha').fcr < g.pessoas.find(p => p.apelido === 'Aninha').fcr, t('o dia ruim escolhido derruba o FCR da Ana'));
  assert.deepStrictEqual(gd.diasEscolhidos, ['2026-11-05', '2026-11-10'], t('devolve os dias escolhidos'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 2, t('calendário do ranking não mudou'));

  assert.ok((await s.salvarDiasExcluidos('2026-11', [])).ok, t('limpar exclusões'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 3, t('todos os dias voltam a contar'));

  // recálculo do FCR pela base do IXC: 53 registros, 10 viraram OS → FCR 81,1%
  await s.d.saveIxc({ data: '2026-11-10', userId: ana.id, registros: 53, semOs: 43, fcr: 81.1, importadoEm: 'x' });
  const r = await s.recalcularFcr('2026-11');
  assert.ok(r.ok && r.recalculados === 1, t('recalcula 1 lançamento'));
  assert.strictEqual((await s.entradasBrutas({ data: '2026-11-10', userId: ana.id }))[0].fcr, 81.1, t('FCR veio da base do IXC'));
  assert.strictEqual((await s.recalcularFcr('2026-11')).recalculados, 0, t('segunda vez não muda nada'));
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cal-'));
  await cenario('json', new JsonDriver(dir));
  fs.rmSync(dir, { recursive: true, force: true });
  await cenario('mongo-falso', new MongoDriver('mongodb://falso', 'ranking_teste', Fake));
  console.log('calendario: ok');
})().catch(e => { console.error(e); process.exit(1); });
