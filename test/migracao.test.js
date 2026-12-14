'use strict';
/* Banco criado com o modelo antigo (Produtividade): ao abrir, ganha uma versão de metas com Qualidade de registro, sem mexer no histórico. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, hoje } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const Scoring = require('../public/js/scoring.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migr-'));
  const antigo = { indicadores: { csat: { nome: 'CSAT', unidade: 'nota', meta: 4.7, degrau: 0.1, pontos: 5, peso: 43, menorMelhor: false }, fcr: { nome: 'FCR', unidade: '%', meta: 85, degrau: 1, pontos: 2, peso: 35, menorMelhor: false },
    tma: { nome: 'TMA', unidade: 'seg', meta: 300, degrau: 60, pontos: 2, peso: 17, menorMelhor: true }, prod: { nome: 'Produtividade', unidade: 'atend.', meta: 50, degrau: 1, pontos: 1, peso: 5, menorMelhor: false } }, travaCsatMin: 4, teto: 120 };
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [], configs: [{ from: '2000-01-01', config: antigo }], entries: [], bonus: [] }));
  const s = await Store.comDriver(new JsonDriver(dir));
  const v = await s.listarConfigs();
  assert.strictEqual(v.length, 2, 'cria nova versão');
  assert.strictEqual(v[0].config.indicadores.prod.peso, 5, 'versão antiga intacta');
  const novo = v[1];
  assert.strictEqual(novo.from, hoje());
  assert.strictEqual(Scoring.validarConfig(novo.config), '', 'nova versão válida (pesos somam 100)');
  assert.strictEqual(novo.config.indicadores.csat.meta, 4.7, 'mantém metas de CSAT/FCR/TMA');
  assert.strictEqual(novo.config.indicadores.tma.meta, 300);
  assert.ok(novo.config.indicadores.qual && !novo.config.indicadores.prod);
  assert.strictEqual((await s.configNaData('2026-01-10')).indicadores.prod.peso, 5, 'dias antigos usam o modelo antigo');
  await s.close();
  const s2 = await Store.comDriver(new JsonDriver(dir));
  assert.strictEqual((await s2.listarConfigs()).length, 2, 'não duplica ao reabrir');
  fs.rmSync(dir, { recursive: true });
  console.log('migração: ok');
})().catch(e => { console.error(e); process.exit(1); });

/* Avatares de animais viram os do novo conjunto; os demais ficam como estão. */
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avat-'));
  const u = (id, emoji) => ({ id, nome: id, usuario: id, papel: 'atendente', ativo: true, avatar: { emoji, cor: '#2F6FDE' }, salt: 'a', hash: 'b' });
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [u('ana', '🦊'), u('bia', '🚀'), u('caio', '')], configs: [{ from: '2000-01-01', config: Scoring.CONFIG_PADRAO }], entries: [], bonus: [] }));
  const s = await Store.comDriver(new JsonDriver(dir));
  assert.strictEqual((await s.userById('ana')).avatar.emoji, '🦸', 'animal vira herói');
  assert.strictEqual((await s.userById('ana')).avatar.cor, '#2F6FDE', 'mantém a cor');
  assert.strictEqual((await s.userById('bia')).avatar.emoji, '🚀', 'não mexe em quem não usa animal');
  assert.strictEqual((await s.userById('caio')).avatar.emoji, '', 'nem em quem usa iniciais');
  fs.rmSync(dir, { recursive: true });
  console.log('avatares: ok');
})().catch(e => { console.error(e); process.exit(1); });

/* Limpeza total: some tudo dos atendentes (reais, de teste e demonstração); ficam admin, metas e missões. */
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'limp-'));
  const s = await Store.comDriver(new JsonDriver(dir));
  const adm = (await s.criarUsuario({ nome: 'Chefe', usuario: 'chefe', senha: 'segredo1234' }, 'admin')).user;
  const ana = (await s.criarUsuario({ nome: 'Ana', apelido: 'Aninha', usuario: 'ana', senha: 'abc12345' })).user;
  await s.lancar('2026-12-10', ana.id, { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53 });
  await s.concederBonus({ userId: ana.id, data: '2026-12-10', pontos: 5, tipo: 'outro', motivo: 'teste' });
  await s.criarComentario(ana, 'recado da ana'); await s.criarComentario(adm, 'recado do admin');
  await require('../server/demo.js').carregarDemo(s).catch(() => null);   // demonstração junto
  const nConfigs = (await s.listarConfigs()).length;
  const r = await s.limparAtendentes();
  assert.ok(r.ok && r.atendentes >= 1 && r.lancamentos >= 1 && r.bonus >= 1 && r.recados >= 1, 'limpeza apaga atendentes, lançamentos, bônus e recados');
  assert.strictEqual((await s.listarAtendentes()).length, 0, 'nenhum atendente restou');
  assert.ok(await s.existeAdmin(), 'admin mantido');
  assert.strictEqual((await s.entradas({})).length + (await s.listarBonus({})).length, 0, 'sem lançamentos nem bônus');
  assert.strictEqual((await s.d.listComentarios()).length, 1, 'só o recado do admin ficou');
  assert.strictEqual((await s.listarConfigs()).length, nConfigs, 'metas mantidas');
  assert.strictEqual((await s.limparAtendentes()).atendentes, 0, 'limpar de novo não quebra');
  fs.rmSync(dir, { recursive: true });
  console.log('limpeza: ok');
})().catch(e => { console.error(e); process.exit(1); });
