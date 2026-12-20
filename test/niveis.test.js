'use strict';
/* Níveis da temporada ajustados pelos dias efetivamente apurados no mês. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, hoje } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js'), Fake = require('./fake-mongo.js');
const { NIVEIS, niveisDoAjuste, nivelDe } = require('../server/gamificacao.js');
const { painelAtendente, painelRanking } = require('../server/ranking.js');
const { painelGerencial } = require('../server/gerencial.js');

const mins = a => a.map(n => n.min);
assert.deepStrictEqual(mins(niveisDoAjuste(null)), [0, 1500, 2000, 2400], 'sem ajuste: níveis padrão');
assert.deepStrictEqual(mins(niveisDoAjuste({ dias: 16, base: 22 })), [0, 1090, 1450, 1750], 'proporcional aos dias, de 10 em 10');
assert.deepStrictEqual(mins(niveisDoAjuste({ dias: 30, base: 22 })), [0, 1500, 2000, 2400], 'mais dias que a base não aumenta a exigência');
assert.strictEqual(niveisDoAjuste({ dias: 16, base: 22 })[3].minPadrao, 2400);
assert.strictEqual(nivelDe(1100, niveisDoAjuste({ dias: 16, base: 22 })).atual.id, 'prata'); assert.strictEqual(nivelDe(1100).atual.id, 'bronze');
assert.strictEqual(nivelDe(1760, niveisDoAjuste({ dias: 16, base: 22 })).atual.id, 'diamante', 'com o ajuste 1760 já é Diamante'); assert.strictEqual(nivelDe(1760).atual.id, 'prata');
assert.strictEqual(NIVEIS[3].min, 2400, 'a tabela padrão não é alterada');

async function cenario(nome, driver) {
  const s = await Store.comDriver(driver);
  const t = m => `[${nome}] ${m}`;
  const u = (await s.criarUsuario({ nome: 'Ana A', apelido: 'Ap-ana', usuario: 'ana', senha: 'abc12345' })).user;
  const mes = hoje().slice(0, 7);
  await s.lancar(`${mes}-02`, u.id, { tmaSeg: 300, notas: { 5: 9, 4: 1 }, fcr: 90, atend: 50, registros: 50 });
  const total = (await s.entradas({ userId: u.id }))[0].total;
  assert.ok(total >= 100 && total < 200);

  assert.deepStrictEqual(await s.ajusteNiveis(mes), { mes, dias: null, base: 22 }, t('sem ajuste por padrão'));
  let pa = await painelAtendente(s, u.id, mes);
  assert.strictEqual(pa.nivel.atual.id, 'bronze'); assert.strictEqual(pa.ajusteNiveis, null);
  assert.strictEqual(pa.conquistas.find(c => c.id === 'ouro').conquistada, false);

  assert.ok((await s.salvarAjusteNiveis('x', 3)).erro, t('mês inválido'));
  assert.ok((await s.salvarAjusteNiveis(mes, 0)).erro, t('0 dias')); assert.ok((await s.salvarAjusteNiveis(mes, 32)).erro, t('32 dias')); assert.ok((await s.salvarAjusteNiveis(mes, 2.5)).erro, t('dia fracionado'));
  assert.ok((await s.salvarAjusteNiveis(mes, 5, 2)).erro, t('base pequena'));
  // 1 dia apurado de 22: Prata 70, Ouro 90, Diamante 110
  assert.ok((await s.salvarAjusteNiveis(mes, 1, 22)).ok);
  pa = await painelAtendente(s, u.id, mes);
  assert.deepStrictEqual(mins(pa.niveis), [0, 70, 90, 110], t('níveis do mês ajustados'));
  assert.strictEqual(pa.nivel.atual.id, total >= 110 ? 'diamante' : 'ouro', t('nível usa o ajuste'));
  assert.deepStrictEqual(pa.ajusteNiveis, { dias: 1, base: 22 });
  assert.strictEqual(pa.conquistas.find(c => c.id === 'ouro').conquistada, true, t('conquista Ouro segue o ajuste do mês'));
  assert.strictEqual((await painelRanking(s, mes)).top[0].nivel.nome, pa.nivel.atual.nome, t('ranking público usa o ajuste'));
  assert.strictEqual((await painelGerencial(s, mes)).pessoas[0].nivel.nome, pa.nivel.atual.nome, t('gerencial usa o ajuste'));

  // outro mês não é afetado; remover o ajuste volta ao padrão
  const [y, m] = mes.split('-').map(Number), outro = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  assert.deepStrictEqual(mins(await s.niveisDoMes(outro)), [0, 1500, 2000, 2400], t('só vale no mês escolhido'));
  assert.ok((await s.salvarAjusteNiveis(mes, null)).ok);
  assert.deepStrictEqual(mins((await painelAtendente(s, u.id, mes)).niveis), [0, 1500, 2000, 2400], t('remover o ajuste volta ao padrão'));
  await s.close();
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'niv-'));
  await cenario('json', new JsonDriver(dir));
  await cenario('mongo', new MongoDriver('mongodb://falso', 'niv_teste', Fake));
  fs.rmSync(dir, { recursive: true });
  console.log('niveis: ok');
})().catch(e => { console.error(e); process.exit(1); });
