/* Leitura da base exportada do IXC (CSV): conta, por colaborador e por dia, os registros e quantos não viraram OS.
 * Roda no navegador (o arquivo não sobe inteiro: só os totais) e nos testes. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IXC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** CSV com aspas e vírgula/ponto e vírgula como separador → linhas de campos. */
  function parseCsv(texto) {
    texto = String(texto).replace(/^\ufeff/, '');
    const sep = (texto.split('\n', 1)[0].match(/;/g) || []).length > (texto.split('\n', 1)[0].match(/,/g) || []).length ? ';' : ',';
    const out = []; let linha = [], campo = '', aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
      else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; linha.push(campo); campo = ''; if (linha.some(x => x !== '')) out.push(linha); linha = []; }
      else campo += c;
    }
    if (campo !== '' || linha.length) { linha.push(campo); if (linha.some(x => x !== '')) out.push(linha); }
    return out;
  }

  const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  /** "01/12/26 - 06:15:28" ou "01/12/2026" → "2026-12-01" (ou '' se não for data). */
  function dataIso(txt) {
    const m = String(txt || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (!m) return '';
    const a = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }

  /** Conta por colaborador e dia. Colunas usadas: COLABORADOR, DATA DE ABERTURA e VIROU OS?.
   *  → { linhas: [{ nome, data, total, semOs }], total, semColaborador } */
  function agregar(csv) {
    const L = Array.isArray(csv) ? csv : parseCsv(csv);
    if (!L.length) return { erro: 'Arquivo vazio.' };
    const cab = L[0].map(sem), col = n => cab.indexOf(n);
    const iNome = col('colaborador'), iData = col('data de abertura'), iOs = cab.findIndex(c => c.startsWith('virou os'));
    if (iNome < 0 || iData < 0 || iOs < 0) return { erro: 'Não encontrei as colunas COLABORADOR, DATA DE ABERTURA e VIROU OS? na primeira linha.' };
    const mapa = new Map(); let semColaborador = 0, total = 0;
    for (const r of L.slice(1)) {
      const nome = String(r[iNome] || '').replace(/\s+/g, ' ').trim(), data = dataIso(r[iData]);
      if (!data) continue;
      total++;
      if (!nome) { semColaborador++; continue; }
      const k = nome + '|' + data;
      const o = mapa.get(k) || { nome, data, total: 0, semOs: 0 };
      o.total++; if (sem(r[iOs]) !== 'sim') o.semOs++;
      mapa.set(k, o);
    }
    return { linhas: [...mapa.values()].sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR')), total, semColaborador };
  }

  /** Sugere o atendente de cada nome do IXC: vínculo já salvo → nome igual → primeiro e último nome iguais (se for único). */
  function sugerir(nomesIxc, atendentes) {
    const out = {};
    for (const n of nomesIxc) {
      const k = sem(n), partes = k.split(' ');
      let u = atendentes.find(a => a.nomeIxc && sem(a.nomeIxc) === k) || atendentes.find(a => sem(a.nome) === k);
      if (!u && partes.length > 1) {
        const cand = atendentes.filter(a => { const p = sem(a.nome).split(' '); return p.length > 1 && p[0] === partes[0] && p[p.length - 1] === partes[partes.length - 1]; });
        if (cand.length === 1) u = cand[0];
      }
      if (!u && partes.length > 1) {   // todas as palavras do nome cadastrado aparecem no nome do IXC (ex.: "Fábio Aragão" ↔ "Fábio Sinézio Aragão Santos")
        const cand = atendentes.filter(a => { const p = sem(a.nome).split(' ').filter(x => x.length > 1); return p.length > 1 && p.every(x => partes.includes(x)); });
        if (cand.length === 1) u = cand[0];
      }
      out[n] = u ? u.id : '';
    }
    return out;
  }

  return { parseCsv, agregar, sugerir, dataIso, sem };
});
