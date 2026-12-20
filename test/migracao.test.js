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
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [u('ana', '🦊'), u('bia', '🚀'), u('caio', ''), u('dani', '🍕')], configs: [{ from: '2000-01-01', config: Scoring.CONFIG_PADRAO }], entries: [], bonus: [] }));
  const s = await Store.comDriver(new JsonDriver(dir));
  assert.strictEqual((await s.userById('ana')).avatar.boneco, 'heroi', 'animal vira boneco');
  assert.ok(!('emoji' in (await s.userById('ana')).avatar), 'o emoji sai do cadastro');
  assert.strictEqual((await s.userById('ana')).avatar.cor, '#2F6FDE', 'mantém a cor');
  assert.strictEqual((await s.userById('bia')).avatar.boneco, 'astronauta', 'emoji da lista anterior também vira boneco');
  assert.ok(require('../public/js/bonecos.js').ehBoneco((await s.userById('dani')).avatar.boneco), 'emoji desconhecido recebe um boneco válido');
  assert.ok(!(await s.userById('caio')).avatar.boneco, 'quem usa iniciais continua com iniciais');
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

/* Cadastro em lote, apelido com aprovação do admin e histórico de senhas. */
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-'));
  const s = await Store.comDriver(new JsonDriver(dir));
  assert.ok((await s.criarEmLote('Ana Souza', 'curta')).erro, 'senha padrão curta é recusada');
  const r = await s.criarEmLote('Ana Souza\nJoão Pedro Lopes; jpedro\nAna Souza\n\nZé', 'Padrao#2026');
  assert.deepStrictEqual(r.criados.map(c => c.usuario), ['ana.souza', 'jpedro', 'ana.souza2', 'zex'], 'logins gerados do nome, sem repetir');
  assert.strictEqual(r.erros.length, 0);
  const ana = await s.userByLogin('ana.souza');
  assert.ok(ana.trocarSenha && ana.semApelido && !ana.apelido, 'entra com troca obrigatória e sem apelido');
  assert.ok(await require('../server/store.js').confereSenhaAsync('Padrao#2026', ana), 'todos entram com a senha padrão');
  assert.strictEqual(s.exibicao(ana), 'Novo jogador');

  // a pessoa escolhe o apelido; só vale depois da aprovação
  assert.ok((await s.atualizarPerfil(ana.id, { apelido: 'A' })).erro, 'apelido curto');
  assert.strictEqual((await s.atualizarPerfil(ana.id, { apelido: 'Aninha' })).user.apelidoPedido, 'Aninha');
  assert.strictEqual(s.exibicao(await s.userById(ana.id)), 'Novo jogador', 'pedido ainda não aparece no painel');
  const jp = await s.userByLogin('jpedro');
  assert.ok((await s.atualizarPerfil(jp.id, { apelido: 'aninha' })).erro, 'apelido pedido por outra pessoa não pode repetir');
  assert.ok((await s.moderarApelido(ana.id, 'aprovar')).user.exibicao === 'Aninha', 'aprovado: passa a aparecer');
  // admin: define o próprio apelido na hora (sem aprovação) e ele assina os comentários
  const adm0 = (await s.criarUsuario({ nome: 'Chefe Real', usuario: 'chefe0', senha: 'segredo1234' }, 'admin')).user;
  assert.strictEqual(s.exibicao(adm0), 'Chefe Real');
  assert.ok((await s.atualizarPerfil(adm0.id, { apelido: 'aninha' })).erro, 'admin não pode repetir apelido de outra pessoa');
  assert.strictEqual((await s.atualizarPerfil(adm0.id, { apelido: 'Coach' })).user.exibicao, 'Coach', 'vale na hora');
  assert.strictEqual((await s.atualizarPerfil(adm0.id, { apelido: 'Coach 2' })).user.exibicao, 'Coach 2', 'admin troca quando quiser (sem trava)');
  assert.strictEqual((await s.criarComentario(await s.userById(adm0.id), 'oi time')).comentario.texto, 'oi time');
  assert.strictEqual((await s.listarComentarios()).find(c => c.texto === 'oi time').autor.nome, 'Coach 2');
  assert.strictEqual(s.exibicao((await s.atualizarPerfil(adm0.id, { apelido: '' })).user), 'Chefe Real', 'em branco volta ao nome');
  // trava: apelido aprovado só muda depois do fim do mês
  const trav = await s.atualizarPerfil(ana.id, { apelido: 'Aninha Pro' });
  assert.ok(trav.erro && /a partir de/.test(trav.erro), 'trocar no mesmo mês é bloqueado');
  assert.ok((await s.userById(ana.id)).apelidoMes, 'guarda o mês em que o apelido passou a valer');
  assert.ok(s.publico(await s.userById(ana.id)).apelidoLiberaEm, 'informa quando libera');
  await s._gravarUser({ ...(await s.userById(ana.id)), apelidoMes: '2000-01' });   // como se tivesse sido definido há muito tempo
  assert.ok(!s.publico(await s.userById(ana.id)).apelidoLiberaEm, 'mês passado: liberado');
  await s.atualizarPerfil(ana.id, { apelido: 'Aninha Pro' });
  assert.strictEqual((await s.moderarApelido(ana.id, 'recusar')).user.exibicao, 'Aninha', 'recusado: continua o apelido anterior');
  assert.ok((await s.moderarApelido(ana.id, 'aprovar')).erro, 'sem pedido não há o que aprovar');

  // senhas: não pode repetir a atual, a padrão nem as anteriores (nem depois de um reset)
  let u = await s.userById(ana.id);
  assert.ok((await s.atualizarPerfil(ana.id, { senhaAtual: 'Padrao#2026', novaSenha: 'Padrao#2026' })).erro, 'não repete a senha padrão');
  assert.ok((await s.atualizarPerfil(ana.id, { senhaAtual: 'Padrao#2026', novaSenha: 'MinhaSenha#1' })).user, 'troca a senha');
  const reset = await s.redefinirSenha(ana.id);
  const r2 = await s.atualizarPerfil(ana.id, { senhaAtual: reset.senhaTemporaria, novaSenha: 'MinhaSenha#1' });
  assert.ok(r2.erro && /anteriores|já usou/.test(r2.erro), 'depois do reset, não pode voltar à senha de antes');
  assert.ok((await s.atualizarPerfil(ana.id, { senhaAtual: reset.senhaTemporaria, novaSenha: 'Padrao#2026' })).erro, 'nem à senha padrão antiga');
  assert.ok((await s.atualizarPerfil(ana.id, { senhaAtual: reset.senhaTemporaria, novaSenha: 'OutraSenha#2' })).user, 'senha realmente nova passa');
  const volta = await s.redefinirSenha(ana.id, 'Padrao#2026');
  assert.strictEqual(volta.senhaTemporaria, 'Padrao#2026', 'reset pode voltar à senha padrão');
  assert.ok((await s.userById(ana.id)).trocarSenha, 'e a pessoa é obrigada a trocar de novo');
  assert.ok((await s.redefinirSenha(ana.id, 'curta')).erro, 'senha padrão do reset também tem tamanho mínimo');
  fs.rmSync(dir, { recursive: true });
  console.log('lote/apelido/senhas: ok');
})().catch(e => { console.error(e); process.exit(1); });
