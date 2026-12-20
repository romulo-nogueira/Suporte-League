'use strict';
/* Quem está com a página aberta agora. Fica só em memória (nada de IP): cada aba manda um sinal a cada ~1 min e some da lista
 * depois de 2 min e meio sem sinal. Também decide quando vale gravar um acesso novo, para não gravar a cada sinal. */
const JANELA = 150000, GRAVA_A_CADA = 10 * 60000, MAX = 5000;

class Presenca {
  constructor() { this.abas = new Map(); this.vistos = new Set(); this.gravou = new Map(); this.diaVistos = ''; }
  /** cid = identificador da aba · uid = pessoa logada ou null · dia = 'YYYY-MM-DD'.
   *  Devolve { contar: é um acesso novo (aba/pessoa ainda não vista hoje), gravar: convém atualizar o último acesso }. */
  batida(cid, uid, dia, agora = Date.now()) {
    if (this.diaVistos !== dia || this.vistos.size > 4 * MAX) { this.vistos.clear(); this.diaVistos = dia; }
    if (this.abas.size > MAX) this._limpa(agora, true);
    this.abas.set(cid, { uid: uid || null, t: agora });
    const chave = cid + '|' + (uid || '');
    const contar = !this.vistos.has(chave);
    if (contar) this.vistos.add(chave);
    let gravar = contar;
    if (uid && !contar && agora - (this.gravou.get(uid) || 0) >= GRAVA_A_CADA) gravar = true;
    if (uid && gravar) this.gravou.set(uid, agora);
    if (Math.random() < .02) this._limpa(agora);
    return { contar, gravar };
  }
  _limpa(agora, forte) {
    for (const [k, v] of this.abas) if (agora - v.t > (forte ? JANELA : 10 * 60000)) this.abas.delete(k);
    if (this.gravou.size > MAX) this.gravou.clear();
  }
  /** Quem está online: pessoas logadas (a sinal mais recente de cada uma) e quantos visitantes sem login. */
  online(agora = Date.now()) {
    const pessoas = new Map(); let visitantes = 0;
    for (const v of this.abas.values()) {
      if (agora - v.t > JANELA) continue;
      if (!v.uid) { visitantes++; continue; }
      if (!pessoas.has(v.uid) || pessoas.get(v.uid) < v.t) pessoas.set(v.uid, v.t);
    }
    return { pessoas: [...pessoas].map(([id, t]) => ({ id, visto: Math.max(0, Math.round((agora - t) / 1000)) })), visitantes };
  }
  /** Último sinal de uma pessoa (ISO) ou ''. */
  ultimoSinal(uid) { let t = 0; for (const v of this.abas.values()) if (v.uid === uid && v.t > t) t = v.t; return t ? new Date(t).toISOString() : ''; }
}
module.exports = { Presenca, JANELA };
