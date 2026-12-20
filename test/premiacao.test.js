'use strict';
/* Premiação do mês: prêmios por colocação, contagem regressiva, hall da fama e posição de cada atendente. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, hoje } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js'), Fake = require('./fake-mongo.js');
const { painelRanking, painelAtendente } = require('../server/ranking.js');

async function cenario(nome, driver) {
  const s = await Store.comDriver(driver);
  const t = m => `[${nome}] ${m}`;
  const mk = async (n, u) => (await s.criarUsuario({ nome: n, apelido: 'Ap-' + u, usuario: u, senha: 'abc12345' })).user;
  const [a, b, c, d] = [await mk('Ana A', 'ana'), await mk('Bia B', 'bia'), await mk('Caio C', 'caio'), await mk('Dani D', 'dani')];
  const mes = hoje().slice(0, 7);
  const [y, m] = mes.split('-').map(Number), ant = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const bom = { tmaSeg: 300, notas: { 5: 9, 4: 1 }, fcr: 90, atend: 50, registros: 50 }, ruim = { tmaSeg: 500, notas: { 3: 5, 4: 5 }, fcr: 70, atend: 50, registros: 40 };
  await s.lancar(`${mes}-02`, a.id, bom); await s.lancar(`${mes}-02`, b.id, { ...bom, fcr: 85 }); await s.lancar(`${mes}-02`, c.id, { ...bom, fcr: 80 }); await s.lancar(`${mes}-02`, d.id, ruim);
  await s.lancar(`${ant}-10`, b.id, bom); await s.lancar(`${ant}-10`, a.id, ruim);   // mês anterior: Bia vence

  // prêmios: sem configurar vem o esqueleto; salvar e herdar nos meses seguintes
  let p = await s.premiosDoMes(mes);
  assert.strictEqual(p.definido, false); assert.strictEqual(p.itens.length, 3); assert.strictEqual(p.itens[0].icone, '🥇');
  assert.ok((await s.salvarPremios('2026-13x', [])).erro, t('mês inválido'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 4, titulo: 'x' }])).erro, t('colocação inválida'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 1, titulo: 'x'.repeat(41) }])).erro, t('título longo'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 1, titulo: 'a' }, { pos: 1, titulo: 'b' }])).erro, t('colocação repetida'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 1, icone: '💰', titulo: 'Vale R$ 100', descricao: 'No cartão' }, { pos: 2, icone: 'inventado', titulo: 'Almoço' }])).ok);
  p = await s.premiosDoMes(mes);
  assert.strictEqual(p.itens[0].titulo, 'Vale R$ 100'); assert.strictEqual(p.itens[1].icone, '🎁', t('ícone fora da lista vira padrão')); assert.strictEqual(p.itens[2].titulo, '');
  assert.strictEqual((await s.premiosDoMes(`${y + 1}-01`)).itens[0].titulo, 'Vale R$ 100', t('mês seguinte herda os prêmios'));

  // ranking público: pódio, contagem regressiva e hall da fama
  const r = await painelRanking(s, mes);
  assert.deepStrictEqual(r.top.slice(0, 3).map(x => x.nome), ['Ap-ana', 'Ap-bia', 'Ap-caio'], t('pódio'));
  assert.strictEqual(r.premiacao.itens[0].titulo, 'Vale R$ 100'); assert.strictEqual(r.premiacao.encerrada, false);
  assert.ok(r.premiacao.diasRestantes >= 0 && r.premiacao.pctMes > 0);
  assert.strictEqual(r.premiacao.hall.length, 1, t('hall da fama só traz meses com resultado')); assert.strictEqual(r.premiacao.hall[0].mes, ant); assert.strictEqual(r.premiacao.hall[0].vencedores[0].nome, 'Ap-bia');
  assert.ok(!JSON.stringify(r.premiacao).includes('Ana A'), t('premiação pública não traz nome real'));
  assert.ok((await painelRanking(s, ant)).premiacao.encerrada, t('mês passado: encerrada'));

  // painel do atendente: onde está e quanto falta
  const pd = await painelAtendente(s, d.id, mes);
  assert.strictEqual(pd.premiacao.voce.noPodio, false); assert.ok(pd.premiacao.voce.faltamPodio > 0 && pd.premiacao.voce.proximoPos === 3, t('quarto lugar: falta para o pódio'));
  const pa = await painelAtendente(s, a.id, mes);
  assert.strictEqual(pa.premiacao.voce.noPodio, true); assert.strictEqual(pa.premiacao.voce.faltamPodio, 0); assert.strictEqual(pa.premiacao.voce.proximoPos, null, t('líder não tem lugar acima'));
  await s.close();
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prem-'));
  await cenario('json', new JsonDriver(dir));
  await cenario('mongo', new MongoDriver('mongodb://falso', 'prem_teste', Fake));
  fs.rmSync(dir, { recursive: true });
  console.log('premiacao: ok');
})().catch(e => { console.error(e); process.exit(1); });
