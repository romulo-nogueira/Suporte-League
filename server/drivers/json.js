'use strict';
/* Driver em arquivo JSON (data/db.json): para desenvolvimento, demonstração e testes. Mesma interface do driver MongoDB. */
const fs = require('fs');
const path = require('path');

class JsonDriver {
  constructor(dir = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data')) {
    this.tipo = 'arquivo JSON';
    this.dir = dir; this.file = path.join(dir, 'db.json');
  }
  async init() {
    fs.mkdirSync(this.dir, { recursive: true });
    this.db = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { users: [], configs: [], entries: [], bonus: [] };
    if (!this.db.bonus) this.db.bonus = [];   // bancos criados antes dos bônus
    if (!this.db.missoes) this.db.missoes = [];   // ... e antes das missões extras
    if (!this.db.comentarios) this.db.comentarios = [];   // ... e do mural
    if (!this.db.acessos) this.db.acessos = [];   // acessos à plataforma, um documento por mês
    if (!this.db.niveisMes) this.db.niveisMes = [];   // ... e do ajuste dos níveis por mês
    if (!this.db.premios) this.db.premios = [];   // ... e da premiação mensal
    if (!this.db.diasExcluidos) this.db.diasExcluidos = [];   // ... e dos dias desconsiderados no ranking
    if (!this.db.tiposBonus) this.db.tiposBonus = [];   // ... e dos tipos de bônus/ônus criados pela supervisão
    if (!this.db.ixc) this.db.ixc = [];   // ... e da importação da base do IXC
    this._save();
  }
  _save() {
    const tmp = this.file + '.tmp';   // gravação atômica
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 1));
    fs.renameSync(tmp, this.file);
  }
  async close() { /* nada a fechar */ }

  async userByUsuario(usuario) { return this.db.users.find(u => u.usuario === usuario) || null; }
  async userById(id) { return this.db.users.find(u => u.id === id) || null; }
  async listUsers() { return [...this.db.users]; }
  async deleteUser(id) { this.db.users = this.db.users.filter(u => u.id !== id); this._save(); }
  /** Grava (cria ou substitui por id). Lança { duplicado: true } se o usuário (login) já pertence a outro id. */
  async saveUser(u) {
    if (this.db.users.some(x => x.usuario === u.usuario && x.id !== u.id)) throw Object.assign(new Error('usuario duplicado'), { duplicado: true });
    const i = this.db.users.findIndex(x => x.id === u.id);
    if (i >= 0) this.db.users[i] = u; else this.db.users.push(u);
    this._save();
  }

  async listConfigs() { return this.db.configs.map(c => ({ ...c })); }
  async deleteConfig(from) { this.db.configs = this.db.configs.filter(x => x.from !== from); this._save(); }
  async saveConfig(c) {
    const i = this.db.configs.findIndex(x => x.from === c.from);
    if (i >= 0) this.db.configs[i] = c; else this.db.configs.push(c);
    this.db.configs.sort((a, b) => a.from.localeCompare(b.from));
    this._save();
  }

  /** filtros opcionais: data (dia exato), desde / ate (YYYY-MM-DD, inclusivos), userId */
  async listEntries({ data, desde, ate, userId } = {}) {
    return this.db.entries.filter(e => (!data || e.data === data) && (!desde || e.data >= desde) && (!ate || e.data <= ate) && (!userId || e.userId === userId));
  }
  async saveEntry(reg) {
    const i = this.db.entries.findIndex(e => e.data === reg.data && e.userId === reg.userId);
    if (i >= 0) this.db.entries[i] = reg; else this.db.entries.push(reg);
    this._save();
  }
  async deleteEntry(data, userId) {
    const n = this.db.entries.length;
    this.db.entries = this.db.entries.filter(e => !(e.data === data && e.userId === userId));
    if (this.db.entries.length !== n) this._save();
  }
  /** Bônus manuais: { id, userId, data, pontos, tipo, motivo, criadoEm } */
  async listBonus({ desde, ate, userId } = {}) {
    return this.db.bonus.filter(b => (!desde || b.data >= desde) && (!ate || b.data <= ate) && (!userId || b.userId === userId));
  }
  async saveBonus(b) {
    const i = this.db.bonus.findIndex(x => x.id === b.id);
    if (i >= 0) this.db.bonus[i] = b; else this.db.bonus.push(b);
    this._save();
  }
  async deleteBonus(id) { this.db.bonus = this.db.bonus.filter(b => b.id !== id); this._save(); }

  /** Missões extras criadas pelo administrador: { id, titulo, descricao, bonus, inicio, fim, status, bonusIds, criadoEm } */
  async listMissoes() { return this.db.missoes.map(m => ({ ...m })); }
  async saveMissao(m) {
    const i = this.db.missoes.findIndex(x => x.id === m.id);
    if (i >= 0) this.db.missoes[i] = m; else this.db.missoes.push(m);
    this._save();
  }
  async deleteMissao(id) { this.db.missoes = this.db.missoes.filter(m => m.id !== id); this._save(); }

  /** Mural: { id, userId, texto, destaque, criadoEm } */
  async listComentarios() { return this.db.comentarios.map(c => ({ ...c })); }
  async saveComentario(c) {
    const i = this.db.comentarios.findIndex(x => x.id === c.id);
    if (i >= 0) this.db.comentarios[i] = c; else this.db.comentarios.push(c);
    this._save();
  }
  async deleteComentario(id) { this.db.comentarios = this.db.comentarios.filter(c => c.id !== id); this._save(); }

  /** Base do IXC importada (por dia e pessoa): { data, userId, registros, semOs, fcr, importadoEm }. Alimenta o formulário de lançamento. */
  async listIxc({ data, desde, ate, userId } = {}) {
    return this.db.ixc.filter(r => (!data || r.data === data) && (!desde || r.data >= desde) && (!ate || r.data <= ate) && (!userId || r.userId === userId)).map(r => ({ ...r }));
  }
  async saveIxc(r) {
    const i = this.db.ixc.findIndex(x => x.data === r.data && x.userId === r.userId);
    if (i >= 0) this.db.ixc[i] = r; else this.db.ixc.push(r);
    this._save();
  }
  async deleteIxc(data, userId) { this.db.ixc = this.db.ixc.filter(r => !(r.data === data && r.userId === userId)); this._save(); }

  /* Remoções em lote (uma gravação em disco só). */
  async apagarDadosDoUsuario(userId) {
    const antes = { l: this.db.entries.length, b: this.db.bonus.length, r: this.db.comentarios.length };
    this.db.entries = this.db.entries.filter(e => e.userId !== userId);
    this.db.bonus = this.db.bonus.filter(b => b.userId !== userId);
    this.db.ixc = this.db.ixc.filter(x => x.userId !== userId);
    this.db.comentarios = this.db.comentarios.filter(c => c.userId !== userId);
    this._save();
    return { lancamentos: antes.l - this.db.entries.length, bonus: antes.b - this.db.bonus.length, recados: antes.r - this.db.comentarios.length };
  }
  async apagarDadosDeAtendentes(adminIds) {
    const antes = { l: this.db.entries.length, b: this.db.bonus.length, r: this.db.comentarios.length };
    this.db.entries = []; this.db.bonus = []; this.db.ixc = [];
    this.db.comentarios = this.db.comentarios.filter(c => adminIds.includes(c.userId));
    this._save();
    return { lancamentos: antes.l, bonus: antes.b, recados: antes.r - this.db.comentarios.length };
  }

  /** Premiação: um documento por mês de vigência { mes, itens: [{ pos, icone, titulo, descricao }], atualizadoEm } */
  async listPremios() { return this.db.premios.map(p => ({ ...p })); }
  async savePremio(p) {
    const i = this.db.premios.findIndex(x => x.mes === p.mes);
    if (i >= 0) this.db.premios[i] = p; else this.db.premios.push(p);
    this._save();
  }

  /** Ajuste dos níveis por mês: { mes, dias (null = sem ajuste), base, atualizadoEm } */
  async getAcessos(mes) { const x = this.db.acessos.find(y => y.mes === mes); return x ? JSON.parse(JSON.stringify(x)) : null; }
  async saveAcessos(x) {
    const i = this.db.acessos.findIndex(y => y.mes === x.mes);
    if (i >= 0) this.db.acessos[i] = x; else this.db.acessos.push(x);
    this._save();
  }
  async listNiveisMes() { return this.db.niveisMes.map(x => ({ ...x })); }
  async saveNiveisMes(x) {
    const i = this.db.niveisMes.findIndex(y => y.mes === x.mes);
    if (i >= 0) this.db.niveisMes[i] = x; else this.db.niveisMes.push(x);
    this._save();
  }

  /** Dias que não contam no ranking: um documento por mês { mes, dias: ['YYYY-MM-DD'], atualizadoEm }. */
  async listDiasExcluidos() { return this.db.diasExcluidos.map(x => ({ ...x })); }
  async saveDiasExcluidos(x) {
    const i = this.db.diasExcluidos.findIndex(y => y.mes === x.mes);
    if (i >= 0) this.db.diasExcluidos[i] = x; else this.db.diasExcluidos.push(x);
    this._save();
  }

  /** Tipos de bônus/ônus criados pela supervisão: { id, nome, natureza: 'bonus' | 'onus', pontos (valor sugerido), criadoEm } */
  async listTiposBonus() { return this.db.tiposBonus.map(x => ({ ...x })); }
  async saveTipoBonus(t) {
    const i = this.db.tiposBonus.findIndex(x => x.id === t.id);
    if (i >= 0) this.db.tiposBonus[i] = t; else this.db.tiposBonus.push(t);
    this._save();
  }
  async deleteTipoBonus(id) { this.db.tiposBonus = this.db.tiposBonus.filter(x => x.id !== id); this._save(); }

  async dropAll() { this.db = { users: [], configs: [], entries: [], bonus: [], missoes: [], comentarios: [], ixc: [], premios: [], niveisMes: [], acessos: [], diasExcluidos: [], tiposBonus: [] }; this._save(); }
}

module.exports = JsonDriver;
