'use strict';
/* Evolução do time: mostra quem evoluiu (▲) e também quem regrediu (▼), do maior ganho à maior queda. */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const { painelRanking } = require('../server/ranking.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-'));
  const s = await Store.comDriver(new JsonDriver(dir)); await s.d.init();
  const mk = async (nome, usuario) => (await s.criarUsuario({ nome, apelido: nome, usuario, senha: 'abc12345' })).user;
  const ana = await mk('Ana', 'ana'), bia = await mk('Bia', 'bia'), caio = await mk('Caio', 'caio'), dani = await mk('Dani', 'dani');
  const dia = n => `2026-11-${String(n).padStart(2, '0')}`;
  const bom = { tmaSeg: 300, notas: { 5: 20 }, fcr: 95, atend: 50, registros: 50 };      // dia forte
  const ruim = { tmaSeg: 600, notas: { 3: 20 }, fcr: 60, atend: 50, registros: 40 };     // dia fraco
  for (let n = 1; n <= 14; n++) {
    const semana1 = n <= 7;
    await s.lancar(dia(n), ana.id, semana1 ? ruim : bom);       // melhorou
    await s.lancar(dia(n), bia.id, semana1 ? bom : ruim);       // piorou
    await s.lancar(dia(n), caio.id, bom);                       // igual
  }
  await s.lancar(dia(14), dani.id, bom);                         // só 1 dia: sem as duas semanas, não entra
  const r = await painelRanking(s, '2026-11', true);
  assert.deepStrictEqual(r.evolucao.map(x => x.nome), ['Ana', 'Caio', 'Bia'], 'do maior ganho à maior queda');
  assert.ok(r.evolucao[0].delta > 0 && r.evolucao[1].delta === 0 && r.evolucao[2].delta < 0, 'sinais: ▲ sobe, = igual, ▼ cai');
  assert.ok(!r.evolucao.some(x => x.nome === 'Dani'), 'quem não tem as duas semanas fica de fora');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('evolucao: ok');
})().catch(e => { console.error(e); process.exit(1); });
