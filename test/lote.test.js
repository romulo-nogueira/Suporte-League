'use strict';
/* Remoções em lote (excluir atendente / limpar atendentes): mesmo resultado no arquivo JSON e no MongoDB (falso). */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js');
const Fake = require('./fake-mongo.js');

async function cenario(nome, driver) {
  await driver.init(); await driver.dropAll();
  const s = await Store.comDriver(driver), t = m => `[${nome}] ${m}`;
  const adm = (await s.criarUsuario({ nome: 'Chefe', usuario: 'chefe', senha: 'segredo1234' }, 'admin')).user;
  const ana = (await s.criarUsuario({ nome: 'Ana', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  const bia = (await s.criarUsuario({ nome: 'Bia', apelido: 'Bibi', usuario: 'bia', senha: 'abc12345' })).user;
  for (const u of [ana, bia]) {
    await s.lancar('2026-12-10', u.id, { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53 });
    await s.lancar('2026-12-11', u.id, { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53 });
    await s.concederBonus({ userId: u.id, data: '2026-12-10', pontos: 5, tipo: 'outro', motivo: 'teste' });
    await s.criarComentario(u, 'recado de ' + u.nome);
  }
  await s.criarComentario(adm, 'recado do admin');

  assert.ok((await s.excluirAtendente(ana.id)).ok, t('exclui a Ana'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 0, t('lançamentos da Ana sumiram'));
  assert.strictEqual((await s.entradas({ userId: bia.id })).length, 2, t('lançamentos da Bia ficaram'));
  assert.strictEqual((await s.listarBonus({ userId: ana.id })).length, 0, t('bônus da Ana sumiram'));
  assert.strictEqual((await s.listarBonus({ userId: bia.id })).length, 1, t('bônus da Bia ficaram'));
  assert.strictEqual((await s.d.listComentarios()).length, 2, t('recado da Ana sumiu; Bia e admin ficaram'));

  const r = await s.limparAtendentes();
  assert.deepStrictEqual([r.atendentes, r.lancamentos, r.bonus, r.recados], [1, 2, 1, 1], t('contagens da limpeza'));
  assert.strictEqual((await s.d.listComentarios()).length, 1, t('só o recado do admin ficou'));
  assert.ok(await s.existeAdmin(), t('admin mantido'));
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-'));
  await cenario('json', new JsonDriver(dir));
  fs.rmSync(dir, { recursive: true, force: true });
  await cenario('mongo-falso', new MongoDriver('mongodb://falso', 'ranking_teste', Fake));
  console.log('lote: ok');
})().catch(e => { console.error(e); process.exit(1); });
