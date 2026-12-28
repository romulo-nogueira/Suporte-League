/* Simulador do guia de pontuação: usa as mesmas regras do sistema (scoring.js, metas padrão). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('sim'), out = $('sim-out');
  const nf = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NOMES = { csat: 'CSAT', fcr: 'FCR', qual: 'Qualidade de registro', tma: 'TMA' };

  function linha(rot, val) {
    const d = document.createElement('div'); d.className = 'g-lin';
    const a = document.createElement('span'); a.textContent = rot;
    const b = document.createElement('b'); b.textContent = val;
    d.append(a, b); return d;
  }

  function calcula() {
    const notas = {};
    for (const i of form.querySelectorAll('[data-n]')) notas[i.dataset.n] = Math.max(0, Number(i.value) || 0);
    const tma = (Number($('s-min').value) || 0) * 60 + (Number($('s-seg').value) || 0);
    const r = Scoring.calcular(Scoring.CONFIG_PADRAO, { tmaSeg: tma, notas, fcr: Number($('s-fcr').value), atend: 100, registros: Number($('s-qual').value) });
    if (!r) { out.replaceChildren(linha('Preencha o TMA, o FCR e a qualidade de registro.', '')); return; }
    const I = Scoring.CONFIG_PADRAO.indicadores, itens = [];
    for (const k of Scoring.INDICADORES) itens.push(linha(`${NOMES[k]} (peso ${I[k].peso}%)`, r.pontos[k] == null ? 'sem avaliações' : nf(r.pontos[k]) + ' pts'));
    const total = document.createElement('div'); total.className = 'g-total';
    total.textContent = `Nota do dia: ${nf(r.total)} pontos` + (r.total >= 100 ? ' · meta batida 🎯' : ' · abaixo da meta');
    const extra = [];
    if (r.trava) extra.push(linha('Trava de CSAT', 'CSAT abaixo de 4,0: o TMA valeu metade'));
    if (r.semCsat) extra.push(linha('Sem avaliações', 'o peso do CSAT foi dividido entre os outros'));
    out.replaceChildren(...itens, ...extra, total);
  }
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('input', calcula);
  calcula();
})();
