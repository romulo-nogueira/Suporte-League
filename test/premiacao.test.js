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

  // prêmios: sem nada salvo não há prêmios; até 10, um por colocação, cada um ativo ou desativado
  let p = await s.premiosDoMes(mes);
  assert.strictEqual(p.definido, false); assert.deepStrictEqual(p.itens, []);
  assert.ok((await s.salvarPremios('2026-13x', [])).erro, t('mês inválido'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 11, titulo: 'x' }])).erro, t('colocação acima do limite'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 0, titulo: 'x' }])).erro, t('colocação zero'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 1, titulo: 'x'.repeat(41) }])).erro, t('título longo'));
  assert.ok((await s.salvarPremios(mes, [{ pos: 1, titulo: 'a' }, { pos: 1, titulo: 'b' }])).erro, t('colocação repetida'));
  assert.ok((await s.salvarPremios(mes, Array.from({ length: 11 }, (_, k) => ({ pos: k + 1, titulo: 'p' })))).erro, t('mais de 10 prêmios'));
  assert.ok((await s.salvarPremios(mes, Array.from({ length: 10 }, (_, k) => ({ pos: k + 1, titulo: 'p' })))).ok, t('10 prêmios cabem'));
  // neste mês só o 1º e o 4º ganham; o 2º fica cadastrado, porém desativado
  assert.ok((await s.salvarPremios(mes, [{ pos: 4, icone: '🎧', titulo: 'Fone' }, { pos: 1, icone: '💰', titulo: 'Vale R$ 100', descricao: 'No cartão' }, { pos: 2, icone: 'inventado', titulo: 'Almoço', ativo: false }])).ok);
  p = await s.premiosDoMes(mes);
  assert.deepStrictEqual(p.itens.map(i => [i.pos, i.ativo]), [[1, true], [2, false], [4, true]], t('guarda em ordem de colocação, com a chave de ativação'));
  assert.strictEqual(p.itens[1].icone, '🎁', t('ícone fora da lista vira padrão'));
  assert.strictEqual((await s.premiosDoMes(`${y + 1}-01`)).itens.length, 3, t('mês seguinte herda os prêmios'));

  // ranking público: só os ativos, com quem leva cada um; pódio, contagem regressiva e hall da fama
  const r = await painelRanking(s, mes);
  assert.deepStrictEqual(r.top.slice(0, 3).map(x => x.nome), ['Ap-ana', 'Ap-bia', 'Ap-caio'], t('pódio'));
  assert.deepStrictEqual(r.premiacao.itens.map(i => i.pos), [1, 4], t('desativado não aparece para o time'));
  assert.strictEqual(r.premiacao.itens[0].quem[0].nome, 'Ap-ana'); assert.strictEqual(r.premiacao.itens[1].quem[0].nome, 'Ap-dani', t('prêmio além do 3º lugar'));
  assert.strictEqual(r.premiacao.encerrada, false); assert.ok(r.premiacao.diasRestantes >= 0 && r.premiacao.pctMes > 0);
  assert.strictEqual(r.premiacao.hall.length, 1, t('hall da fama só traz meses com resultado')); assert.strictEqual(r.premiacao.hall[0].mes, ant); assert.strictEqual(r.premiacao.hall[0].vencedores[0].nome, 'Ap-bia');
  assert.ok(!JSON.stringify(r.premiacao).includes('Ana A'), t('premiação pública não traz nome real'));
  assert.ok((await painelRanking(s, ant)).premiacao.encerrada, t('mês passado: encerrada'));

  // painel do atendente: o que levaria e quanto falta
  const pb = (await painelAtendente(s, b.id, mes)).premiacao.voce;   // 2º lugar: o prêmio dele está desativado
  assert.strictEqual(pb.premiado, false); assert.strictEqual(pb.alvoPos, 1); assert.ok(pb.faltamAlvo >= 0 && pb.proximoPos === 1, t('2º sem prêmio: mira o 1º'));
  const pd = (await painelAtendente(s, d.id, mes)).premiacao.voce;   // 4º lugar tem prêmio ativo
  assert.strictEqual(pd.premiado, true); assert.strictEqual(pd.premio.titulo, 'Fone', t('4º lugar leva prêmio'));
  const pa = (await painelAtendente(s, a.id, mes)).premiacao.voce;
  assert.strictEqual(pa.premiado, true); assert.strictEqual(pa.proximoPos, null, t('líder não tem lugar acima'));
  assert.ok(!JSON.stringify((await painelAtendente(s, a.id, mes)).premiacao.itens).includes('"quem"'), t('área do atendente não lista quem está em cada posição'));
  await s.salvarPremios(mes, [{ pos: 1, titulo: 'Só o primeiro', ativo: true }, { pos: 2, titulo: 'x', ativo: false }, { pos: 3, titulo: 'y', ativo: false }]);
  assert.deepStrictEqual((await painelRanking(s, mes)).premiacao.itens.map(i => i.pos), [1], t('só o 1º ativo'));
  await s.salvarPremios(mes, [{ pos: 1, titulo: 'z', ativo: false }]);
  const nenhum = (await painelRanking(s, mes)).premiacao; assert.ok(nenhum.definido && nenhum.itens.length === 0, t('tudo desativado'));
  await s.close();
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prem-'));
  await cenario('json', new JsonDriver(dir));
  await cenario('mongo', new MongoDriver('mongodb://falso', 'prem_teste', Fake));
  fs.rmSync(dir, { recursive: true });
  console.log('premiacao: ok');
})().catch(e => { console.error(e); process.exit(1); });
