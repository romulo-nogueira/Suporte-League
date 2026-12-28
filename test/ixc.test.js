'use strict';
/* Importação da base do IXC: leitura do CSV, vínculo de nomes e gravação (registros + FCR). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const IXC = require('../public/js/ixc.js');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');

const csv = [
  '"ID ATENDIMENTO","STATUS","VIROU OS?","DATA DE ABERTURA","COLABORADOR","ASSUNTO"',
  '1,Solucionado,Não,01/12/26 - 06:15:28,ANA MARIA SOUZA,"Boleto, 2ª via"',
  '2,Solucionado,Sim,01/12/26 - 07:00:00,ANA MARIA SOUZA,LOS',
  '3,Novo,Não,01/12/26 - 08:00:00,ANA MARIA SOUZA,LOS',
  '4,Solucionado,Não,02/12/26 - 08:00:00,ANA MARIA SOUZA,LOS',
  '5,Solucionado,Não,01/12/26 - 09:00:00,Bruno Lima,LOS',
  '6,Solucionado,Não,01/12/26 - 09:30:00,,LOS',
  ''
].join('\r\n');

(async () => {
  const r = IXC.agregar(csv);
  assert.strictEqual(r.total, 6); assert.strictEqual(r.semColaborador, 1);
  const ana1 = r.linhas.find(l => l.nome === 'ANA MARIA SOUZA' && l.data === '2026-12-01');
  assert.deepStrictEqual([ana1.total, ana1.semOs], [3, 2], 'conta registros e quantos não viraram OS (campo com vírgula entre aspas ok)');
  assert.ok(IXC.agregar('a,b\n1,2').erro, 'sem as colunas esperadas');
  assert.ok(IXC.agregar(csv.replace(/,/g, ';').replace(/"Boleto; 2ª via"/, 'Boleto')).linhas.length === 3, 'aceita ponto e vírgula');

  const sug = IXC.sugerir(['ANA MARIA SOUZA', 'Bruno Lima', 'Zé Ninguém'], [{ id: 'a', nome: 'Ana Souza' }, { id: 'b', nome: 'Bruno Lima' }, { id: 'c', nome: 'Outra Pessoa', nomeIxc: 'Zé Ninguém' }]);
  assert.deepStrictEqual(sug, { 'ANA MARIA SOUZA': 'a', 'Bruno Lima': 'b', 'Zé Ninguém': 'c' }, 'sugere por primeiro+último nome, nome igual e vínculo salvo');

  const sug2 = IXC.sugerir(['FÁBIO SINÉZIO ARAGÃO SANTOS', 'JOÃO PEDRO ANDRADE CANTANHEDE', 'JOÃO GUILHERME SOARES OLIVEIRA'], [{ id: 'f', nome: 'Fábio Aragão' }, { id: 'j1', nome: 'João Oliveira' }, { id: 'j2', nome: 'João Pedro' }]);
  assert.deepStrictEqual(sug2, { 'FÁBIO SINÉZIO ARAGÃO SANTOS': 'f', 'JOÃO PEDRO ANDRADE CANTANHEDE': 'j2', 'JOÃO GUILHERME SOARES OLIVEIRA': 'j1' }, 'reconhece nome parcial (sem apelido) e não confunde dois Joões');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ixc-'));
  const s = await Store.comDriver(new JsonDriver(dir));
  const ana = (await s.criarUsuario({ nome: 'Ana Souza', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  const bia = (await s.criarUsuario({ nome: 'Bia Lima', apelido: 'Bibi', usuario: 'bia', senha: 'abc12345' })).user;
  await s.lancar('2026-12-01', ana.id, { tmaSeg: 360, notas: { 5: 4 }, fcr: 10, atend: 50, registros: 5 });   // já existe, com FCR/registros provisórios
  const o = await s.importarIxc(r.linhas, { 'ANA MARIA SOUZA': ana.id, 'Bruno Lima': bia.id, 'FANTASMA': 'x' });
  assert.strictEqual(o.guardados, 3); assert.strictEqual(o.recalculados, 1); assert.strictEqual(o.pessoas, 2);
  const e = (await s.entradas({ data: '2026-12-01', userId: ana.id }))[0];
  assert.strictEqual(e.registros, 3); assert.strictEqual(e.fcr, 66.7); assert.strictEqual(e.tmaSeg, 360); assert.deepStrictEqual(e.notas[5], 4, 'não mexe em TMA nem notas');
  assert.ok(e.total > 0 && e.atend === 50);
  assert.strictEqual(e.os, 1, 'guarda quantos registros viraram OS (3 registros, 2 sem OS)');
  const { painelAtendente } = require('../server/ranking.js'), { painelGerencial } = require('../server/gerencial.js');
  const pa = await painelAtendente(s, ana.id, '2026-12');
  assert.strictEqual(pa.ultimo.valores.os, 1, 'painel do atendente mostra as OS do dia'); assert.strictEqual(pa.mensal.os, 1); assert.strictEqual(pa.mensal.osRegistros, 3);
  assert.strictEqual((await painelGerencial(s, '2026-12')).time.os, 1, 'gerencial soma as OS');
  await s.lancar('2026-12-01', ana.id, { tmaSeg: 360, notas: { 5: 4 }, fcr: 50, atend: 50, registros: 3 });   // FCR e registros digitados à mão ≠ base: vale a base do IXC
  const forcada = (await s.entradas({ data: '2026-12-01', userId: ana.id }))[0];
  assert.strictEqual(forcada.fcr, 66.7, 'com a base importada o FCR digitado é ignorado'); assert.strictEqual(forcada.registros, 3, 'e os registros também'); assert.strictEqual(forcada.os, 1, 'OS vem da base');
  await s.importarIxc(r.linhas, { 'ANA MARIA SOUZA': ana.id, 'Bruno Lima': bia.id });
  const g = await s.listarIxc({ data: '2026-12-02' });
  assert.strictEqual(g.length, 1); assert.strictEqual(g[0].fcr, 100); assert.strictEqual(g[0].registros, 1);
  assert.strictEqual((await s.entradas({ data: '2026-12-02' })).length, 0, 'dia sem lançamento só fica guardado (nada é criado)');
  assert.strictEqual((await s.userById(ana.id)).nomeIxc, 'ANA MARIA SOUZA', 'guarda o vínculo');
  assert.ok((await s.importarIxc('x', {})).erro, 'entrada inválida');
  await s.importarIxc(r.linhas, { 'ANA MARIA SOUZA': ana.id });   // repetir não duplica
  assert.strictEqual((await s.listarIxc({ userId: ana.id })).length, 2);
  await s.excluirAtendente(ana.id);
  assert.strictEqual((await s.listarIxc({ userId: ana.id })).length, 0, 'excluir a pessoa leva os dados importados');
  await s.close(); fs.rmSync(dir, { recursive: true });
  // mesmo contrato no driver MongoDB (falso, em memória)
  const MongoDriver = require('../server/drivers/mongo.js'), Fake = require('./fake-mongo.js');
  const m = await Store.comDriver(new MongoDriver('mongodb://falso', 'ixc_teste', Fake));
  const u = (await m.criarUsuario({ nome: 'Ana Souza', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  await m.importarIxc(r.linhas, { 'ANA MARIA SOUZA': u.id });
  assert.strictEqual((await m.listarIxc({ userId: u.id })).length, 2, 'mongo: grava');
  await m.importarIxc(r.linhas, { 'ANA MARIA SOUZA': u.id });
  assert.strictEqual((await m.listarIxc({ desde: '2026-12-02' })).length, 1, 'mongo: não duplica e filtra por data');
  await m.close();
  console.log('ixc: ok');
})().catch(e => { console.error(e); process.exit(1); });
