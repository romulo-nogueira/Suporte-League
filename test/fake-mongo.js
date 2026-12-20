'use strict';
/* MongoDB falso, em memória, com só o que o driver usa. Serve para testar o código do driver sem um servidor. */
const get = (doc, k) => doc[k];
function casa(doc, filtro) {
  return Object.entries(filtro).every(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('$gte' in v && !(get(doc, k) >= v.$gte)) return false;
      if ('$lte' in v && !(get(doc, k) <= v.$lte)) return false;
      if ('$nin' in v && v.$nin.includes(get(doc, k))) return false;
      return true;
    }
    return get(doc, k) === v;
  });
}
const proj = (doc, opts) => { const d = { ...doc }; if (opts && opts.projection && opts.projection._id === 0) delete d._id; return d; };

class Colecao {
  constructor() { this.docs = new Map(); this.unicos = []; }
  async createIndex(chave, opts) { if (opts && opts.unique) this.unicos.push(Object.keys(chave)[0]); }
  _checaUnico(doc) {
    for (const k of this.unicos) for (const d of this.docs.values()) if (d._id !== doc._id && d[k] === doc[k]) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  }
  async findOne(f, o) { for (const d of this.docs.values()) if (casa(d, f)) return proj(d, o); return null; }
  find(f, o) {
    let r = [...this.docs.values()].filter(d => casa(d, f)).map(d => proj(d, o));
    const cur = { sort(s) { const [k, dir] = Object.entries(s)[0]; r.sort((a, b) => (a[k] < b[k] ? -dir : a[k] > b[k] ? dir : 0)); return cur; }, async toArray() { return r; } };
    return cur;
  }
  async replaceOne(f, doc, o) {
    const alvo = [...this.docs.values()].find(d => casa(d, f));
    if (!alvo && !(o && o.upsert)) return;
    const novo = { ...doc, _id: alvo ? alvo._id : doc._id };
    this._checaUnico(novo);
    this.docs.set(novo._id, novo);
  }
  async deleteOne(f) { for (const [k, d] of this.docs) if (casa(d, f)) { this.docs.delete(k); return; } }
  async deleteMany(f) { let n = 0; for (const [k, d] of this.docs) if (casa(d, f)) { this.docs.delete(k); n++; } return { deletedCount: n }; }
}

class FakeMongoClient {
  constructor() { this.cols = {}; }
  async connect() { /* ok */ }
  db() { return { collection: n => (this.cols[n] = this.cols[n] || new Colecao()) }; }
  async close() { /* ok */ }
}
module.exports = FakeMongoClient;
