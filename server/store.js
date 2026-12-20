'use strict';
/* Regras de negócio sobre o armazenamento. A persistência fica nos drivers (server/drivers):
 *   MONGODB_URI definida → MongoDB · caso contrário → arquivo JSON local (DATA_DIR/db.json). */
const crypto = require('crypto');
const { DIAS_BASE, niveisDoAjuste } = require('./gamificacao.js');
const Scoring = require('../public/js/scoring.js');
const Bonecos = require('../public/js/bonecos.js');

/** Avatares antigos (emoji) → boneco equivalente; os que não estão aqui recebem um boneco pela posição do emoji. */
const EMOJI_PARA_BONECO = { '🦸': 'heroi', '🦊': 'heroi', '🥷': 'ninja', '🐼': 'ninja', '👑': 'rei', '🦁': 'rei', '🤖': 'robo', '🐙': 'robo', '🧙': 'mago', '🦉': 'mago', '👽': 'alien', '👾': 'alien', '⚔️': 'cavaleiro', '🛡️': 'cavaleiro', '🐢': 'cavaleiro',
  '🏹': 'elfo', '🧝': 'elfo', '🎧': 'dj', '🐬': 'dj', '🎮': 'gamer', '🎸': 'rockstar', '🦄': 'rockstar', '🤩': 'rockstar', '🥊': 'lutador', '🐯': 'lutador', '🚀': 'astronauta', '☄️': 'astronauta', '🏎️': 'piloto', '🦅': 'piloto', '🧛': 'viking', '🐺': 'viking' };
const bonecoDoEmoji = e => EMOJI_PARA_BONECO[e] || Bonecos.LISTA[Array.from(e).reduce((s, c) => s + c.codePointAt(0), 0) % Bonecos.LISTA.length];
const APELIDO_MAX = 24, SEM_APELIDO = 'Novo jogador', HISTORICO_SENHAS = 5;
const COMENTARIO_MAX = 140, COMENTARIO_POR_DIA = 5;
const ICONES_PREMIO = ['🎁', '🏆', '💰', '🎫', '🍕', '🎮', '✈️', '🎧', '📱', '☕', '🎬', '🛍️'];
const PREMIOS_MAX = 10;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Primeiro dia do mês seguinte a 'YYYY-MM' (quando o apelido volta a poder ser trocado). */
const liberaApelido = mes => { const [a, m] = mes.split('-').map(Number); return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`; };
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
  /** Os avatares em emoji saíram: quem ainda usa um ganha o boneco equivalente (a cor é mantida). Quem usa iniciais fica como está. */
  static async migrarAvatares(driver) {
    for (const u of await driver.listUsers()) {
      const a = u.avatar;
      if (!a || !a.emoji) continue;
      const { emoji, ...resto } = a;
      await driver.saveUser({ ...u, avatar: { ...resto, boneco: Bonecos.ehBoneco(a.boneco) ? a.boneco : bonecoDoEmoji(emoji) } });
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
  exibicao(u) { return u.apelido || (u.semApelido ? SEM_APELIDO : u.nome); }
  publico(u) { return { id: u.id, nome: u.nome, tema: u.tema === 'dark' || u.tema === 'light' ? u.tema : '', apelido: u.apelido || '', apelidoPedido: u.apelidoPedido || '', apelidoLiberaEm: u.apelido && u.apelidoMes && u.apelidoMes >= hoje().slice(0, 7) ? liberaApelido(u.apelidoMes) : '', semApelido: !!u.semApelido, exibicao: this.exibicao(u), usuario: u.usuario, papel: u.papel, ativo: u.ativo, avatar: u.avatar, nomeIxc: u.nomeIxc || '', demo: !!u.demo, trocarSenha: !!u.trocarSenha }; }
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
  /** Todos os usuários (atendentes e administrador), já no formato público. */
  async listarUsuarios() { return (await this.d.listUsers()).map(u => this.publico(u)); }
  async listarAtendentes() {
    return (await this.d.listUsers()).filter(u => u.papel === 'atendente').map(u => this.publico(u)).sort((a, b) => a.exibicao.localeCompare(b.exibicao, 'pt-BR'));
  }

  async _validarUser(d, atual, papel = 'atendente') {
    const nome = String(d.nome || '').trim().slice(0, 60);
    const usuario = String(d.usuario || '').trim().toLowerCase();
    const apelido = String(d.apelido || '').replace(/\s+/g, ' ').trim();
    if (!nome) return 'Informe o nome.';
    if (apelido && (Array.from(apelido).length < 2 || Array.from(apelido).length > APELIDO_MAX)) return `O apelido deve ter de 2 a ${APELIDO_MAX} caracteres.`;
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return 'Usuário: 3 a 30 caracteres (letras minúsculas, números, ponto, hífen ou _).';
    const outro = await this.d.userByUsuario(usuario);
    if (outro && (!atual || outro.id !== atual.id)) return 'Este usuário já existe.';
    if (apelido && await this._apelidoEmUso(apelido, atual && atual.id)) return 'Já existe alguém com este apelido no time. Escolha outro.';
    if (!atual && String(d.senha || '').length < SENHA_MIN[papel]) return msgSenha(papel);
    if (atual && d.senha && String(d.senha).length < SENHA_MIN[papel]) return msgSenha(papel).replace('A senha', 'A nova senha');
    return { nome, apelido, usuario };
  }
  /** O apelido (ou o nome, para cadastros antigos) já aparece para outra pessoa, ou está pedido por ela? */
  async _apelidoEmUso(apelido, exceto) {
    const q = apelido.toLowerCase();
    return (await this.d.listUsers()).some(x => x.id !== exceto && [this.exibicao(x), x.apelidoPedido || ''].some(n => n.toLowerCase() === q));
  }
  /** Valida um apelido digitado (pela pessoa ou pelo admin): texto limpo ou { erro }. */
  _apelidoValido(txt) {
    const a = String(txt || '').replace(/\s+/g, ' ').trim(), n = Array.from(a).length;
    if (n < 2 || n > APELIDO_MAX) return { erro: `O apelido deve ter de 2 a ${APELIDO_MAX} caracteres.` };
    return { apelido: a };
  }
  /** Troca de credencial guardando as senhas anteriores (só o hash): a pessoa não pode voltar a nenhuma delas. */
  _novaSenha(u, senha) {
    const antigas = [{ salt: u.salt, hash: u.hash }, ...(u.anteriores || [])].filter(x => x.salt && x.hash).slice(0, HISTORICO_SENHAS);
    return { ...hashSenha(senha), anteriores: antigas };
  }
  async _senhaJaUsada(senha, u) {
    for (const h of [{ salt: u.salt, hash: u.hash }, ...(u.anteriores || [])]) if (await confereSenhaAsync(senha, h)) return true;
    return false;
  }
  _avatar(a) {
    const cor = /^#[0-9a-fA-F]{6}$/.test(a && a.cor) ? a.cor : '#2F6FDE';
    return { boneco: a && Bonecos.ehBoneco(a.boneco) ? a.boneco : '', cor };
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
    const u = { id: crypto.randomUUID(), ...v, papel, ativo: true, avatar: this._avatar(d.avatar), ...hashSenha(d.senha), ...(temp ? { trocarSenha: true } : {}), ...(papel === 'atendente' && !v.apelido ? { semApelido: true } : {}), ...(papel === 'atendente' && v.apelido ? { apelidoMes: hoje().slice(0, 7) } : {}), criadoEm: new Date().toISOString() };
    const e = await this._gravarUser(u);
    return e ? { erro: e } : { user: this.publico(u), ...(temp ? { senhaTemporaria: temp } : {}) };
  }
  /** O administrador gera outra senha temporária (esqueceu a senha, por exemplo); a pessoa troca no próximo acesso. */
  async redefinirSenha(id, senhaPadrao) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    if (senhaPadrao != null && String(senhaPadrao).length < SENHA_MIN.atendente) return { erro: msgSenha('atendente') };
    const temp = senhaPadrao != null ? String(senhaPadrao) : gerarSenhaTemp();
    await this._gravarUser({ ...u, ...this._novaSenha(u, temp), trocarSenha: true });
    return { senhaTemporaria: temp };
  }
  /** Cadastro em lote: uma pessoa por linha, "Nome completo" ou "Nome completo; usuário". Todas entram com a mesma senha padrão,
   *  sem apelido (cada uma escolhe o seu e o admin aprova) e são obrigadas a trocar a senha no primeiro acesso. */
  async criarEmLote(texto, senhaPadrao) {
    if (String(senhaPadrao || '').length < SENHA_MIN.atendente) return { erro: msgSenha('atendente').replace('A senha', 'A senha padrão') };
    const linhas = String(texto || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!linhas.length) return { erro: 'Cole ao menos um nome.' };
    if (linhas.length > 200) return { erro: 'No máximo 200 pessoas por vez.' };
    const usados = new Set((await this.d.listUsers()).map(u => u.usuario)), criados = [], erros = [];
    const base = nome => {
      const p = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean);
      let b = p.length > 1 ? p[0] + '.' + p[p.length - 1] : (p[0] || '');
      while (b.length < 3) b += 'x';
      return b.slice(0, 26);
    };
    for (const [i, linha] of linhas.entries()) {
      const [nomeBruto, loginBruto] = linha.split(';').map(x => x.trim());
      const nome = String(nomeBruto || '').slice(0, 60);
      let usuario = String(loginBruto || '').toLowerCase();
      if (!usuario) { usuario = base(nome); for (let n = 2; usados.has(usuario); n++) usuario = base(nome).slice(0, 26) + n; }
      if (usados.has(usuario)) { erros.push({ linha: i + 1, texto: linha, erro: 'Este usuário já existe.' }); continue; }
      const r = await this.criarUsuario({ nome, usuario, senha: senhaPadrao, avatar: { boneco: '', cor: ['#2F6FDE', '#1FA463', '#C2417B', '#8A63D2', '#E08A00', '#18A0B0', '#D2504F', '#5C687A'][i % 8] } });
      if (r.erro) { erros.push({ linha: i + 1, texto: linha, erro: r.erro }); continue; }
      const u = await this.userById(r.user.id);
      await this._gravarUser({ ...u, trocarSenha: true });
      usados.add(usuario); criados.push({ nome, usuario });
    }
    return { criados, erros };
  }
  /** Moderação do apelido pedido pela pessoa: aprova (passa a valer no painel) ou recusa (ela pede outro). */
  async moderarApelido(id, acao) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    if (!u.apelidoPedido) return { erro: 'Esta pessoa não tem apelido aguardando aprovação.' };
    const novo = { ...u }; delete novo.apelidoPedido;
    if (acao === 'aprovar') { novo.apelido = u.apelidoPedido; novo.apelidoMes = hoje().slice(0, 7); delete novo.semApelido; }
    else if (acao !== 'recusar') return { erro: 'Ação inválida.' };
    await this._gravarUser(novo);
    return { user: this.publico(novo) };
  }
  /** Exclusão definitiva de um atendente, com os lançamentos e bônus dele. Nunca apaga administrador. */
  async excluirAtendente(id) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    for (const e of await this.d.listEntries({ userId: u.id })) await this.d.deleteEntry(e.data, u.id);
    for (const b of await this.d.listBonus({ userId: u.id })) await this.d.deleteBonus(b.id);
    for (const x of await this.d.listIxc({ userId: u.id })) await this.d.deleteIxc(x.data, u.id);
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
    for (const x of await this.d.listIxc({})) await this.d.deleteIxc(x.data, x.userId);
    for (const c of await this.d.listComentarios()) if (!admins.has(c.userId)) { await this.d.deleteComentario(c.id); recados++; }
    for (const u of atendentes) await this.d.deleteUser(u.id);
    return { ok: true, ids: atendentes.map(u => u.id), atendentes: atendentes.length, lancamentos, bonus, recados };
  }
  async atualizarAtendente(id, d) {
    const u = await this.userById(id);
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const v = await this._validarUser(d, u);
    if (typeof v === 'string') return { erro: v };
    const novo = { ...u, ...v, ativo: d.ativo !== false, avatar: this._avatar(d.avatar), ...(d.senha ? { ...this._novaSenha(u, d.senha), trocarSenha: true } : {}) };
    if (v.apelido) { if (v.apelido !== u.apelido) novo.apelidoMes = hoje().slice(0, 7); delete novo.semApelido; if ((u.apelidoPedido || '').toLowerCase() === v.apelido.toLowerCase()) delete novo.apelidoPedido; }
    else if (u.apelido || u.semApelido) { novo.apelido = ''; novo.semApelido = true; }   // moderação: tirar o apelido não devolve o nome real ao painel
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
    if (d.tema !== undefined) {   // claro/escuro: acompanha a conta em qualquer aparelho
      if (d.tema !== 'light' && d.tema !== 'dark') return { erro: 'Tema inválido.' };
      novo.tema = d.tema;
    }
    if (d.apelido !== undefined && u.papel === 'atendente') {   // a pessoa escolhe; só vale depois que o admin aprova
      if (!String(d.apelido).trim()) delete novo.apelidoPedido;
      else {
        const v = this._apelidoValido(d.apelido);
        if (v.erro) return { erro: v.erro };
        if (u.apelido && !u.apelidoPedido && u.apelidoMes && u.apelidoMes >= hoje().slice(0, 7)) {   // trava: um apelido só muda depois do fim do mês em que passou a valer
          const l = liberaApelido(u.apelidoMes);
          return { erro: `Seu apelido só pode ser trocado a partir de ${l.split('-').reverse().join('/')}, depois do fim do mês.` };
        }
        if (v.apelido.toLowerCase() === (u.apelido || '').toLowerCase()) delete novo.apelidoPedido;
        else if (await this._apelidoEmUso(v.apelido, u.id)) return { erro: 'Este apelido já está em uso (ou aguardando aprovação). Escolha outro.' };
        else novo.apelidoPedido = v.apelido;
      }
    }
    if (d.apelido !== undefined && u.papel === 'admin') {   // o admin define o próprio apelido direto (sem aprovação nem trava) para comentar no mural
      if (!String(d.apelido).trim()) delete novo.apelido;
      else {
        const v = this._apelidoValido(d.apelido);
        if (v.erro) return { erro: v.erro };
        if (v.apelido.toLowerCase() !== (u.apelido || '').toLowerCase() && await this._apelidoEmUso(v.apelido, u.id)) return { erro: 'Este apelido já está em uso (ou aguardando aprovação). Escolha outro.' };
        novo.apelido = v.apelido;
      }
    }
    if (d.novaSenha) {
      if (!await confereSenhaAsync(String(d.senhaAtual || ''), u)) return { erro: 'A senha atual não confere.', senha: true };
      if (String(d.novaSenha).length < SENHA_MIN[u.papel]) return { erro: msgSenha(u.papel).replace('A senha', 'A nova senha') };
      if (String(d.novaSenha) === String(d.senhaAtual) || await this._senhaJaUsada(String(d.novaSenha), u)) return { erro: 'A nova senha precisa ser diferente da atual e das senhas que você já usou.' };
      Object.assign(novo, this._novaSenha(u, String(d.novaSenha)));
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
    if (!calc) return { erro: 'Dados incompletos para calcular os pontos.' };
    // OS: se a base do IXC importada bate com o que está sendo lançado (mesmos registros e FCR), guarda quantos viraram OS
    const x = (await this.d.listIxc({ data, userId }))[0];
    const os = x && x.registros === entrada.registros && Math.abs(x.fcr - entrada.fcr) < 0.05 ? { os: x.registros - x.semOs } : {};
    const reg = { data, userId, ...entrada, ...os, csatMedia: calc.csatMedia, ...(calc.semCsat ? { semCsat: true } : {}), pontos: calc.pontos, trava: calc.trava, total: calc.total, atualizadoEm: new Date().toISOString() };
    await this.d.saveEntry(reg);
    return { entrada: reg };
  }
  /* ----- importação da base do IXC: registros e FCR por dia e pessoa ----- */
  listarIxc(filtro) { return this.d.listIxc(filtro); }
  /** linhas: [{ nome (como está no IXC), data, total (registros), semOs (registros que não viraram OS) }]
   *  vinculos: { nome no IXC → id do atendente } (ignora quem ficou sem vínculo). Guarda o vínculo na pessoa para as próximas importações.
   *  Registros = total do dia; FCR = % dos registros que não viraram OS. Quem já tem lançamento no dia é recalculado na hora;
   *  quem não tem fica guardado e preenche o formulário de lançamento. Não apaga nada. */
  async importarIxc(linhas, vinculos) {
    if (!Array.isArray(linhas) || linhas.length > 20000) return { erro: 'Dados da importação inválidos.' };
    const usuarios = new Map((await this.d.listUsers()).filter(u => u.papel === 'atendente').map(u => [u.id, u]));
    const alvo = new Map();   // nome no IXC → usuário
    for (const [nome, id] of Object.entries(vinculos || {})) { const u = usuarios.get(String(id)); if (u && String(nome).trim()) alvo.set(String(nome), u); }
    for (const [nome, u] of alvo) if (u.nomeIxc !== nome) { await this._gravarUser({ ...u, nomeIxc: nome.slice(0, 80) }); u.nomeIxc = nome; }
    const res = { dias: 0, guardados: 0, recalculados: 0, ignorados: 0, pessoas: new Set(), erros: [] };
    for (const l of linhas) {
      const u = alvo.get(String(l.nome));
      const total = Number(l.total), semOs = Number(l.semOs);
      if (!u || !DATA_RE.test(String(l.data)) || !Number.isInteger(total) || total < 1 || total > 100000 || !Number.isInteger(semOs) || semOs < 0 || semOs > total) { res.ignorados += l.total || 1; continue; }
      const fcr = Math.round(semOs / total * 1000) / 10;
      await this.d.saveIxc({ data: l.data, userId: u.id, registros: total, semOs, fcr, importadoEm: new Date().toISOString() });
      res.guardados++; res.pessoas.add(u.id);
      const ja = (await this.d.listEntries({ data: l.data, userId: u.id }))[0];
      if (ja) {
        const r = await this.lancar(l.data, u.id, { tmaSeg: ja.tmaSeg, notas: ja.notas, fcr, atend: ja.atend, registros: total });
        if (r.erro) res.erros.push(`${u.exibicao} em ${l.data}: ${r.erro}`); else res.recalculados++;
      }
    }
    return { ...res, dias: new Set(linhas.map(l => l.data)).size, pessoas: res.pessoas.size };
  }

  /* ----- premiação do mês: prêmios por colocação (até 10), cada um pode ficar ativo ou desativado ----- */
  /** Valem os prêmios do mês pedido ou, se ele não tiver nenhum, os do último mês anterior que tiver (a premiação "continua").
   *  itens: todos os cadastrados (inclusive desativados), em ordem de colocação. */
  async premiosDoMes(mes) {
    const vig = (await this.d.listPremios()).filter(p => p.mes <= mes).sort((a, b) => b.mes.localeCompare(a.mes))[0];
    const itens = vig ? vig.itens.map(i => ({ pos: i.pos, icone: i.icone || ICONES_PREMIO[0], titulo: i.titulo || '', descricao: i.descricao || '', ativo: i.ativo !== false })).sort((a, b) => a.pos - b.pos) : [];
    return { definido: !!vig, desde: vig ? vig.mes : null, itens };
  }
  async salvarPremios(mes, itens) {
    if (!/^\d{4}-\d{2}$/.test(String(mes))) return { erro: 'Mês inválido.' };
    if (!Array.isArray(itens) || itens.length > PREMIOS_MAX) return { erro: `Informe até ${PREMIOS_MAX} prêmios.` };
    const vistos = new Set(), lista = [];
    for (const i of itens) {
      const pos = Number(i && i.pos);
      if (!Number.isInteger(pos) || pos < 1 || pos > PREMIOS_MAX) return { erro: `A colocação deve ficar entre 1 e ${PREMIOS_MAX}.` };
      if (vistos.has(pos)) return { erro: `Há mais de um prêmio para o ${pos}º lugar. Deixe um por colocação.` };
      vistos.add(pos);
      const titulo = String(i.titulo || '').replace(/\s+/g, ' ').trim(), descricao = String(i.descricao || '').replace(/\s+/g, ' ').trim();
      if (Array.from(titulo).length > 40) return { erro: 'O nome do prêmio pode ter até 40 caracteres.' };
      if (Array.from(descricao).length > 120) return { erro: 'A descrição pode ter até 120 caracteres.' };
      lista.push({ pos, icone: ICONES_PREMIO.includes(i.icone) ? i.icone : ICONES_PREMIO[0], titulo, descricao, ativo: i.ativo !== false });
    }
    await this.d.savePremio({ mes, itens: lista.sort((a, b) => a.pos - b.pos), atualizadoEm: new Date().toISOString() });
    return { ok: true };
  }

  /* ----- acessos à plataforma (quem entrou e quantas vezes) ----- */
  /** Registra um acesso. uid = pessoa logada (null = visitante sem login). contar = soma 1 acesso (senão só atualiza o último acesso).
   *  As gravações andam em fila: dois pedidos juntos não se atropelam. */
  registrarAcesso(uid, contar) {
    const run = async () => {
      const agora = new Date(), data = hoje(), mes = data.slice(0, 7);
      const doc = (await this.d.getAcessos(mes)) || { mes, dias: {}, ultimo: {} };
      const dia = doc.dias[data] || (doc.dias[data] = { acessos: 0, anon: 0, usuarios: {} });
      if (contar) { dia.acessos++; if (uid) dia.usuarios[uid] = (dia.usuarios[uid] || 0) + 1; else dia.anon++; }
      else if (uid && !dia.usuarios[uid]) { dia.usuarios[uid] = 1; dia.acessos++; }   // só atualizava, mas a pessoa ainda não constava no dia
      if (uid) doc.ultimo[uid] = agora.toISOString();
      await this.d.saveAcessos(doc);
    };
    this._filaAcessos = (this._filaAcessos || Promise.resolve()).then(run, run);
    return this._filaAcessos;
  }
  /** Resumo do mês: acessos por dia, por pessoa e o último acesso de cada uma. */
  async resumoAcessos(mes) {
    const doc = (await this.d.getAcessos(mes)) || { mes, dias: {}, ultimo: {} };
    const porDia = Object.keys(doc.dias).sort().map(data => { const x = doc.dias[data]; return { data, acessos: x.acessos, pessoas: Object.keys(x.usuarios).length, visitantes: x.anon }; });
    const pessoas = {};
    for (const x of Object.values(doc.dias)) for (const [id, n] of Object.entries(x.usuarios)) { const p = pessoas[id] || (pessoas[id] = { dias: 0, acessos: 0 }); p.dias++; p.acessos += n; }
    return { mes, porDia, pessoas, ultimo: doc.ultimo, total: porDia.reduce((s, d) => s + d.acessos, 0) };
  }

  /* ----- níveis da temporada: ajuste pelos dias efetivamente apurados no mês ----- */
  async ajusteNiveis(mes) {
    const x = (await this.d.listNiveisMes()).find(y => y.mes === mes);
    return { mes, dias: x && x.dias ? x.dias : null, base: x && x.base ? x.base : DIAS_BASE };
  }
  /** Níveis vigentes no mês (pontos mínimos já ajustados). */
  async niveisDoMes(mes) { const a = await this.ajusteNiveis(mes); return niveisDoAjuste(a.dias ? a : null); }
  /** Todos os meses que têm ajuste: Map mês → níveis (para as conquistas Ouro/Diamante). */
  async niveisPorMes() { return new Map((await this.d.listNiveisMes()).filter(x => x.dias).map(x => [x.mes, niveisDoAjuste(x)])); }
  /** dias vazio/null = remove o ajuste (níveis padrão). */
  async salvarAjusteNiveis(mes, dias, base) {
    if (!/^\d{4}-\d{2}$/.test(String(mes))) return { erro: 'Mês inválido.' };
    const semAjuste = dias === null || dias === undefined || dias === '';
    const d = Number(dias), b = base === undefined || base === null || base === '' ? DIAS_BASE : Number(base);
    if (!semAjuste && (!Number.isInteger(d) || d < 1 || d > 31)) return { erro: 'Os dias apurados devem ficar entre 1 e 31.' };
    if (!Number.isInteger(b) || b < 5 || b > 31) return { erro: 'Os dias de um mês completo devem ficar entre 5 e 31.' };
    await this.d.saveNiveisMes({ mes, dias: semAjuste ? null : d, base: b, atualizadoEm: new Date().toISOString() });
    return { ok: true };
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

module.exports = { Store, ICONES_PREMIO, PREMIOS_MAX, hashSenha, confereSenha, confereSenhaAsync, SENHA_MIN, hoje };
