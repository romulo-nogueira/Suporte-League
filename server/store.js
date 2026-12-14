'use strict';
/* Regras de negócio sobre o armazenamento. A persistência fica nos drivers (server/drivers):
 *   MONGODB_URI definida → MongoDB · caso contrário → arquivo JSON local (DATA_DIR/db.json). */
const crypto = require('crypto');
const Scoring = require('../public/js/scoring.js');

const AVATAR_ANIMAL = { '🦊': '🦸', '🐼': '🥷', '🦁': '👑', '🐙': '🤖', '🦄': '🤩', '🐬': '💎', '🐯': '⚔️', '🐻': '💪', '🦉': '🧙', '🐺': '🧛', '🦋': '☄️', '🐢': '🛡️', '🐳': '🏆', '🦅': '🚀', '🐰': '😎', '🦈': '🥊', '🐝': '⚡', '🦖': '👾', '🦜': '🎸', '🐧': '🎧', '🐸': '🎮' };
const APELIDO_MAX = 24;
const COMENTARIO_MAX = 140, COMENTARIO_POR_DIA = 5;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function hashSenha(senha, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(senha), salt, 64).toString('hex') };
}
function confereSenha(senha, u) {
  const h = crypto.scryptSync(String(senha), u.salt, 64);
  const ref = Buffer.from(u.hash, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}

/** Confere a senha sem bloquear o servidor (scrypt assíncrono). Sem usuário, compara com um hash falso: o tempo de resposta
 *  é o mesmo e não revela quais logins existem. */
const FALSO = { salt: crypto.randomBytes(16).toString('hex'), hash: crypto.randomBytes(64).toString('hex') };
function confereSenhaAsync(senha, u) {
  const alvo = u || FALSO;
  return new Promise(ok => crypto.scrypt(String(senha), alvo.salt, 64, (err, h) => {
    const ref = Buffer.from(alvo.hash, 'hex');
    ok(!err && !!u && h.length === ref.length && crypto.timingSafeEqual(h, ref));
  }));
}
/** Senha temporária: 10 caracteres aleatórios, sem os que se confundem (0/O, 1/l/I) para ficar fácil de ditar e digitar. */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const gerarSenhaTemp = () => Array.from({ length: 10 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
/** Tamanho mínimo da senha: o administrador tem acesso a tudo, então a exigência é maior. */
const SENHA_MIN = { admin: 10, atendente: 8 };
const msgSenha = papel => `A senha precisa ter pelo menos ${SENHA_MIN[papel] || 8} caracteres.`;

class Store {
  constructor(driver) { this.d = driver; }

  /** Escolhe o driver pelo ambiente e prepara o banco. */
  static async abrir(env = process.env) {
    const driver = env.MONGODB_URI
      ? new (require('./drivers/mongo.js'))(env.MONGODB_URI, env.MONGODB_DB || 'ranking')
      : new (require('./drivers/json.js'))();
    return Store.comDriver(driver);
  }
  static async comDriver(driver) {
    await driver.init();
    const s = new Store(driver);
    const versoes = await driver.listConfigs();
    if (!versoes.length) await driver.saveConfig({ from: '2000-01-01', config: Scoring.CONFIG_PADRAO });
    else await Store.migrarQualidade(driver, versoes);
    await Store.migrarAvatares(driver);
    return s;
  }
  /** Os avatares de animais saíram do seletor: quem ainda usa um ganha o avatar equivalente do novo conjunto (só emoji; a cor é mantida). */
  static async migrarAvatares(driver) {
    for (const u of await driver.listUsers()) {
      const novo = u.avatar && AVATAR_ANIMAL[u.avatar.emoji];
      if (novo) await driver.saveUser({ ...u, avatar: { ...u.avatar, emoji: novo } });
    }
  }
  /** Bancos criados com o modelo antigo (Produtividade): cria uma versão de metas a partir de hoje com a Qualidade de registro e os
   *  novos pesos, mantendo meta/degrau/pontos de CSAT, FCR e TMA. Dias anteriores continuam com as regras e os pontos que já tinham. */
  static async migrarQualidade(driver, versoes) {
    if (versoes.some(v => v.config.indicadores.qual)) return;
    const ult = versoes.reduce((a, b) => (a.from > b.from ? a : b)).config, P = Scoring.CONFIG_PADRAO;
    const ind = {};
    for (const k of Scoring.INDICADORES) ind[k] = { ...P.indicadores[k], ...(ult.indicadores[k] && k !== 'qual' ? { meta: ult.indicadores[k].meta, degrau: ult.indicadores[k].degrau, pontos: ult.indicadores[k].pontos } : {}), peso: P.indicadores[k].peso };
    await driver.saveConfig({ from: hoje(), config: { indicadores: ind, travaCsatMin: ult.travaCsatMin, teto: ult.teto } });
  }
  get tipo() { return this.d.tipo; }
  close() { return this.d.close(); }

  /* ----- usuários ----- */
  /** Nome exibido no painel, no ranking e no mural: o apelido (se houver) ou, para cadastros antigos, o nome. */
  exibicao(u) { return u.apelido || u.nome; }
  publico(u) { return { id: u.id, nome: u.nome, apelido: u.apelido || '', exibicao: this.exibicao(u), usuario: u.usuario, papel: u.papel, ativo: u.ativo, avatar: u.avatar, demo: !!u.demo, trocarSenha: !!u.trocarSenha }; }
  userByLogin(login) { return this.d.userByUsuario(String(login).trim().toLowerCase()); }
  userById(id) { return this.d.userById(String(id)); }
  async existeAdmin() { return (await this.d.listUsers()).some(u => u.papel === 'admin'); }
  /** Ajusta o nome exibido do administrador (vem de ADMIN_NOME); não mexe se já estiver igual. */
  async definirNomeAdmin(nome) {
    nome = String(nome || '').trim().slice(0, 60);
    const u = (await this.d.listUsers()).find(x => x.papel === 'admin');
    if (!nome || !u || u.nome === nome) return false;
    await this._gravarUser({ ...u, nome });
    return true;
  }
  async listarAtendentes() {
    return (await this.d.listUsers()).filter(u => u.papel === 'atendente').map(u => this.publico(u)).sort((a, b) => a.exibicao.localeCompare(b.exibicao, 'pt-BR'));
  }

  async _validarUser(d, atual, papel = 'atendente') {
    const nome = String(d.nome || '').trim().slice(0, 60);
    const usuario = String(d.usuario || '').trim().toLowerCase();
    const apelido = String(d.apelido || '').replace(/\s+/g, ' ').trim();
    if (!nome) return 'Informe o nome.';
    if (apelido && (Array.from(apelido).length < 2 || Array.from(apelido).length > APELIDO_MAX)) return `O apelido deve ter de 2 a ${APELIDO_MAX} caracteres.`;
    if (!apelido && papel === 'atendente' && !atual) return 'Informe o apelido (é ele que aparece no painel).';
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return 'Usuário: 3 a 30 caracteres (letras minúsculas, números, ponto, hífen ou _).';
    const outro = await this.d.userByUsuario(usuario);
    if (outro && (!atual || outro.id !== atual.id)) return 'Este usuário já existe.';
    const exibido = (apelido || nome).toLowerCase();
    if ((await this.d.listUsers()).some(x => (!atual || x.id !== atual.id) && this.exibicao(x).toLowerCase() === exibido)) return 'Já existe alguém com este apelido no time. Escolha outro.';
    if (!atual && String(d.senha || '').length < SENHA_MIN[papel]) return msgSenha(papel);
    if (atual && d.senha && String(d.senha).length < SENHA_MIN[papel]) return msgSenha(papel).replace('A senha', 'A nova senha');
    return { nome, apelido, usuario };
  }
  _avatar(a) {
    const cor = /^#[0-9a-fA-F]{6}$/.test(a && a.cor) ? a.cor : '#2F6FDE';
    const emoji = a && typeof a.emoji === 'string' ? Array.from(a.emoji).slice(0, 2).join('') : '';
    return { emoji, cor };
  }
  async _gravarUser(u) {
    try { await this.d.saveUser(u); return null; }
    catch (e) { if (e.duplicado) return 'Este usuário já existe.'; throw e; }   // corrida entre dois cadastros iguais
  }
  /** Atendente sem senha informada → o sistema gera uma temporária (devolvida uma única vez em `senhaTemporaria`)
   *  e a pessoa é obrigada a trocá-la no primeiro acesso. */
  async criarUsuario(d, papel = 'atendente') {
    const temp = !d.senha && papel === 'atendente' ? gerarSenhaTemp() : null;
    if (temp) d = { ...d, senha: temp };
    const v = await this._validarUser(d, null, papel);
    if (typeof v === 'string') return { erro: v };
    const u = { id: crypto.randomUUID(), ...v, papel, ativo: true, avatar: this._avatar(d.avatar), ...hashSenha(d.senha), ...(temp ? { trocarSenha: true } : {}), criadoEm: new Date().toISOString() };
    const e = await this._gravarUser(u);
    return e ? { erro: e } : { user: this.publico(u), ...(temp ? { senhaTemporaria: temp } : {}) };
  }
  /** O administrador gera outra senha temporária (esqueceu a senha, por exemplo); a pessoa troca no próximo acesso. */
  async redefinirSenha(id) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const temp = gerarSenhaTemp();
    await this._gravarUser({ ...u, ...hashSenha(temp), trocarSenha: true });
    return { senhaTemporaria: temp };
  }
  /** Exclusão definitiva de um atendente, com os lançamentos e bônus dele. Nunca apaga administrador. */
  async excluirAtendente(id) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    for (const e of await this.d.listEntries({ userId: u.id })) await this.d.deleteEntry(e.data, u.id);
    for (const b of await this.d.listBonus({ userId: u.id })) await this.d.deleteBonus(b.id);
    for (const c of await this.d.listComentarios()) if (c.userId === u.id) await this.d.deleteComentario(c.id);
    await this.d.deleteUser(u.id);
    return { ok: true };
  }
  /** Apaga TODOS os atendentes (reais, de teste e de demonstração) e tudo que é deles: lançamentos, bônus e recados.
   *  Mantém administrador, metas e missões extras. Devolve os ids apagados e as contagens. */
  async limparAtendentes() {
    const todos = await this.d.listUsers(), admins = new Set(todos.filter(u => u.papel === 'admin').map(u => u.id));
    const atendentes = todos.filter(u => u.papel === 'atendente');
    let lancamentos = 0, bonus = 0, recados = 0;
    for (const e of await this.d.listEntries({})) { await this.d.deleteEntry(e.data, e.userId); lancamentos++; }   // inclui sobras de quem já foi excluído
    for (const b of await this.d.listBonus({})) { await this.d.deleteBonus(b.id); bonus++; }
    for (const c of await this.d.listComentarios()) if (!admins.has(c.userId)) { await this.d.deleteComentario(c.id); recados++; }
    for (const u of atendentes) await this.d.deleteUser(u.id);
    return { ok: true, ids: atendentes.map(u => u.id), atendentes: atendentes.length, lancamentos, bonus, recados };
  }
  async atualizarAtendente(id, d) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const v = await this._validarUser(d, u);
    if (typeof v === 'string') return { erro: v };
    const novo = { ...u, ...v, ativo: d.ativo !== false, avatar: this._avatar(d.avatar), ...(d.senha ? { ...hashSenha(d.senha), trocarSenha: true } : {}) };
    const e = await this._gravarUser(novo);
    return e ? { erro: e } : { user: this.publico(novo) };
  }

  /** O próprio usuário muda o avatar e/ou a senha (nome e login continuam com o administrador).
   *  Trocar a senha exige a senha atual. */
  async atualizarPerfil(id, d) {
    const u = await this.userById(id);
    if (!u) return { erro: 'Usuário não encontrado.' };
    const novo = { ...u };
    if (d.avatar) novo.avatar = this._avatar(d.avatar);
    if (d.novaSenha) {
      if (!await confereSenhaAsync(String(d.senhaAtual || ''), u)) return { erro: 'A senha atual não confere.', senha: true };
      if (String(d.novaSenha).length < SENHA_MIN[u.papel]) return { erro: msgSenha(u.papel).replace('A senha', 'A nova senha') };
      if (String(d.novaSenha) === String(d.senhaAtual)) return { erro: 'A nova senha precisa ser diferente da atual.' };
      Object.assign(novo, hashSenha(String(d.novaSenha)));
      delete novo.trocarSenha;
    }
    const e = await this._gravarUser(novo);
    return e ? { erro: e } : { user: this.publico(novo) };
  }

  /* ----- metas / regras (com data de início de vigência) ----- */
  listarConfigs() { return this.d.listConfigs(); }
  async configNaData(data) { return Scoring.configNaData(await this.d.listConfigs(), data).config; }
  async salvarConfig(from, config) {
    if (!DATA_RE.test(from)) return 'Data de início inválida.';
    const erro = Scoring.validarConfig(config);
    if (erro) return erro;
    const limpo = { indicadores: {}, travaCsatMin: config.travaCsatMin, teto: config.teto };
    for (const k of Scoring.indicadoresDe(config)) {
      const i = config.indicadores[k], base = Scoring.CONFIG_PADRAO.indicadores[k] || Scoring.PROD_LEGADO;
      limpo.indicadores[k] = { nome: base.nome, unidade: base.unidade, menorMelhor: base.menorMelhor, meta: i.meta, degrau: i.degrau, pontos: i.pontos, peso: i.peso };
    }
    await this.d.saveConfig({ from, config: limpo });
    return '';
  }

  /** Remove uma versão de metas (nunca a última que sobra). Os dias já lançados mantêm os pontos gravados. */
  async excluirConfig(from) {
    const l = await this.d.listConfigs();
    if (!l.some(c => c.from === from)) return 'Versão de metas não encontrada.';
    if (l.length < 2) return 'Precisa existir pelo menos uma versão de metas.';
    await this.d.deleteConfig(from);
    return '';
  }

  /* ----- lançamentos ----- */
  entradas(filtro) { return this.d.listEntries(filtro); }
  /** Os pontos são gravados com a meta vigente no dia do lançamento: mudar a meta depois não reescreve o passado. */
  async lancar(data, userId, d) {
    if (!DATA_RE.test(data)) return { erro: 'Data inválida.' };
    const u = await this.userById(userId);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const notas = {};
    for (const k of [1, 2, 3, 4, 5]) {
      const n = Number(d.notas && d.notas[k] || 0);
      if (!Number.isInteger(n) || n < 0 || n > 100000) return { erro: `Quantidade da nota ${k} inválida.` };
      notas[k] = n;
    }
    const entrada = { tmaSeg: Number(d.tmaSeg), notas, fcr: Number(d.fcr), atend: Number(d.atend), registros: Number(d.registros) };
    if (!(entrada.tmaSeg > 0) || entrada.tmaSeg > 86400) return { erro: 'Informe o TMA (maior que zero).' };
    if (!(entrada.fcr >= 0 && entrada.fcr <= 100)) return { erro: 'FCR deve ficar entre 0 e 100%.' };
    if (!Number.isInteger(entrada.atend) || entrada.atend < 1 || entrada.atend > 100000) return { erro: 'Informe o volume atendido no OPA (maior que zero).' };
    if (!Number.isInteger(entrada.registros) || entrada.registros < 0 || entrada.registros > 100000) return { erro: 'Informe a quantidade de registros feitos no IXC.' };
    const calc = Scoring.calcular(await this.configNaData(data), entrada);
    if (!calc) return { erro: 'Informe ao menos uma avaliação de CSAT.' };
    const reg = { data, userId, ...entrada, csatMedia: calc.csatMedia, pontos: calc.pontos, trava: calc.trava, total: calc.total, atualizadoEm: new Date().toISOString() };
    await this.d.saveEntry(reg);
    return { entrada: reg };
  }
  excluirLancamento(data, userId) { return this.d.deleteEntry(data, userId); }

  /* ----- bônus manuais (reconhecimento: só somam pontos, nunca tiram) ----- */
  listarBonus(filtro) { return this.d.listBonus(filtro); }
  async concederBonus(d) {
    const data = String(d.data || '');
    if (!DATA_RE.test(data)) return { erro: 'Data inválida.' };
    const u = await this.userById(String(d.userId || ''));
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const pontos = Number(d.pontos);
    if (!(pontos > 0 && pontos <= 100)) return { erro: 'Os pontos do bônus devem ficar entre 0,1 e 100.' };
    const tipo = d.tipo === 'elogio' ? 'elogio' : 'outro';
    const motivo = String(d.motivo || '').trim().slice(0, 120) || (tipo === 'elogio' ? 'Elogio de cliente' : 'Bônus');
    const b = { id: crypto.randomUUID(), userId: u.id, data, pontos: Math.round(pontos * 10) / 10, tipo, motivo, criadoEm: new Date().toISOString() };
    await this.d.saveBonus(b);
    return { bonus: b };
  }
  excluirBonus(id) { return this.d.deleteBonus(String(id)); }

  /* ----- missões extras (criadas pelo administrador) -----
   * Ao marcar "cumprida", cada atendente ativo recebe um bônus com o valor da missão (entra nos pontos do mês, no nível e
   * no ranking). Reabrir ou excluir a missão desfaz esses bônus. */
  async listarMissoes() { return (await this.d.listMissoes()).sort((a, b) => b.inicio.localeCompare(a.inicio) || b.criadoEm.localeCompare(a.criadoEm)); }
  async salvarMissao(id, d) {
    const atual = id ? (await this.d.listMissoes()).find(m => m.id === id) : null;
    if (id && !atual) return { erro: 'Missão não encontrada.' };
    const titulo = String(d.titulo || '').trim().slice(0, 60), descricao = String(d.descricao || '').trim().slice(0, 240);
    const bonus = Math.round(Number(d.bonus) * 10) / 10, inicio = String(d.inicio || ''), fim = String(d.fim || '');
    if (!titulo) return { erro: 'Informe o título da missão.' };
    if (!(bonus > 0 && bonus <= 100)) return { erro: 'O bônus deve ficar entre 0,1 e 100 pontos.' };
    if (!DATA_RE.test(inicio) || !DATA_RE.test(fim)) return { erro: 'Informe as datas de início e fim.' };
    if (fim < inicio) return { erro: 'A data final não pode ser antes da inicial.' };
    if (atual && atual.status === 'cumprida' && bonus !== atual.bonus) return { erro: 'Esta missão já pagou o bônus: reabra a missão para mudar o valor.' };
    const m = atual ? { ...atual, titulo, descricao, bonus, inicio, fim }
      : { id: crypto.randomUUID(), titulo, descricao, bonus, inicio, fim, status: 'andamento', bonusIds: [], criadoEm: new Date().toISOString() };
    await this.d.saveMissao(m);
    return { missao: m };
  }
  /** status: 'andamento' | 'cumprida' | 'nao_cumprida'. Só "cumprida" paga bônus (para todos os atendentes ativos). */
  async definirStatusMissao(id, status) {
    const m = (await this.d.listMissoes()).find(x => x.id === id);
    if (!m) return { erro: 'Missão não encontrada.' };
    if (!['andamento', 'cumprida', 'nao_cumprida'].includes(status)) return { erro: 'Situação inválida.' };
    if (status === m.status) return { missao: m };
    for (const b of m.bonusIds || []) await this.d.deleteBonus(b);   // saindo de "cumprida" (ou refazendo): desfaz o pagamento
    m.bonusIds = []; m.status = status;
    if (status === 'cumprida') {
      m.cumpridaEm = hoje();
      for (const u of (await this.listarAtendentes()).filter(x => x.ativo)) {
        const r = await this.concederBonus({ userId: u.id, data: m.cumpridaEm, pontos: m.bonus, tipo: 'outro', motivo: 'Missão: ' + m.titulo });
        if (r.bonus) m.bonusIds.push(r.bonus.id);
      }
    } else delete m.cumpridaEm;
    await this.d.saveMissao(m);
    return { missao: m };
  }
  async excluirMissao(id) {
    const m = (await this.d.listMissoes()).find(x => x.id === id);
    if (!m) return { erro: 'Missão não encontrada.' };
    for (const b of m.bonusIds || []) await this.d.deleteBonus(b);
    await this.d.deleteMissao(id);
    return { ok: true };
  }

  /* ----- mural do time: recados curtos de atendentes e do administrador -----
   * O administrador decide quais ficam em destaque e pode apagar qualquer recado; cada pessoa apaga os próprios. */
  /** Mais recentes primeiro, já com o autor ({ nome, avatar, papel }); some o recado de quem foi desativado. */
  async listarComentarios() {
    const autores = new Map((await this.d.listUsers()).filter(u => u.ativo).map(u => [u.id, u]));
    return (await this.d.listComentarios()).filter(c => autores.has(c.userId)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
      .map(c => { const u = autores.get(c.userId); return { ...c, autor: { nome: this.exibicao(u), avatar: u.avatar, papel: u.papel } }; });
  }
  async criarComentario(user, texto) {
    const t = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!t) return { erro: 'Escreva um recado.' };
    if (Array.from(t).length > COMENTARIO_MAX) return { erro: `No máximo ${COMENTARIO_MAX} caracteres.` };
    if (user.papel !== 'admin') {
      const desde = new Date(Date.now() - 864e5).toISOString();
      if ((await this.d.listComentarios()).filter(c => c.userId === user.id && c.criadoEm > desde).length >= COMENTARIO_POR_DIA) return { erro: `Limite de ${COMENTARIO_POR_DIA} recados por dia.` };
    }
    const c = { id: crypto.randomUUID(), userId: user.id, texto: t, destaque: false, criadoEm: new Date().toISOString() };
    await this.d.saveComentario(c);
    return { comentario: c };
  }
  async destacarComentario(id, destaque) {
    const c = (await this.d.listComentarios()).find(x => x.id === id);
    if (!c) return { erro: 'Recado não encontrado.' };
    c.destaque = !!destaque;
    await this.d.saveComentario(c);
    return { comentario: c };
  }
  /** Apaga o recado se for do próprio usuário ou se ele for administrador. */
  async excluirComentario(id, user) {
    const c = (await this.d.listComentarios()).find(x => x.id === id);
    if (!c) return { erro: 'Recado não encontrado.' };
    if (user.papel !== 'admin' && c.userId !== user.id) return { erro: 'Você só pode apagar os seus recados.', proibido: true };
    await this.d.deleteComentario(id);
    return { ok: true };
  }
}

module.exports = { Store, hashSenha, confereSenha, confereSenhaAsync, SENHA_MIN, hoje };
