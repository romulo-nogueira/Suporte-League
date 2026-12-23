'use strict';
/* Painel gerencial: consolidado do time e números individuais no mês. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const { painelGerencial } = require('../server/gerencial.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ger-'));
  const s = await Store.comDriver(new JsonDriver(dir));
  const ana = (await s.criarUsuario({ nome: 'Ana Souza', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  const bia = (await s.criarUsuario({ nome: 'Bia Lima', apelido: 'Bibi', usuario: 'bia', senha: 'abc12345' })).user;
  await s.criarUsuario({ nome: 'Caio Dias', apelido: 'Cacá', usuario: 'caio', senha: 'abc12345' });   // sem lançamentos
  await s.lancar('2026-12-02', ana.id, { tmaSeg: 300, notas: { 5: 8, 4: 2 }, fcr: 90, atend: 100, registros: 98 });
  await s.lancar('2026-12-03', ana.id, { tmaSeg: 420, notas: {}, fcr: 80, atend: 50, registros: 40 });   // dia sem CSAT
  await s.lancar('2026-12-02', bia.id, { tmaSeg: 360, notas: { 5: 1, 3: 1 }, fcr: 70, atend: 60, registros: 54 });
  await s.lancar('2026-11-10', bia.id, { tmaSeg: 360, notas: { 5: 2 }, fcr: 80, atend: 30, registros: 30 });
  const g = await painelGerencial(s, '2026-12');
  assert.strictEqual(g.pessoas.length, 3, 'todos os atendentes ativos aparecem');
  const A = g.pessoas.find(p => p.apelido === 'Aninha');
  assert.strictEqual(A.nome, 'Ana Souza', 'o gerencial mostra o nome real');
  assert.strictEqual(A.atend, 150); assert.strictEqual(A.registros, 138); assert.strictEqual(A.qual, 92);
  assert.strictEqual(A.csat, 4.8, 'CSAT só pelas notas existentes'); assert.strictEqual(A.diasSemCsat, 1); assert.strictEqual(A.dias, 2);
  const pa = await require('../server/ranking.js').painelAtendente(s, ana.id, '2026-12');
  assert.strictEqual(pa.mensal.fcr, A.fcr, 'o atendente vê o mesmo FCR do mês que a supervisão');
  assert.strictEqual(pa.mensal.csat, A.csat, 'mesmo CSAT do mês'); assert.strictEqual(pa.mensal.tma, A.tma, 'mesmo TMA do mês');
  assert.deepStrictEqual([pa.mensal.atend, pa.mensal.registros, pa.mensal.dias], [150, 138, 2], 'consolidado do mês: volume, registros e dias');
  assert.deepStrictEqual(pa.porDia.map(x => x.data), ['2026-12-02', '2026-12-03'], 'dia a dia do atendente');
  assert.strictEqual(A.fcr, 87.1, 'FCR = registros sem OS ÷ registros (não pesa pelo volume do OPA): (98×0,90 + 40×0,80) ÷ 138'); assert.strictEqual(A.tma, 340);
  assert.strictEqual(A.porDia.length, 2, 'ficha: um item por dia lançado'); assert.deepStrictEqual([A.porDia[0].data, A.porDia[0].registros, A.porDia[0].avaliacoes], ['2026-12-02', 98, 10]);
  assert.strictEqual(g.time.atend, 210, 'consolidado soma o time'); assert.strictEqual(g.time.lancamentos, 3);
  assert.strictEqual(g.time.comLancamento, 2); assert.deepStrictEqual(g.time.semLancamento, ['Cacá']);
  assert.strictEqual(g.serie.length, 2, 'uma linha por dia lançado'); assert.strictEqual(g.serie[0].lancaram, 2);
  assert.strictEqual(g.anterior.atend, 30, 'mês anterior para comparação');
  assert.ok(g.pessoas[0].pontos >= g.pessoas[1].pontos, 'ordenado por pontos');
  assert.strictEqual(g.pessoas.find(p => p.apelido === 'Cacá').pos, null, 'sem lançamento não tem posição');
  assert.ok(g.metas.csat && g.metas.qual);
  await s.close(); fs.rmSync(dir, { recursive: true });
  console.log('gerencial: ok');
})().catch(e => { console.error(e); process.exit(1); });
