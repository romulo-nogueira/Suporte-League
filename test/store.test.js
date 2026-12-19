'use strict';
/* Teste de contrato: os mesmos cenários rodam em cada driver de armazenamento.
 *   npm test                       → JSON (pasta temporária) + MongoDB falso em memória
 *   MONGODB_URI_TESTE=... MONGODB_DB_TESTE=ranking_teste npm test   → também contra um MongoDB real
 *     (o nome do banco precisa terminar em "_teste": o teste APAGA tudo nele) */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../server/store.js');
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js');
const Fake = require('./fake-mongo.js');
const Scoring = require('../public/js/scoring.js');

async function cenarios(nome, driver) {
  await driver.init();
  await driver.dropAll();
  const s = await Store.comDriver(driver);
  const t = (m) => `[${nome}] ${m}`;

  // metas padrão criadas na primeira abertura
  assert.strictEqual((await s.listarConfigs()).length, 1, t('config padrão'));

  // usuários
  assert.ok(!(await s.existeAdmin()), t('sem admin no início'));
  const adm = await s.criarUsuario({ nome: 'Chefe', usuario: 'Chefe', senha: 'segredo1234' }, 'admin');
  assert.ok(adm.user && await s.existeAdmin(), t('cria admin'));
  assert.ok(await s.definirNomeAdmin('Romulo Nogueira') && !(await s.definirNomeAdmin('Romulo Nogueira')), t('nome do admin muda só quando difere'));
  assert.strictEqual((await s.userById(adm.user.id)).nome, 'Romulo Nogueira', t('nome do admin gravado'));
  const ana = (await s.criarUsuario({ apelido: 'Ap-ana', nome: 'Ana Souza', usuario: 'ana', senha: 'abc12345', avatar: { boneco: 'ninja', cor: '#1FA463' } })).user;
  assert.ok(ana && ana.id, t('cria atendente'));
  assert.ok((await s.criarUsuario({ apelido: 'Ap-ana', nome: 'Outra Ana', usuario: 'ANA', senha: 'abc12345' })).erro, t('usuário duplicado (sem diferenciar maiúsculas)'));
  assert.ok((await s.criarUsuario({ apelido: 'Ap-x1', nome: 'X', usuario: 'x1', senha: '123' })).erro, t('senha curta'));
  const bia = (await s.criarUsuario({ apelido: 'Ap-bia', nome: 'Bia Lima', usuario: 'bia', senha: 'abc12345' })).user;
  assert.strictEqual((await s.userByLogin(' Ana ')).id, ana.id, t('busca por login'));
  const { confereSenha } = require('../server/store.js');
  assert.ok(confereSenha('abc12345', await s.userByLogin('ana')) && !confereSenha('errada', await s.userByLogin('ana')), t('senha com hash'));
  assert.strictEqual((await s.listarAtendentes()).length, 2, t('lista só atendentes'));
  assert.ok((await s.atualizarAtendente(bia.id, { nome: 'Bia', usuario: 'ana' })).erro, t('editar para usuário já usado'));
  const ed = await s.atualizarAtendente(bia.id, { nome: 'Bia L.', usuario: 'bia', ativo: false, senha: 'nova12345' });
  assert.ok(ed.user && ed.user.ativo === false && ed.user.nome === 'Bia L.', t('editar/desativar'));
  assert.ok(confereSenha('nova12345', await s.userByLogin('bia')), t('troca de senha'));
  assert.ok(!('hash' in ed.user) && !('salt' in ed.user), t('não expõe hash'));

  // apelido: é o que aparece no painel; o nome completo fica com a supervisão
  const sem = (await s.criarUsuario({ nome: 'Sem Apelido', usuario: 'semap', senha: 'abc12345' })).user;
  assert.ok(sem && sem.apelido === '' && sem.semApelido && sem.exibicao === 'Novo jogador', t('sem apelido: o painel mostra "Novo jogador", nunca o nome real'));
  await s.excluirAtendente(sem.id);
  assert.ok((await s.criarUsuario({ nome: 'Outro', apelido: 'ap-ana', usuario: 'outro1' })).erro, t('apelido repetido (sem diferenciar maiúsculas) é recusado'));
  assert.ok((await s.criarUsuario({ nome: 'Outro', apelido: 'A', usuario: 'outro2' })).erro, t('apelido curto demais'));
  assert.strictEqual(ana.exibicao, 'Ap-ana', t('exibição = apelido'));
  assert.strictEqual(ana.nome, 'Ana Souza', t('nome completo continua guardado'));
  const velho = (await s.criarUsuario({ nome: 'Cadastro Antigo', apelido: 'Temp', usuario: 'velho' })).user;
  const ed2 = await s.atualizarAtendente(velho.id, { nome: 'Cadastro Antigo', apelido: '', usuario: 'velho' });
  assert.strictEqual(ed2.user.exibicao, 'Novo jogador', t('admin tirou o apelido (moderação): não volta o nome real'));
  await s.excluirAtendente(velho.id);

  // lançamentos
  const dado = { tmaSeg: 380, notas: { 5: 12, 4: 8 }, fcr: 83, atend: 55, registros: 53 };
  const l = await s.lancar('2026-12-08', ana.id, dado);
  assert.ok(l.entrada && l.entrada.total > 0 && l.entrada.csatMedia === 4.6, t('lança e calcula'));
  const sc = await s.lancar('2026-12-09', ana.id, { ...dado, notas: {} });   // sem nenhuma avaliação de CSAT: pontua só os demais indicadores
  assert.ok(sc.entrada && sc.entrada.semCsat && sc.entrada.csatMedia === null && sc.entrada.total > 0 && !sc.entrada.trava, t('dia sem avaliações é aceito'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).find(e => e.data === '2026-12-09').pontos.csat, null, t('grava sem pontos de CSAT'));
  await s.excluirLancamento('2026-12-09', ana.id);
  assert.ok((await s.lancar('2026-12-08', 'inexistente', dado)).erro, t('atendente inexistente'));
  assert.ok((await s.lancar('2026-12-08', ana.id, { ...dado, registros: undefined })).erro, t('exige registros do IXC'));
  assert.ok((await s.lancar('2026-12-08', ana.id, { ...dado, atend: 0 })).erro, t('exige volume do OPA'));
  assert.strictEqual(l.entrada.registros, 53, t('grava os registros'));
  await s.lancar('2026-12-08', ana.id, { ...dado, atend: 60 });
  assert.strictEqual((await s.entradas({ data: '2026-12-08' })).length, 1, t('mesmo dia substitui'));
  await s.lancar('2026-12-09', ana.id, dado);
  await s.lancar('2027-01-02', ana.id, dado);
  assert.strictEqual((await s.entradas({ desde: '2026-12-01', ate: '2026-12-31' })).length, 2, t('filtro por período'));
  assert.strictEqual((await s.entradas({ userId: ana.id })).length, 3, t('filtro por atendente'));
  assert.ok(!('_id' in (await s.entradas({ data: '2026-12-09' }))[0]), t('sem _id nas respostas'));
  await s.excluirLancamento('2026-12-09', ana.id);
  assert.strictEqual((await s.entradas({})).length, 2, t('exclui'));

  // metas com vigência: o passado mantém os pontos gravados
  const antes = (await s.entradas({ data: '2026-12-08' }))[0].total;
  const nova = JSON.parse(JSON.stringify(await s.configNaData('2026-12-08')));
  nova.indicadores.csat.meta = 4.0;
  assert.strictEqual(await s.salvarConfig('2027-01-01', nova), '', t('salva meta nova'));
  assert.strictEqual((await s.entradas({ data: '2026-12-08' }))[0].total, antes, t('passado intacto'));
  assert.strictEqual((await s.configNaData('2026-12-31')).indicadores.csat.meta, 4.5, t('meta antiga antes da vigência'));
  assert.strictEqual((await s.configNaData('2027-01-01')).indicadores.csat.meta, 4.0, t('meta nova na vigência'));
  // CSAT 4,6: contra meta 4,5 vale 105 pontos; contra meta 4,0 (nova vigência) bate o teto de 120
  assert.strictEqual((await s.entradas({ data: '2026-12-08' }))[0].pontos.csat, 105, t('pontos antigos com meta 4,5'));
  assert.strictEqual((await s.lancar('2027-01-03', ana.id, dado)).entrada.pontos.csat, 120, t('usa a meta vigente no lançamento novo'));
  const ruim = JSON.parse(JSON.stringify(nova)); ruim.indicadores.csat.peso = 50;
  assert.ok((await s.salvarConfig('2027-02-01', ruim)).includes('100'), t('rejeita pesos != 100'));
  assert.ok(await s.salvarConfig('01/02/2027', nova), t('rejeita data inválida'));
  assert.strictEqual((await s.listarConfigs()).length, 2, t('versões de metas'));
assert.ok((await s.excluirConfig('1999-01-01')).includes('não encontrada'), t('excluir versão inexistente'));  assert.strictEqual(await s.excluirConfig('2027-01-01'), '', t('exclui uma versão de metas'));  assert.strictEqual((await s.listarConfigs()).length, 1, t('sobrou a versão padrão'));  assert.ok((await s.excluirConfig('2000-01-01')).includes('pelo menos uma'), t('nunca exclui a última versão'));  assert.strictEqual(await s.salvarConfig('2027-01-01', nova), '', t('recria a versão para os testes seguintes'));

  // bônus manuais
  const b1 = await s.concederBonus({ userId: ana.id, data: '2026-12-08', pontos: 10, tipo: 'elogio', motivo: 'Elogio do cliente' });
  assert.ok(b1.bonus && b1.bonus.pontos === 10 && b1.bonus.tipo === 'elogio', t('concede bônus'));
  assert.ok((await s.concederBonus({ userId: ana.id, data: '2026-12-08', pontos: -5 })).erro, t('bônus negativo recusado'));
  assert.ok((await s.concederBonus({ userId: ana.id, data: '2026-12-08', pontos: 500 })).erro, t('bônus grande demais'));
  assert.ok((await s.concederBonus({ userId: 'nao-existe', data: '2026-12-08', pontos: 5 })).erro, t('bônus p/ atendente inexistente'));
  assert.ok((await s.concederBonus({ userId: ana.id, data: 'ontem', pontos: 5 })).erro, t('bônus com data inválida'));
  const b2 = await s.concederBonus({ userId: ana.id, data: '2026-12-09', pontos: 5 });
  assert.strictEqual(b2.bonus.motivo, 'Bônus', t('motivo padrão'));
  assert.strictEqual((await s.listarBonus({ desde: '2026-12-01', ate: '2026-12-31' })).length, 2, t('lista bônus do mês'));
  assert.strictEqual((await s.listarBonus({ userId: 'outro' })).length, 0, t('filtra bônus por atendente'));
  assert.ok(!('_id' in (await s.listarBonus({}))[0]), t('bônus sem _id'));
  await s.excluirBonus(b2.bonus.id);
  assert.strictEqual((await s.listarBonus({})).length, 1, t('exclui bônus'));

  // exclusão definitiva de atendente: some junto com lançamentos e bônus; admin nunca
  const zeca = (await s.criarUsuario({ apelido: 'Ap-zeca', nome: 'Zeca Teste', usuario: 'zeca', senha: 'abc12345' })).user;
  await s.lancar('2026-12-10', zeca.id, dado); await s.concederBonus({ userId: zeca.id, data: '2026-12-10', pontos: 3 });
  const antesDoZeca = [(await s.entradas({})).length, (await s.listarBonus({})).length];
  assert.ok((await s.excluirAtendente(adm.user.id)).erro, t('não exclui administrador'));
  assert.ok((await s.excluirAtendente('inexistente')).erro, t('exclusão de id inexistente'));
  assert.ok((await s.excluirAtendente(zeca.id)).ok, t('exclui atendente'));
  assert.ok(!(await s.userByLogin('zeca')) && !(await s.userById(zeca.id)), t('cadastro removido'));
  assert.deepStrictEqual([(await s.entradas({})).length, (await s.listarBonus({})).length], [antesDoZeca[0] - 1, antesDoZeca[1] - 1], t('lançamentos e bônus dele removidos, os dos outros ficam'));
  assert.ok((await s.criarUsuario({ apelido: 'Ap-zeca', nome: 'Zeca 2', usuario: 'zeca', senha: 'abc12345' })).user, t('login liberado para novo cadastro'));
  await s.excluirAtendente((await s.userByLogin('zeca')).id);

  // perfil próprio: avatar e senha
  const pf = (await s.criarUsuario({ apelido: 'Ap-perfil', nome: 'Perfil Teste', usuario: 'perfil', senha: 'abc12345' })).user;
  const pf1 = await s.atualizarPerfil(pf.id, { avatar: { boneco: 'robo', cor: '#1FA463' } });
  assert.ok(pf1.user && pf1.user.avatar.boneco === 'robo' && pf1.user.avatar.cor === '#1FA463' && pf1.user.nome === 'Perfil Teste', t('troca o avatar sem mexer no nome'));
  assert.strictEqual((await s.atualizarPerfil(pf.id, { avatar: { boneco: 'inexistente', cor: '#1FA463' } })).user.avatar.boneco, '', t('boneco inválido é ignorado'));
  assert.ok(!('emoji' in pf1.user.avatar), t('avatar não guarda mais emoji'));
  assert.strictEqual(pf1.user.tema, '', t('sem escolha de tema, a conta não guarda tema'));
  assert.strictEqual((await s.atualizarPerfil(pf.id, { tema: 'dark' })).user.tema, 'dark', t('guarda o tema escuro na conta'));
  assert.strictEqual((await s.userById(pf.id)).tema, 'dark', t('o tema fica gravado'));
  assert.ok((await s.atualizarPerfil(pf.id, { tema: 'roxo' })).erro, t('tema inválido é recusado'));
  assert.strictEqual((await s.userById(pf.id)).tema, 'dark', t('tema inválido não muda o que estava gravado'));
  assert.strictEqual((await s.atualizarPerfil(pf.id, { tema: 'light' })).user.tema, 'light', t('volta para o claro na conta'));
  assert.ok(confereSenha('abc12345', await s.userByLogin('perfil')), t('avatar não muda a senha'));
  assert.ok((await s.atualizarPerfil(pf.id, { senhaAtual: 'errada', novaSenha: 'novaaa123' })).erro, t('senha atual errada é recusada'));
  assert.ok((await s.atualizarPerfil(pf.id, { senhaAtual: 'abc12345', novaSenha: '123' })).erro, t('nova senha curta é recusada'));
  assert.ok((await s.atualizarPerfil(pf.id, { senhaAtual: 'abc12345', novaSenha: 'novaaa123' })).user, t('troca a senha'));
  const upf = await s.userByLogin('perfil');
  assert.ok(confereSenha('novaaa123', upf) && !confereSenha('abc12345', upf), t('só a senha nova vale'));
  await s.excluirAtendente(pf.id);

  // missões extras do administrador
  const nAtivos = (await s.listarAtendentes()).filter(x => x.ativo).length, bonusAntes = (await s.listarBonus({})).length;
  assert.ok((await s.salvarMissao(null, { titulo: '', bonus: 10, inicio: '2026-12-01', fim: '2026-12-10' })).erro, t('missão sem título é recusada'));
  assert.ok((await s.salvarMissao(null, { titulo: 'X', bonus: 0, inicio: '2026-12-01', fim: '2026-12-10' })).erro, t('missão sem bônus é recusada'));
  assert.ok((await s.salvarMissao(null, { titulo: 'X', bonus: 5, inicio: '2026-12-10', fim: '2026-12-01' })).erro, t('fim antes do início é recusado'));
  const ms = (await s.salvarMissao(null, { titulo: 'Zerar a fila', descricao: 'Sem pendências até sexta', bonus: 12.34, inicio: '2026-12-01', fim: '2026-12-31' })).missao;
  assert.ok(ms.status === 'andamento' && ms.bonus === 12.3 && (await s.listarBonus({})).length === bonusAntes, t('missão criada em andamento, sem pagar nada'));
  assert.ok((await s.salvarMissao(ms.id, { titulo: 'Zerar a fila!', descricao: '', bonus: 15, inicio: '2026-12-01', fim: '2026-12-31' })).missao.titulo === 'Zerar a fila!', t('edita a missão'));
  assert.ok((await s.definirStatusMissao(ms.id, 'cumprida')).missao.bonusIds.length === nAtivos && (await s.listarBonus({})).length === bonusAntes + nAtivos, t('cumprida paga um bônus a cada atendente ativo'));
  assert.ok((await s.salvarMissao(ms.id, { titulo: 'Zerar a fila!', bonus: 20, inicio: '2026-12-01', fim: '2026-12-31' })).erro, t('não muda o valor depois de pago'));
  await s.definirStatusMissao(ms.id, 'andamento');
  assert.strictEqual((await s.listarBonus({})).length, bonusAntes, t('reabrir desfaz o bônus'));
  await s.definirStatusMissao(ms.id, 'cumprida');
  assert.ok((await s.excluirMissao(ms.id)).ok && (await s.listarBonus({})).length === bonusAntes && !(await s.listarMissoes()).length, t('excluir desfaz o bônus e remove a missão'));
  assert.ok((await s.definirStatusMissao('nao-existe', 'cumprida')).erro, t('missão inexistente'));

  // mural do time
  const anaM = await s.userByLogin('ana'), admM = { id: 'admM-x', papel: 'admin' };
  assert.ok((await s.criarComentario(anaM, '   ')).erro && (await s.criarComentario(anaM, 'x'.repeat(141))).erro, t('recado vazio ou longo é recusado'));
  const rc = (await s.criarComentario(anaM, '  Bora   time!\n  ')).comentario;
  assert.ok(rc.texto === 'Bora time!' && !rc.destaque, t('recado limpo e sem destaque'));
  for (let i = 0; i < 4; i++) await s.criarComentario(anaM, 'r' + i);
  assert.ok((await s.criarComentario(anaM, 'a mais')).erro, t('limite de 5 recados por dia'));
  const lm = await s.listarComentarios();
  assert.ok(lm.length === 5 && lm[0].autor.nome === (anaM.apelido || anaM.nome), t('lista com o autor (pelo apelido), mais recente primeiro'));
  assert.ok((await s.destacarComentario(rc.id, true)).comentario.destaque, t('destaca o recado'));
  const biaM = await s.userByLogin('bia');
  assert.ok((await s.excluirComentario(rc.id, biaM)).proibido, t('colega não apaga recado alheio'));
  assert.ok((await s.excluirComentario(rc.id, admM)).ok, t('administrador apaga qualquer recado'));
  assert.ok((await s.excluirComentario(lm.find(c => c.id !== rc.id).id, anaM)).ok, t('autor apaga o próprio recado'));
  const cx = (await s.criarUsuario({ apelido: 'Ap-caio', nome: 'Caio Mural', usuario: 'caio', senha: 'abc12345' })).user;
  await s.criarComentario(await s.userByLogin('caio'), 'oi');
  await s.excluirAtendente(cx.id);
  assert.ok(!(await s.listarComentarios()).some(c => c.autor.nome === 'Caio Mural') && (await s.d.listComentarios()).every(c => c.userId !== cx.id), t('excluir atendente apaga os recados dele'));
  for (const c of await s.d.listComentarios()) await s.d.deleteComentario(c.id);

  // demonstração: carrega 20 fictícios e remove só eles
  const Demo = require('../server/demo.js');
  assert.ok((await Demo.carregarDemo(s)).erro, t('demo recusa usuário que já existe (ana)'));
  const anaReal = await s.userByLogin('ana');
  await s.d.deleteUser(anaReal.id);
  const reais = (await s.listarAtendentes()).length;
  const cd = await Demo.carregarDemo(s);
  assert.ok(cd.ok && cd.criados === 20 && cd.senha, t('demo carrega 20 atendentes'));
  assert.strictEqual((await s.listarAtendentes()).length, reais + 20, t('demo soma 20 atendentes'));
  assert.ok((await Demo.carregarDemo(s)).erro, t('demo não carrega duas vezes'));
  assert.ok((await s.listarAtendentes()).filter(a => a.demo).length === 20 && (await s.d.listComentarios()).length === 5, t('demo marcada, com recados'));
  assert.ok((await Demo.removerDemo(s)).removidos === 20 && (await s.listarAtendentes()).length === reais && !(await s.d.listComentarios()).length, t('remover demo apaga só os fictícios e os recados'));
  await s.d.saveUser(anaReal);

  // reabrir (persistência)
  await driver.close();
  return s;
}

(async () => {
  // 1) JSON
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-'));
  await cenarios('json', new JsonDriver(dir));
  // persistência real do arquivo: reabre e confere
  const j2 = new JsonDriver(dir); await j2.init();
  assert.strictEqual((await j2.listUsers()).length, 3, '[json] persistiu usuários');
  assert.strictEqual((await j2.listEntries()).length, 3, '[json] persistiu lançamentos');
  assert.strictEqual((await j2.listBonus()).length, 1, '[json] persistiu bônus');
  fs.rmSync(dir, { recursive: true, force: true });

  // 2) MongoDB falso
  await cenarios('mongo-falso', new MongoDriver('mongodb://falso', 'ranking_teste', Fake));
  await Promise.resolve();

  // 3) MongoDB real (opcional)
  if (process.env.MONGODB_URI_TESTE) {
    const db = process.env.MONGODB_DB_TESTE || '';
    if (!/_teste$/.test(db)) throw new Error('Defina MONGODB_DB_TESTE com um nome terminando em "_teste" (o teste apaga o banco).');
    await cenarios('mongo-real', new MongoDriver(process.env.MONGODB_URI_TESTE, db));
    console.log('store: MongoDB real ok');
  }
  console.log('store: ok');
})().catch(e => { console.error(e); process.exit(1); });
