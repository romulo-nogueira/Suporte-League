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
