'use strict';
/* Reconhecimento do time: bônus manuais, missões extras e mural de recados. Métodos acrescentados ao Store (usam this.d, this.userById…). */
const crypto = require('crypto');
const { hoje } = require('./datas.js');
const COMENTARIO_MAX = 140, COMENTARIO_POR_DIA = 5;

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Tipos que sempre existem (não podem ser editados nem apagados). O elogio de cliente também libera a conquista 💬. */
const TIPOS_FIXOS = [
  { id: 'elogio', nome: 'Elogio de cliente', natureza: 'bonus', pontos: 10, fixo: true },
  { id: 'outro', nome: 'Outro bônus', natureza: 'bonus', pontos: 5, fixo: true },
  { id: 'erro_operacional', nome: 'Erro operacional', natureza: 'onus', pontos: 5, fixo: true }
];

class Reconhecimento {
  /* ----- bônus e ônus manuais -----
   * Bônus (reconhecimento) soma pontos; ônus (penalização por erro operacional) tira pontos. Os dois entram nos pontos do mês, no nível e no ranking.
   * Cada lançamento guarda os pontos com sinal (ônus = negativo), o tipo e o nome do tipo (para continuar legível se o tipo for apagado). */
  listarBonus(filtro) { return this.d.listBonus(filtro); }

  /** Tipos disponíveis: os 3 fixos do sistema + os criados pela supervisão. `pontos` é só o valor sugerido no formulário. */
  async listarTiposBonus() {
    const custom = (await this.d.listTiposBonus()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return [...TIPOS_FIXOS, ...custom.map(t => ({ ...t, fixo: false }))];
  }
  async salvarTipoBonus(id, d) {
    const nome = String(d.nome || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (nome.length < 2) return { erro: 'Dê um nome ao tipo (mínimo 2 letras).' };
    const natureza = d.natureza === 'onus' ? 'onus' : 'bonus';
    const pontos = Math.round(Number(d.pontos) * 10) / 10;
    if (!(pontos > 0 && pontos <= 100)) return { erro: 'Os pontos sugeridos devem ficar entre 0,1 e 100.' };
    const todos = await this.listarTiposBonus();
    if (id && TIPOS_FIXOS.some(t => t.id === id)) return { erro: 'Os tipos padrão do sistema não podem ser alterados.' };
    const atual = id ? todos.find(t => t.id === id) : null;
    if (id && !atual) return { erro: 'Tipo não encontrado.' };
    if (todos.some(t => t.id !== id && t.nome.toLowerCase() === nome.toLowerCase())) return { erro: 'Já existe um tipo com esse nome.' };
    if (todos.filter(t => !t.fixo).length >= 40 && !atual) return { erro: 'Limite de 40 tipos criados.' };
    const t = { id: atual ? atual.id : crypto.randomUUID(), nome, natureza, pontos, criadoEm: atual ? atual.criadoEm : new Date().toISOString() };
    await this.d.saveTipoBonus(t);
    return { tipo: { ...t, fixo: false } };
  }
  async excluirTipoBonus(id) {
    if (TIPOS_FIXOS.some(t => t.id === id)) return { erro: 'Os tipos padrão do sistema não podem ser excluídos.' };
    if (!(await this.d.listTiposBonus()).some(t => t.id === id)) return { erro: 'Tipo não encontrado.' };
    await this.d.deleteTipoBonus(id);   // os lançamentos já feitos com esse tipo continuam (guardam o nome)
    return { ok: true };
  }

  async concederBonus(d) {
    const data = String(d.data || '');
    if (!DATA_RE.test(data)) return { erro: 'Data inválida.' };
    const u = await this.userById(String(d.userId || ''));
    if (!u || u.papel !== 'atendente') return { erro: 'Atendente não encontrado.' };
    const tipo = (await this.listarTiposBonus()).find(t => t.id === String(d.tipo || 'outro'));
    if (!tipo) return { erro: 'Tipo de bônus/ônus inválido.' };
    const valor = Number(d.pontos);   // sempre informado como número positivo; o ônus é gravado negativo
    if (!(valor > 0 && valor <= 100)) return { erro: `Os pontos do ${tipo.natureza === 'onus' ? 'ônus' : 'bônus'} devem ficar entre 0,1 e 100.` };
    const motivo = String(d.motivo || '').trim().slice(0, 120) || (tipo.id === 'outro' ? 'Bônus' : tipo.nome);
    const pontos = Math.round(valor * 10) / 10 * (tipo.natureza === 'onus' ? -1 : 1);
    const b = { id: crypto.randomUUID(), userId: u.id, data, pontos, tipo: tipo.id, tipoNome: tipo.nome, natureza: tipo.natureza, motivo, criadoEm: new Date().toISOString() };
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
