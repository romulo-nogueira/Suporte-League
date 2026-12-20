'use strict';
/* Acessos à plataforma: presença em memória + registro por mês (json e mongo falso). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, hoje } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js'), Fake = require('./fake-mongo.js');
const { Presenca, JANELA } = require('../server/presenca.js');

/* presença */
const P = new Presenca(), t0 = 1_000_000;
let r = P.batida('abcdefgh1', 'u1', '2026-12-18', t0);
assert.ok(r.contar && r.gravar, '1º sinal da aba conta como acesso');
r = P.batida('abcdefgh1', 'u1', '2026-12-18', t0 + 60000);
assert.ok(!r.contar && !r.gravar, 'sinais seguintes não contam nem gravam');
r = P.batida('abcdefgh1', 'u1', '2026-12-18', t0 + 11 * 60000);
assert.ok(!r.contar && r.gravar, 'a cada 10 min atualiza o último acesso');
P.batida('abcdefgh2', 'u1', '2026-12-18', t0 + 11 * 60000);   // 2ª aba da mesma pessoa
P.batida('abcdefgh3', null, '2026-12-18', t0 + 11 * 60000);   // visitante
P.batida('abcdefgh4', null, '2026-12-18', t0 + 11 * 60000);   // visitante
let on = P.online(t0 + 11 * 60000 + 5000);
assert.strictEqual(on.pessoas.length, 1, 'duas abas da mesma pessoa = 1 pessoa online');
assert.strictEqual(on.visitantes, 2);
assert.strictEqual(P.online(t0 + 11 * 60000 + JANELA + 1000).pessoas.length, 0, 'sem sinal por 2,5 min some da lista');
assert.ok(P.ultimoSinal('u1'));
r = P.batida('abcdefgh1', 'u1', '2026-12-19', t0 + 12 * 60000);
assert.ok(r.contar, 'novo dia conta de novo');
r = P.batida('abcdefgh3', 'u9', '2026-12-19', t0 + 12 * 60000);
assert.ok(r.contar, 'visitante que faz login conta como acesso da pessoa');

async function cenario(nome, driver) {
  const t = m => `[${nome}] ${m}`;
  const s = await Store.comDriver(driver);
  const a = (await s.criarUsuario({ nome: 'Ana A', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  const b = (await s.criarUsuario({ nome: 'Beto B', apelido: 'Betão', usuario: 'beto', senha: 'abc12345' })).user;
  const mes = hoje().slice(0, 7);
  await Promise.all([s.registrarAcesso(a.id, true), s.registrarAcesso(a.id, true), s.registrarAcesso(null, true), s.registrarAcesso(b.id, false)]);   // juntos: a fila não perde nenhum
  const r = await s.resumoAcessos(mes);
  assert.strictEqual(r.total, 4, t('2 da Ana + 1 visitante + 1 do Beto (ainda não constava no dia)'));
  assert.strictEqual(r.pessoas[a.id].acessos, 2); assert.strictEqual(r.pessoas[a.id].dias, 1);
  assert.strictEqual(r.pessoas[b.id].acessos, 1);
  assert.strictEqual(r.porDia.length, 1); assert.strictEqual(r.porDia[0].visitantes, 1); assert.strictEqual(r.porDia[0].pessoas, 2);
  assert.ok(r.ultimo[a.id] && r.ultimo[b.id], t('último acesso gravado'));
  assert.strictEqual((await s.resumoAcessos('2000-01')).total, 0, t('mês sem dados'));
  assert.ok((await s.listarUsuarios()).length >= 2);
  await s.d.dropAll(); assert.strictEqual((await s.resumoAcessos(mes)).total, 0, t('limpeza total apaga os acessos'));
  await s.close();
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ace-'));
  await cenario('json', new JsonDriver(dir));
  await cenario('mongo', new MongoDriver('mongodb://falso', 'ace_teste', Fake));
  fs.rmSync(dir, { recursive: true });
  console.log('acessos: ok');
})().catch(e => { console.error(e); process.exit(1); });
