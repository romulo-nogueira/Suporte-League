'use strict';
/* Tipos de bônus/ônus criados pela supervisão e penalização (ônus) por erro operacional. */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js');
const Fake = require('./fake-mongo.js');
const { painelRanking, painelAtendente } = require('../server/ranking.js');
const { painelGerencial } = require('../server/gerencial.js');

async function cenario(nome, driver) {
  await driver.init(); await driver.dropAll();
  const s = await Store.comDriver(driver), t = m => `[${nome}] ${m}`;
  const ana = (await s.criarUsuario({ nome: 'Ana', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  await s.lancar('2026-11-10', ana.id, { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53 });
  const pts = async () => (await painelAtendente(s, ana.id, '2026-11')).pontosMes;
  const base = await pts();

  const fixos = (await s.listarTiposBonus()).map(x => x.id);
  assert.deepStrictEqual(fixos, ['elogio', 'outro', 'erro_operacional'], t('3 tipos fixos'));

  // tipos criados pela supervisão
  const novo = (await s.salvarTipoBonus(null, { nome: '  Ajudou o   colega ', natureza: 'bonus', pontos: 7 })).tipo;
  assert.ok(novo && novo.nome === 'Ajudou o colega' && novo.natureza === 'bonus', t('cria tipo de bônus'));
  const falha = (await s.salvarTipoBonus(null, { nome: 'Cliente transferido errado', natureza: 'onus', pontos: 8 })).tipo;
  assert.strictEqual(falha.natureza, 'onus', t('cria tipo de ônus'));
  assert.ok((await s.salvarTipoBonus(null, { nome: 'ajudou o colega', natureza: 'bonus', pontos: 3 })).erro, t('nome repetido (sem diferenciar maiúsculas)'));
  assert.ok((await s.salvarTipoBonus(null, { nome: 'x', natureza: 'bonus', pontos: 3 })).erro, t('nome curto'));
  assert.ok((await s.salvarTipoBonus(null, { nome: 'Teste', natureza: 'bonus', pontos: 0 })).erro, t('pontos inválidos'));
  assert.ok((await s.salvarTipoBonus('elogio', { nome: 'Outro', natureza: 'bonus', pontos: 3 })).erro, t('tipo fixo não muda'));
  assert.ok((await s.excluirTipoBonus('erro_operacional')).erro, t('tipo fixo não apaga'));
  assert.strictEqual((await s.salvarTipoBonus(novo.id, { nome: 'Ajudou o colega', natureza: 'bonus', pontos: 9 })).tipo.pontos, 9, t('edita tipo criado'));

  // bônus com tipo criado: soma
  const b = (await s.concederBonus({ userId: ana.id, data: '2026-11-10', tipo: novo.id, pontos: 9 })).bonus;
  assert.ok(b.pontos === 9 && b.natureza === 'bonus' && b.tipoNome === 'Ajudou o colega', t('bônus do tipo criado'));
  assert.strictEqual(Math.round((await pts() - base) * 10) / 10, 9, t('bônus soma nos pontos'));

  // ônus: tira pontos (gravado negativo)
  const o = (await s.concederBonus({ userId: ana.id, data: '2026-11-10', tipo: 'erro_operacional', pontos: 6, motivo: 'Cliente transferido errado' })).bonus;
  assert.ok(o.pontos === -6 && o.natureza === 'onus', t('ônus gravado negativo'));
  assert.strictEqual(Math.round((await pts() - base) * 10) / 10, 3, t('ônus tira pontos (9 − 6)'));
  const pa = await painelAtendente(s, ana.id, '2026-11');
  assert.deepStrictEqual([pa.pontosDetalhe.bonus, pa.pontosDetalhe.onus], [9, -6], t('detalhe separa bônus e ônus'));
  assert.ok(pa.bonusMes.some(x => x.pontos === -6), t('o atendente vê o ônus na lista'));
  const g = await painelGerencial(s, '2026-11');
  assert.strictEqual(g.pessoas[0].onus, -6, t('painel gerencial traz o ônus'));
  assert.strictEqual((await painelRanking(s, '2026-11', true)).top[0].pontos, await pts(), t('ranking usa o total com ônus'));
  assert.ok((await s.concederBonus({ userId: ana.id, data: '2026-11-10', tipo: 'inexistente', pontos: 5 })).erro, t('tipo inválido'));
  assert.ok((await s.concederBonus({ userId: ana.id, data: '2026-11-10', tipo: 'erro_operacional', pontos: -5 })).erro, t('pontos sempre positivos no formulário'));

  // apagar o tipo mantém os lançamentos antigos, com o nome
  assert.ok((await s.excluirTipoBonus(novo.id)).ok, t('apaga tipo criado'));
  assert.ok((await s.listarBonus({})).some(x => x.tipoNome === 'Ajudou o colega'), t('lançamento antigo guarda o nome do tipo'));
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bo-'));
  await cenario('json', new JsonDriver(dir));
  fs.rmSync(dir, { recursive: true, force: true });
  await cenario('mongo-falso', new MongoDriver('mongodb://falso', 'ranking_teste', Fake));
  console.log('bonus-onus: ok');
})().catch(e => { console.error(e); process.exit(1); });
