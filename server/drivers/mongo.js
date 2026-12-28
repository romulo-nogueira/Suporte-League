'use strict';
/* Driver MongoDB (Atlas ou qualquer MongoDB 4.4+). Coleções:
 *   users    _id = id · usuario (único) · nome · papel · ativo · avatar · salt/hash (senha) · criadoEm
 *   configs  _id = data de início da vigência (YYYY-MM-DD) · from · config
 *   bonus    _id = id · userId · data · pontos · tipo ('elogio' | 'outro') · motivo · criadoEm
 *   missoes  _id = id · titulo · descricao · bonus · inicio · fim · status · bonusIds · criadoEm (missões extras do administrador)
 *   comentarios  _id = id · userId · texto · destaque · criadoEm (mural do time)
 *   ixc      _id = "YYYY-MM-DD|userId" · data · userId · registros · semOs · fcr · importadoEm (base do IXC importada)
 *   premios  _id = "YYYY-MM" (mês em que a premiação passa a valer) · mes · itens [{ pos, icone, titulo, descricao }] · atualizadoEm
 *   acessos     _id = "YYYY-MM" · mes · dias { "YYYY-MM-DD": { acessos, anon, usuarios { id: n } } } · ultimo { id: ISO } (acessos à plataforma)
 *   niveis_mes  _id = "YYYY-MM" · mes · dias (apurados no mês; null = sem ajuste) · base · atualizadoEm (ajuste dos níveis da temporada)
 *   dias_excluidos  _id = "YYYY-MM" · mes · dias ["YYYY-MM-DD"] · atualizadoEm (dias que não contam no ranking)
 *   tipos_bonus  _id = id · nome · natureza ('bonus' | 'onus') · pontos (valor sugerido) · criadoEm (tipos criados pela supervisão)
 *   entries  _id = "YYYY-MM-DD|userId" · data · userId · tmaSeg · notas · fcr · atend (volume OPA) · registros (IXC) · pontos · total ...
 * Índices: users.usuario (único), entries.data, entries.(userId, data). */

const SEM_ID = { projection: { _id: 0 } };
const duplicado = e => e && e.code === 11000;
/** Filtro { data | desde..ate, userId } usado por lançamentos, bônus e base do IXC. */
function filtro({ data, desde, ate, userId } = {}) {
  const q = {};
  if (data) q.data = data;
  else if (desde || ate) q.data = { ...(desde && { $gte: desde }), ...(ate && { $lte: ate }) };
  if (userId) q.userId = userId;
  return q;
}
/** Grava (ou substitui) um documento cujo _id é `id`. */
const salvar = (col, id, doc) => col.replaceOne({ _id: id }, { ...doc, _id: id }, { upsert: true });
const chave = (data, userId) => data + '|' + userId;

class MongoDriver {
  /** `fabrica` só existe para testes (injeta um MongoDB falso); em produção usa o pacote oficial. */
  constructor(uri, dbName = 'ranking', fabrica) {
    this.tipo = 'MongoDB'; this.uri = uri; this.dbName = dbName; this.fabrica = fabrica;
  }
  async init() {
    const MongoClient = this.fabrica || require('mongodb').MongoClient;
    this.client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 20000, maxPoolSize: 5 });
    try { await this.client.connect(); }
    catch (e) { throw new Error('Não consegui conectar ao MongoDB: ' + e.message + '. Confira MONGODB_URI, a senha do usuário do banco e se o "Network Access" do Atlas libera o IP do servidor.'); }
    this.db = this.client.db(this.dbName);
    this.U = this.db.collection('users'); this.C = this.db.collection('configs'); this.E = this.db.collection('entries'); this.B = this.db.collection('bonus'); this.M = this.db.collection('missoes'); this.K = this.db.collection('comentarios'); this.X = this.db.collection('ixc'); this.P = this.db.collection('premios'); this.N = this.db.collection('niveis_mes'); this.A = this.db.collection('acessos'); this.D = this.db.collection('dias_excluidos'); this.T = this.db.collection('tipos_bonus');
    await this.U.createIndex({ usuario: 1 }, { unique: true });
    await this.E.createIndex({ data: 1 });
    await this.E.createIndex({ userId: 1, data: 1 });
    await this.B.createIndex({ userId: 1, data: 1 });
    await this.X.createIndex({ data: 1, userId: 1 });   // base do IXC: lida por dia e por pessoa
    await this.K.createIndex({ userId: 1 });
    await this.K.createIndex({ criadoEm: -1 });
  }
  async close() { if (this.client) await this.client.close(); }

  async userByUsuario(usuario) { return this.U.findOne({ usuario }, SEM_ID); }
  async userById(id) { return this.U.findOne({ _id: id }, SEM_ID); }
  async deleteUser(id) { await this.U.deleteOne({ _id: id }); }
  async listUsers() { return this.U.find({}, SEM_ID).toArray(); }
  async saveUser(u) {
    try { await salvar(this.U, u.id, u); }
    catch (e) { if (duplicado(e)) throw Object.assign(new Error('usuario duplicado'), { duplicado: true }); throw e; }
  }

  async listConfigs() { return this.C.find({}, SEM_ID).sort({ from: 1 }).toArray(); }
  async deleteConfig(from) { await this.C.deleteOne({ _id: from }); }
  async saveConfig(c) { await salvar(this.C, c.from, c); }

  async listEntries(f) { return this.E.find(filtro(f), SEM_ID).toArray(); }
  async saveEntry(reg) { await salvar(this.E, chave(reg.data, reg.userId), reg); }
  async deleteEntry(data, userId) { await this.E.deleteOne({ _id: chave(data, userId) }); }

  async listBonus(f) { return this.B.find(filtro(f), SEM_ID).toArray(); }
  async saveBonus(b) { await salvar(this.B, b.id, b); }
  async deleteBonus(id) { await this.B.deleteOne({ _id: id }); }

  async listMissoes() { return this.M.find({}, SEM_ID).toArray(); }
  async saveMissao(m) { await salvar(this.M, m.id, m); }
  async deleteMissao(id) { await this.M.deleteOne({ _id: id }); }

  async listComentarios() { return this.K.find({}, SEM_ID).toArray(); }
  async saveComentario(c) { await salvar(this.K, c.id, c); }
  async deleteComentario(id) { await this.K.deleteOne({ _id: id }); }

  async listIxc(f) { return this.X.find(filtro(f), SEM_ID).toArray(); }
  async saveIxc(r) { await salvar(this.X, chave(r.data, r.userId), r); }
  async deleteIxc(data, userId) { await this.X.deleteOne({ _id: chave(data, userId) }); }

  async getAcessos(mes) { return this.A.findOne({ _id: mes }, SEM_ID); }
  async saveAcessos(x) { await salvar(this.A, x.mes, x); }
  async listNiveisMes() { return this.N.find({}, SEM_ID).toArray(); }
  async saveNiveisMes(x) { await salvar(this.N, x.mes, x); }

  async listTiposBonus() { return this.T.find({}, SEM_ID).toArray(); }
  async saveTipoBonus(t) { await salvar(this.T, t.id, t); }
  async deleteTipoBonus(id) { await this.T.deleteOne({ _id: id }); }

  async listDiasExcluidos() { return this.D.find({}, SEM_ID).toArray(); }
  async saveDiasExcluidos(x) { await salvar(this.D, x.mes, x); }

  async listPremios() { return this.P.find({}, SEM_ID).toArray(); }
  async savePremio(p) { await salvar(this.P, p.mes, p); }

  /* Remoções em lote: uma chamada por coleção (em vez de uma por registro). */
  async apagarDadosDoUsuario(userId) {
    const [l, b, , r] = await Promise.all([this.E, this.B, this.X, this.K].map(c => c.deleteMany({ userId })));
    return { lancamentos: l.deletedCount, bonus: b.deletedCount, recados: r.deletedCount };
  }
  async apagarDadosDeAtendentes(adminIds) {
    const [l, b, , r] = await Promise.all([this.E.deleteMany({}), this.B.deleteMany({}), this.X.deleteMany({}), this.K.deleteMany({ userId: { $nin: adminIds } })]);
    return { lancamentos: l.deletedCount, bonus: b.deletedCount, recados: r.deletedCount };
  }

  /** Só para testes: apaga tudo. Recusa bancos cujo nome não termine em "_teste". */
  async dropAll() {
    if (!/_teste$/.test(this.dbName)) throw new Error('dropAll só é permitido em bancos com nome terminando em "_teste".');
    await Promise.all([this.U.deleteMany({}), this.C.deleteMany({}), this.E.deleteMany({}), this.B.deleteMany({}), this.M.deleteMany({}), this.K.deleteMany({}), this.X.deleteMany({}), this.P.deleteMany({}), this.N.deleteMany({}), this.A.deleteMany({}), this.D.deleteMany({}), this.T.deleteMany({})]);
  }
}

module.exports = MongoDriver;
