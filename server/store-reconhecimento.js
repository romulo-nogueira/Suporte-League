'use strict';
/* Reconhecimento do time: bônus manuais, missões extras e mural de recados. Métodos acrescentados ao Store (usam this.d, this.userById…). */
const crypto = require('crypto');
const { hoje } = require('./datas.js');
const COMENTARIO_MAX = 140, COMENTARIO_POR_DIA = 5;

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

class Reconhecimento {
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

module.exports = { Reconhecimento };
