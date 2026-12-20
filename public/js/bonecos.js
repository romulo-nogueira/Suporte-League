/* Avatares em forma de boneco, em estilo "3D de vinil": personagens desenhados em SVG com degradês, luz vinda de cima,
 * sombras e brilhos (sem imagens externas e sem emojis). Usado pelo servidor (lista de ids válidos) e pelo navegador
 * (desenho). Cada boneco cabe num quadrado 100×100 e aparece sobre o círculo colorido que a pessoa escolhe.
 * Os ids dos degradês são fixos por personagem (iguais em todas as cópias na página), então repetir o mesmo boneco é seguro. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bonecos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- cores ---------- */
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (h, t, a) => { const c = rgb(h), d = rgb(t); return '#' + c.map((v, i) => Math.round(v + (d[i] - v) * a).toString(16).padStart(2, '0')).join(''); };
  const lt = (h, a) => mix(h, '#ffffff', a), dk = (h, a) => mix(h, '#000000', a);

  /* ---------- peças de cabelo (usam o degradê do cabelo do personagem: url(#@hr)) ---------- */
  const HAIR = {
    curto: '<path d="M29.500 41C28 25 38 17 50 17s22 8 20.500 24q-4-10-20.500-10T29.500 41z" fill="url(#@hr)"/><path d="M38 22q8-5 17-2" stroke="#fff" stroke-width="2.200" fill="none" stroke-linecap="round" opacity=".4"/>',
    topete: '<path d="M28.500 42C25 24 36 13 52 13c12 0 20 9 19 29q-4-11-19-11c-9 0-17 3-23.500 11z" fill="url(#@hr)"/><path d="M38 18q9-5 19-2" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round" opacity=".45"/>',
    franja: '<path d="M28.500 46C26 26 36 16 50 16s24 10 21.500 30C67 36 60 32 50 31 40 32 33 36 28.500 46z" fill="url(#@hr)"/><path d="M36 22q8-6 18-4" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round" opacity=".45"/>',
    longoAtras: '<path d="M24 46C21 22 34 12 50 12s29 10 26 34c0 12 2 22 6 30l-14 2c-4-6-4-14-4-24H36c0 10 0 18-4 24l-14-2c4-8 6-18 6-30z" fill="url(#@hr)"/>',
    afro: '<circle cx="50" cy="30" r="27" fill="url(#@hr)"/>',
    pontas: '<path d="M28 42l-3-14 9 6 2-14 9 8 5-14 5 14 9-8 2 14 9-6-3 14q-6-12-22-12T28 42z" fill="url(#@hr)"/>',
    maria: '<circle cx="24" cy="38" r="9" fill="url(#@hr)"/><circle cx="76" cy="38" r="9" fill="url(#@hr)"/>',
    coque: '<circle cx="50" cy="11" r="8" fill="url(#@hr)"/>'
  };
  const PELE = '#FFD3AE';

  /* ---------- gerador ---------- */
  /* o: { bg não usado aqui (a cor vem de quem usa o boneco) · pele, cabelo, corpo, acc, iris, labio, sobr ·
   *      a = atrás do corpo · c = no corpo · f = na frente do rosto · cabeca = cabeça própria (robô, alien) · olhos / boca = próprios } */
  function montar(id, o) {
    const p = 'b' + id + '-', pele = o.pele || PELE, cabelo = o.cabelo || '#5a3a22', corpo = o.corpo || '#3b6fe0', acc = o.acc || '#ffd34d', iris = o.iris || '#5a3a22', labio = o.labio || '#9c4a4a';
    const sub = s => String(s || '').replace(/@/g, p);
    const defs = `<defs>
<radialGradient id="@sk" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="${lt(pele, .35)}"/><stop offset=".5" stop-color="${pele}"/><stop offset="1" stop-color="${dk(pele, .28)}"/></radialGradient>
<linearGradient id="@bd" x1="0" x2="1"><stop offset="0" stop-color="${dk(corpo, .35)}"/><stop offset=".35" stop-color="${lt(corpo, .18)}"/><stop offset=".7" stop-color="${corpo}"/><stop offset="1" stop-color="${dk(corpo, .4)}"/></linearGradient>
<linearGradient id="@hr" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="${lt(cabelo, .4)}"/><stop offset=".45" stop-color="${cabelo}"/><stop offset="1" stop-color="${dk(cabelo, .4)}"/></linearGradient>
<radialGradient id="@ey" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${lt(iris, .35)}"/><stop offset="1" stop-color="${dk(iris, .35)}"/></radialGradient>
<radialGradient id="@bl"><stop offset="0" stop-color="#ff7d8a" stop-opacity=".55"/><stop offset="1" stop-color="#ff7d8a" stop-opacity="0"/></radialGradient>
<linearGradient id="@ac" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lt(acc, .5)}"/><stop offset=".5" stop-color="${acc}"/><stop offset="1" stop-color="${dk(acc, .4)}"/></linearGradient>
<linearGradient id="@mt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fb"/><stop offset=".5" stop-color="#b4bfd0"/><stop offset="1" stop-color="#6b778a"/></linearGradient>
<linearGradient id="@gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6f6ff" stop-opacity=".75"/><stop offset=".5" stop-color="#8fd0ff" stop-opacity=".22"/><stop offset="1" stop-color="#5aa8ff" stop-opacity=".12"/></linearGradient>
<filter id="@sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2.200" stdDeviation="2.200" flood-color="#000" flood-opacity=".38"/></filter></defs>`;
    const olho = x => `<g class="pisca"><ellipse cx="${x}" cy="48" rx="4.600" ry="5.600" fill="#fff"/><ellipse cx="${x}" cy="48.600" rx="3.300" ry="4.200" fill="url(#@ey)"/><ellipse cx="${x}" cy="48.800" rx="1.700" ry="2.200" fill="#1b1410"/><circle cx="${x - 1.3}" cy="46.600" r="1.350" fill="#fff"/><circle cx="${x + 1.2}" cy="50.400" r=".6" fill="#fff" opacity=".8"/></g>`;
    const sobr = o.sobr || dk(cabelo, .2);
    const rosto = o.rosto === false ? '' : `<ellipse cx="33" cy="55" rx="5.500" ry="3.600" fill="url(#@bl)"/><ellipse cx="67" cy="55" rx="5.500" ry="3.600" fill="url(#@bl)"/>${o.olhos || olho(40.5) + olho(59.5)}
<path d="M35 41.200q5-3 10-.6M55 40.600q5-2.400 10 .6" stroke="${sobr}" stroke-width="2.200" fill="none" stroke-linecap="round"/>
<path d="M50 49.500q-2.600 6.200 .6 7.200" stroke="${dk(pele, .22)}" stroke-width="1.600" fill="none" stroke-linecap="round" opacity=".7"/>${o.boca || `<path d="M42.500 60.500q7.500 6.200 15 0" fill="#fff" stroke="${labio}" stroke-width="1.600" stroke-linejoin="round"/><path d="M42.500 60.500q7.500 3.200 15 0" fill="${labio}" opacity=".18"/>`}`;
    const corpoSvg = `<path d="M10 104C10 78 28 68 50 68s40 10 40 36z" fill="url(#@bd)"/><path d="M50 68c-10 0-18 2-24 5 6 6 14 9 24 9s18-3 24-9c-6-3-14-5-24-5z" fill="#000" opacity=".12"/>${o.c || ''}`;
    const pescoco = o.pescoco === false ? '' : `<path d="M42 58h16v13c0 4-4 7-8 7s-8-3-8-7z" fill="url(#@sk)"/><path d="M42 66q8 5 16 0v-6H42z" fill="#000" opacity=".16"/>`;
    const cabeca = o.cabeca || `<ellipse cx="29.600" cy="49" rx="3.400" ry="5" fill="url(#@sk)"/><ellipse cx="70.400" cy="49" rx="3.400" ry="5" fill="url(#@sk)"/><ellipse cx="50" cy="45" rx="21" ry="23.500" fill="url(#@sk)"/><ellipse cx="50" cy="66" rx="14" ry="4" fill="#000" opacity=".1"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false">${sub(defs)}<ellipse cx="50" cy="97" rx="34" ry="5" fill="#000" opacity=".22"/><g filter="url(#${p}sh)">${sub(o.a)}${sub(corpoSvg)}${sub(pescoco)}${sub(cabeca)}${sub(rosto)}${sub(o.f)}</g></svg>`;
  }
  const H = k => HAIR[k];
  const estrela = (cx, cy, r, cor) => { const q = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, m = i % 2 ? r * 0.45 : r; q.push((cx + m * Math.cos(a)).toFixed(1) + ' ' + (cy + m * Math.sin(a)).toFixed(1)); } return `<polygon points="${q.join(' ')}" fill="${cor}"/>`; };
  const OLHOS_X = `<g class="pisca"><ellipse cx="40.500" cy="48.500" rx="6.500" ry="8" fill="#0d1a12"/><ellipse cx="59.500" cy="48.500" rx="6.500" ry="8" fill="#0d1a12"/><ellipse cx="38.500" cy="45.500" rx="2" ry="2.600" fill="#fff" opacity=".85"/><ellipse cx="57.500" cy="45.500" rx="2" ry="2.600" fill="#fff" opacity=".85"/></g>`;
  const SORRISO_FINO = '<path d="M43 60q7 4.500 14 0" stroke="#2a2a35" stroke-width="1.800" fill="none" stroke-linecap="round"/>';
  const OCULOS = (cor, lente) => `<g><rect x="30" y="42" width="17" height="13" rx="5" fill="${lente || '#1b2233'}" stroke="${cor}" stroke-width="2"/><rect x="53" y="42" width="17" height="13" rx="5" fill="${lente || '#1b2233'}" stroke="${cor}" stroke-width="2"/><path d="M47 47h6" stroke="${cor}" stroke-width="2"/><path d="M33 44q4-2 8-1" stroke="#fff" stroke-width="1.600" fill="none" stroke-linecap="round" opacity=".55"/><path d="M56 44q4-2 8-1" stroke="#fff" stroke-width="1.600" fill="none" stroke-linecap="round" opacity=".55"/></g>`;
  const HEADSET = (cor) => `<path d="M27 50V40a23 23 0 0 1 46 0v10" stroke="url(#@ac)" stroke-width="4.500" fill="none" stroke-linecap="round"/><rect x="22" y="42" width="9" height="16" rx="4.500" fill="url(#@ac)"/><rect x="69" y="42" width="9" height="16" rx="4.500" fill="url(#@ac)"/><rect x="24" y="45" width="3" height="9" rx="1.500" fill="#fff" opacity=".55"/><path d="M26 58q2 10 14 6" stroke="#cfd6e6" stroke-width="2.200" fill="none" stroke-linecap="round"/><circle cx="41" cy="64" r="3" fill="url(#@ac)"/>`;
  const COROA = '<path d="M30 28l5-15 8 9 7-14 7 14 8-9 5 15q-20 6-40 0z" fill="url(#@ac)" stroke="#a6761a" stroke-width=".9" stroke-linejoin="round"/><path d="M30 28q20 6 40 0v3q-20 6-40 0z" fill="#000" opacity=".16"/><circle cx="50" cy="22" r="2.600" fill="#ff4d6d"/><circle cx="36" cy="22" r="1.800" fill="#4dd2ff"/><circle cx="64" cy="22" r="1.800" fill="#4dd2ff"/>';
  const BARBA = '<path d="M30 50c0 14 8 24 20 24s20-10 20-24c-4 8-8 10-20 10S34 58 30 50z" fill="url(#@hr)"/>';

  /** id → { nome, o } (o = especificação do desenho) */
  const BONECOS = {
    astronauta: { nome: 'Astronauta', o: { corpo: '#e8eef7', cabelo: '#6b4426', acc: '#e5484d',
      c: '<rect x="38" y="72" width="24" height="8" rx="4" fill="#e5484d"/><circle cx="26" cy="86" r="4" fill="#3b6fe0"/><rect x="68" y="82" width="10" height="5" rx="2" fill="#e5484d"/>',
      f: H('curto') + '<circle cx="50" cy="45" r="29" fill="url(#@gl)" stroke="#dfe8f3" stroke-width="5"/><circle cx="50" cy="45" r="31.800" fill="none" stroke="#9bb0cc" stroke-width="1.200" opacity=".6"/><path d="M27 33a26 26 0 0 1 15-12" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/><path d="M71 56a26 26 0 0 1-7 9" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round" opacity=".5"/>' } },
    ninja: { nome: 'Ninja', o: { corpo: '#242a3d', cabelo: '#1c1c26', acc: '#c8d3e6', iris: '#2b2b2b', boca: '',
      c: '<path d="M30 78l20 12 20-12" stroke="#e5484d" stroke-width="3" fill="none"/><circle cx="50" cy="88" r="3" fill="#c8d3e6"/>',
      f: '<path d="M28.500 40C26 22 36 16 50 16s24 6 21.500 24q-21.500-7-43 0z" fill="url(#@hr)"/><path d="M29.500 38q20.500-8 41 0v8q-20.500-7-41 0z" fill="#e5484d"/><path d="M29.500 38q20.500-8 41 0v2.600q-20.500-7-41 0z" fill="#fff" opacity=".25"/><rect x="43" y="36.500" width="14" height="8" rx="2.200" fill="url(#@ac)" stroke="#7b8aa5" stroke-width=".8"/><path d="M70 40q10 2 14 10-8-3-13 0zM70 42q8 8 6 16-5-8-8-10z" fill="#c13439"/><path d="M29.500 52h41v7q-4 12-20.500 12T29.500 59z" fill="#242a3d"/><path d="M29.500 52h41v3H29.500z" fill="#000" opacity=".25"/>' } },
    robo: { nome: 'Robô', o: { corpo: '#8fa0b8', rosto: false, pescoco: false,
      a: '<path d="M50 14V6" stroke="#8a97ab" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="5" r="3.800" fill="#ff5a5f"/><circle cx="49" cy="4" r="1.200" fill="#fff" opacity=".8"/>',
      c: '<rect x="40" y="70" width="20" height="14" rx="3" fill="#2a3346"/><circle cx="46" cy="77" r="2.200" fill="#4dd2ff"/><circle cx="54" cy="77" r="2.200" fill="#ffd34d"/>',
      cabeca: '<rect x="42" y="60" width="16" height="10" fill="#6b778a"/><rect x="26" y="24" width="48" height="40" rx="12" fill="url(#@mt)"/><rect x="21" y="38" width="6" height="14" rx="3" fill="#6b778a"/><rect x="73" y="38" width="6" height="14" rx="3" fill="#6b778a"/><rect x="31" y="34" width="38" height="20" rx="8" fill="#17202e"/><rect x="31" y="34" width="38" height="8" rx="4" fill="#fff" opacity=".08"/>',
      f: '<g class="pisca"><circle cx="41" cy="44" r="5" fill="#4dd2ff"/><circle cx="59" cy="44" r="5" fill="#4dd2ff"/><circle cx="39.500" cy="42.500" r="1.600" fill="#fff"/><circle cx="57.500" cy="42.500" r="1.600" fill="#fff"/></g><path d="M40 59h20" stroke="#17202e" stroke-width="2.600" stroke-linecap="round" stroke-dasharray="3 2.400"/><path d="M30 29q8-5 20-5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>' } },
    mago: { nome: 'Mago', o: { corpo: '#3a58c9', cabelo: '#f1f3f8', sobr: '#d8dce8', acc: '#ffd34d', iris: '#2b6cb0',
      c: '<path d="M32 74l18 14 18-14" stroke="url(#@ac)" stroke-width="3" fill="none"/><circle cx="50" cy="88" r="2.600" fill="url(#@ac)"/>',
      f: '<path d="M30 38C30 20 40 8 55 4c-6 8-6 14-4 20 8-6 16-6 20 14q-20-8-41 0z" fill="#5a3fc4"/><ellipse cx="50" cy="39" rx="30" ry="6" fill="#4a30ac"/><ellipse cx="50" cy="37" rx="30" ry="5" fill="#6b4fe0"/><rect x="38" y="32" width="24" height="5" rx="1" fill="url(#@ac)"/>' + estrela(46, 18, 4, '#ffd34d') + BARBA.replace(/#@hr/, '#@hr') + '<path d="M44 59q6 3 12 0" stroke="#fff" stroke-width="1.200" fill="none" opacity=".25"/>' } },
    cavaleiro: { nome: 'Cavaleiro', o: { corpo: '#9fb0c6', cabelo: '#5a3a22', acc: '#ffd34d', iris: '#3a6ea8',
      a: '<path d="M50 4c10 0 18 8 20 20l-10-6c-2-6-6-10-10-14z" fill="#e5484d"/>',
      c: '<path d="M26 74l24 8 24-8" stroke="#6b778a" stroke-width="2" fill="none"/><path d="M50 78v22" stroke="#6b778a" stroke-width="2"/><circle cx="50" cy="80" r="2.600" fill="url(#@ac)"/>',
      f: '<path d="M28 46C26 22 36 12 50 12s24 10 22 34l-5-4v-9q-17-8-34 0v9z" fill="url(#@mt)"/><path d="M33 22q10-8 24-4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><path d="M48 12h4v26h-4z" fill="#8795ab"/><path d="M28 46l5-4v14l-5-8zM72 46l-5-4v14l5-8z" fill="#8795ab"/><circle cx="50" cy="13" r="3.200" fill="#e5484d"/>' } },
    pirata: { nome: 'Pirata', o: { corpo: '#f2f2f2', cabelo: '#2a1c14', acc: '#ffd34d', iris: '#2a2a2a',
      c: '<path d="M10 90h80M10 98h80" stroke="#2a4ea8" stroke-width="5" opacity=".9"/><path d="M42 70l8 14 8-14" fill="#e5484d"/>',
      f: '<path d="M28 38c0-14 10-22 22-22s22 8 22 22q-22-8-44 0z" fill="#e5484d"/><path d="M28 38q22-8 44 0v3q-22-8-44 0z" fill="#000" opacity=".18"/><circle cx="40" cy="26" r="2" fill="#fff" opacity=".7"/><circle cx="58" cy="22" r="2" fill="#fff" opacity=".7"/><circle cx="50" cy="30" r="1.600" fill="#fff" opacity=".7"/><path d="M71 38q10 0 12 10-8-4-12-4z" fill="#c13439"/>' +
        '<ellipse cx="59.500" cy="48.500" rx="6.500" ry="6" fill="#1b1b24"/><path d="M33 40l34 14" stroke="#1b1b24" stroke-width="1.600"/><circle cx="29" cy="56" r="3" fill="none" stroke="url(#@ac)" stroke-width="1.800"/><path d="M36 64q14 8 28 0" stroke="#2a1c14" stroke-width="1.600" fill="none" opacity=".5"/>' } },
    viking: { nome: 'Viking', o: { corpo: '#8a5a3a', cabelo: '#d9822b', acc: '#dbe3ee', iris: '#3a6ea8',
      c: '<path d="M14 80q18 8 36 4 18 4 36-4l4 10q-20 10-40 6-20 4-40-6z" fill="#f4efe6"/><path d="M14 80q18 8 36 4 18 4 36-4" stroke="#d9d0c0" stroke-width="2" fill="none"/>',
      a: '<path d="M26 38c-6-4-12-12-10-24 6 6 12 8 16 14zM74 38c6-4 12-12 10-24-6 6-12 8-16 14z" fill="#f4efe6" stroke="#cfc6b6" stroke-width="1"/>',
      f: '<path d="M30 50c0 14 8 26 20 26s20-12 20-26c-4 8-8 10-20 10S34 58 30 50z" fill="url(#@hr)"/><path d="M46 70v12M54 70v12" stroke="url(#@hr)" stroke-width="4" stroke-linecap="round"/><path d="M27 38C27 20 37 12 50 12s23 8 23 26q-23-9-46 0z" fill="url(#@mt)"/><path d="M33 20q10-7 22-3" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><rect x="27" y="34" width="46" height="5" fill="#8795ab"/><path d="M48 12h4v22h-4z" fill="#8795ab"/><path d="M42 61q8 4 16 0" stroke="#fff" stroke-width="1.400" fill="none" opacity=".3"/>' } },
    alien: { nome: 'Alien', o: { pele: '#8EE08A', corpo: '#c7d0de', cabelo: '#3d8f4a', rosto: false,
      a: '<path d="M38 28L30 10M62 28l8-18" stroke="#5fb868" stroke-width="2.400" stroke-linecap="round"/><circle cx="29" cy="9" r="3.600" fill="#ffd34d"/><circle cx="71" cy="9" r="3.600" fill="#ffd34d"/>',
      c: '<path d="M40 74l10 8 10-8" stroke="#8fa0b8" stroke-width="2.400" fill="none"/><circle cx="50" cy="88" r="3" fill="#4dd2ff"/>',
      cabeca: '<ellipse cx="50" cy="44" rx="23" ry="26" fill="url(#@sk)"/><path d="M36 30q8-6 16-5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".45"/>',
      f: '<ellipse cx="39" cy="46" rx="7.500" ry="10" fill="#0d1a12" transform="rotate(14 39 46)"/><ellipse cx="61" cy="46" rx="7.500" ry="10" fill="#0d1a12" transform="rotate(-14 61 46)"/><ellipse cx="36.500" cy="42" rx="2.200" ry="3" fill="#fff" opacity=".85"/><ellipse cx="58.500" cy="42" rx="2.200" ry="3" fill="#fff" opacity=".85"/><path d="M45 62q5 3 10 0" stroke="#2f7a3a" stroke-width="1.800" fill="none" stroke-linecap="round"/><circle cx="48" cy="55" r=".9" fill="#2f7a3a"/><circle cx="52" cy="55" r=".9" fill="#2f7a3a"/>' } },
    heroi: { nome: 'Herói', o: { corpo: '#2a62d6', cabelo: '#2a1c14', acc: '#ffd34d', boca: SORRISO_FINO.replace('#2a2a35', '#8a3a3a'),
      a: '<path d="M22 68C14 82 12 94 10 104h80c-2-10-4-22-12-36z" fill="#e5484d"/><path d="M22 68C14 82 12 94 10 104h14c2-12 4-24 8-34z" fill="#000" opacity=".2"/>',
      c: '<circle cx="50" cy="86" r="8" fill="url(#@ac)"/><path d="M50 80l2 4 4 .6-3 3 .8 4.200L50 89.800 46.200 92l.8-4.200-3-3 4-.6z" fill="#e5484d"/>',
      f: H('topete') + '<path d="M28 45q22-10 44 0v6q-6 6-14 3l-8-3-8 3q-8 3-14-3z" fill="#2a62d6" stroke="#1b3f8f" stroke-width="1"/><ellipse cx="40.500" cy="48" rx="4.800" ry="3.800" fill="#fff"/><ellipse cx="59.500" cy="48" rx="4.800" ry="3.800" fill="#fff"/><circle cx="41" cy="48.200" r="2" fill="#1b1410"/><circle cx="59" cy="48.200" r="2" fill="#1b1410"/>' } },
    piloto: { nome: 'Piloto', o: { corpo: '#a6692f', cabelo: '#4a2f1d', acc: '#ffd34d',
      c: '<path d="M30 72q20 10 40 0v8q-20 10-40 0z" fill="#f4efe6"/><path d="M34 90h8M58 90h8" stroke="url(#@ac)" stroke-width="3" stroke-linecap="round"/><path d="M26 76l8 24M74 76l-8 24" stroke="#7a4a1d" stroke-width="2"/>',
      f: '<path d="M27 48C25 24 36 12 50 12s25 12 23 36l-4-6v-8q-19-8-38 0v8z" fill="#8a5428"/><path d="M33 22q10-8 22-4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".4"/><rect x="27" y="30" width="46" height="5" fill="#6d3f1b"/><path d="M26 46q-6 6-4 14 4-4 8-6zM74 46q6 6 4 14-4-4-8-6z" fill="#8a5428"/>' +
        '<g><circle cx="38" cy="34" r="8.500" fill="#cfe9ff" fill-opacity=".45" stroke="url(#@ac)" stroke-width="3"/><circle cx="62" cy="34" r="8.500" fill="#cfe9ff" fill-opacity=".45" stroke="url(#@ac)" stroke-width="3"/><path d="M46 34h8" stroke="url(#@ac)" stroke-width="3"/><path d="M33 31q3-3 7-2" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round"/></g>' } },
    rockstar: { nome: 'Rockstar', o: { corpo: '#1d1d28', cabelo: '#e04a9b', acc: '#c8d3e6', labio: '#7a2f3a',
      c: '<path d="M30 72l-6 28M70 72l6 28" stroke="#3a3a4a" stroke-width="5"/><circle cx="34" cy="84" r="1.800" fill="#c8d3e6"/><circle cx="66" cy="84" r="1.800" fill="#c8d3e6"/><circle cx="36" cy="92" r="1.800" fill="#c8d3e6"/><circle cx="64" cy="92" r="1.800" fill="#c8d3e6"/>',
      f: H('pontas') + OCULOS('#c8d3e6', '#14141c') + '<path d="M44 62q6 3 12 0" stroke="#fff" stroke-width="1.200" fill="none" opacity=".3"/>' } },
    lutador: { nome: 'Lutador', o: { corpo: '#e5762b', cabelo: '#1c1c26', acc: '#e5484d', pele: '#e8b98d',
      c: '<path d="M30 72q20 8 40 0l4 28H26z" fill="#e5762b"/><path d="M36 72q14 10 28 0" stroke="#fff" stroke-width="2.200" fill="none" opacity=".5"/>',
      f: H('curto') + '<path d="M28.500 38q21.500-8 43 0v6q-21.500-8-43 0z" fill="#e5484d"/><path d="M28.500 38q21.500-8 43 0v2q-21.500-8-43 0z" fill="#fff" opacity=".25"/><path d="M71 40q10 2 14 10-8-3-13 0z" fill="#c13439"/><path d="M34 41l8 3M66 41l-8 3" stroke="#1c1c26" stroke-width="3" stroke-linecap="round"/><path d="M38 66q12 6 24 0" stroke="#1c1c26" stroke-width="1.400" fill="none" opacity=".35"/>' } },
    rei: { nome: 'Rei', o: { corpo: '#c0392b', cabelo: '#7a4a24', acc: '#ffd34d', iris: '#3a6ea8',
      c: '<path d="M14 78q18 10 36 6 18 4 36-6l6 22H8z" fill="#f4efe6"/><circle cx="26" cy="88" r="1.800" fill="#2a1c14"/><circle cx="38" cy="92" r="1.800" fill="#2a1c14"/><circle cx="62" cy="92" r="1.800" fill="#2a1c14"/><circle cx="74" cy="88" r="1.800" fill="#2a1c14"/><path d="M40 72l10 10 10-10" stroke="url(#@ac)" stroke-width="3" fill="none"/>',
      f: '<path d="M30 52c0 12 8 22 20 22s20-10 20-22c-4 6-8 8-20 8s-16-2-20-8z" fill="url(#@hr)"/><path d="M42 62q8 4 16 0" fill="#fff" stroke="#9c4a4a" stroke-width="1.400"/>' + COROA } },
    dj: { nome: 'DJ', o: { corpo: '#7a35c9', cabelo: '#1c1c26', acc: '#4dd2ff', pele: '#c98a5e',
      c: '<path d="M38 72l-2 16M62 72l2 16" stroke="#e8e0ff" stroke-width="2.400" stroke-linecap="round"/><path d="M34 94h32" stroke="#a974ea" stroke-width="3"/>',
      f: H('curto') + '<path d="M27 50V38a23 23 0 0 1 46 0v12" stroke="#2a2a38" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="20" y="40" width="12" height="20" rx="6" fill="#2a2a38"/><rect x="68" y="40" width="12" height="20" rx="6" fill="#2a2a38"/><rect x="22.500" y="43" width="7" height="14" rx="3.500" fill="url(#@ac)"/><rect x="70.500" y="43" width="7" height="14" rx="3.500" fill="url(#@ac)"/><rect x="23" y="44" width="2" height="6" rx="1" fill="#fff" opacity=".7"/>' + OCULOS('#4dd2ff', '#14141c').replace(/<g>/, '<g opacity=".95">') } },
    gamer: { nome: 'Gamer', o: { corpo: '#2fa36b', cabelo: '#2a2a3a', acc: '#4dd2ff', iris: '#2b6cb0',
      c: '<path d="M42 74q8 7 16 0" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round"/><circle cx="42" cy="82" r="2" fill="#fff"/><circle cx="58" cy="82" r="2" fill="#fff"/>',
      f: H('topete') + HEADSET() } },
    elfo: { nome: 'Elfo', o: { corpo: '#2f8a3f', cabelo: '#e9c46a', acc: '#ffd34d', iris: '#2f7a52',
      c: '<path d="M36 72l14 10 14-10" stroke="#8a5a2a" stroke-width="3" fill="none"/><circle cx="50" cy="84" r="3" fill="url(#@ac)"/>',
      a: '<path d="M26 40L8 28l20 4zM74 40l18-12-20 4z" fill="url(#@sk)"/>',
      f: '<path d="M26 44l-12-8 14 0zM74 44l12-8-14 0z" fill="url(#@sk)"/>' + H('franja') + '<path d="M26 36C26 18 38 8 56 8c-2 8 6 10 14 14-6 4-8 8-8 14q-18-8-36 0z" fill="#2f8a3f"/><path d="M56 8c14-2 22 6 30 14-8-2-14 0-18 2z" fill="#256f33"/><path d="M26 36q18-8 36 0v4q-18-8-36 0z" fill="#1d5a29"/><path d="M32 22q8-8 20-10" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round" opacity=".35"/>' } },
    princesa: { nome: 'Princesa', o: { corpo: '#f06fb0', cabelo: '#f0c75a', acc: '#ffd34d', iris: '#3a8fd0', labio: '#d24a72', sobr: '#c79a35',
      a: H('longoAtras'), c: '<path d="M30 72q20 12 40 0" stroke="#fff" stroke-width="3" fill="none" opacity=".7"/><circle cx="50" cy="84" r="3.600" fill="url(#@ac)"/><circle cx="50" cy="84" r="1.600" fill="#5ad1ff"/>',
      f: H('franja') + '<path d="M36 24l4-8 5 5 5-9 5 9 5-5 4 8q-14 4-28 0z" fill="url(#@ac)" stroke="#a6761a" stroke-width=".8" stroke-linejoin="round"/><circle cx="50" cy="19" r="2" fill="#ff4d6d"/>' } },
    rainha: { nome: 'Rainha', o: { corpo: '#7a35c9', cabelo: '#4a2a1e', acc: '#ffd34d', iris: '#2f7a52', labio: '#d6405a',
      a: H('longoAtras'), c: '<path d="M34 72q16 14 32 0" stroke="url(#@ac)" stroke-width="3" fill="none"/><circle cx="50" cy="85" r="4" fill="url(#@ac)"/><circle cx="50" cy="85" r="1.800" fill="#ff4d6d"/>',
      f: H('franja') + COROA } },
    fada: { nome: 'Fada', o: { corpo: '#34c58d', cabelo: '#ff9ad0', acc: '#fff3a8', iris: '#7a4ad8', labio: '#e0557a',
      a: '<path d="M46 74C28 70 8 56 6 36c14-4 34 4 44 28z" fill="#b8f0ff" fill-opacity=".6" stroke="#fff" stroke-width="1.400"/><path d="M54 74c18-4 38-18 40-38-14-4-34 4-44 28z" fill="#b8f0ff" fill-opacity=".6" stroke="#fff" stroke-width="1.400"/><path d="M12 40q14 0 28 22M88 40q-14 0-28 22" stroke="#fff" stroke-width="1" fill="none" opacity=".7"/>',
      c: '<path d="M32 72q18 10 36 0" stroke="#fff" stroke-width="2.400" fill="none" opacity=".6"/>',
      f: H('franja') + H('coque') + '<circle cx="50" cy="11" r="3" fill="#fff3a8"/>' + estrela(24, 22, 4.200, '#fff3a8') + estrela(78, 30, 3.200, '#fff3a8') + estrela(18, 56, 2.600, '#fff') } },
    sereia: { nome: 'Sereia', o: { corpo: '#27b5b0', cabelo: '#1fb6c9', acc: '#f7d8e8', iris: '#2b6cb0', labio: '#e0557a',
      a: H('longoAtras'),
      c: '<path d="M34 74q16 4 32 0v6q-16 6-32 0z" fill="#ff8fb8"/><path d="M50 74v10" stroke="#d65f8d" stroke-width="2"/><path d="M34 80q16 6 32 0" stroke="#fff" stroke-width="2" stroke-dasharray="1 4" stroke-linecap="round" fill="none"/><circle cx="50" cy="89" r="3" fill="#fff"/>',
      f: H('franja') + estrela(66, 24, 5, '#ff8fb8') + '<circle cx="66" cy="24" r="1.400" fill="#fff"/>' } },
    bruxa: { nome: 'Bruxa', o: { pele: '#BFE3A2', corpo: '#4a2a8a', cabelo: '#1c1c26', acc: '#ffd34d', iris: '#c9a21a', labio: '#6a2a7a',
      a: H('longoAtras'), c: '<path d="M36 72l14 10 14-10" stroke="#8a5ad8" stroke-width="3" fill="none"/><circle cx="50" cy="86" r="2.600" fill="url(#@ac)"/>',
      f: H('franja') + '<ellipse cx="50" cy="31" rx="34" ry="6.500" fill="#2f1a5a"/><ellipse cx="50" cy="29.500" rx="34" ry="5.500" fill="#4a2a8a"/><path d="M34 29C36 18 44 10 56 2c-2 10 2 18 10 27q-16 4-32 0z" fill="#4a2a8a"/><path d="M34 29q16 4 32 0v4q-16 4-32 0z" fill="#ffd34d" opacity=".95"/><rect x="46" y="27" width="8" height="8" rx="1" fill="none" stroke="#a6761a" stroke-width="1.600"/><path d="M40 12q4-6 10-9" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".3"/>' } },
    guerreira: { nome: 'Guerreira', o: { pele: '#c98a5e', corpo: '#b9772f', cabelo: '#3a1f14', acc: '#ffd34d', iris: '#2a2a2a',
      a: '<path d="M50 4c-8 2-14 8-16 18l6-4c2-6 6-10 10-14zM50 4c8 2 14 8 16 18l-6-4c-2-6-6-10-10-14z" fill="#e5484d"/>',
      c: '<path d="M26 76l24 8 24-8" stroke="url(#@ac)" stroke-width="3" fill="none"/><circle cx="50" cy="82" r="3.400" fill="url(#@ac)"/>',
      f: H('franja') + '<path d="M28 34C28 20 38 12 50 12s22 8 22 22q-22-8-44 0z" fill="url(#@ac)"/><path d="M28 34q22-8 44 0v3q-22-8-44 0z" fill="#000" opacity=".2"/><path d="M36 20q8-6 18-5" stroke="#fff" stroke-width="2.600" fill="none" stroke-linecap="round" opacity=".6"/><path d="M26 44q-6-4-8-12 8 2 10 8zM74 44q6-4 8-12-8 2-10 8z" fill="url(#@ac)"/><path d="M46 36l4 6 4-6z" fill="#e5484d"/><path d="M28 56q-6 14 0 24M72 56q6 14 0 24" stroke="#3a1f14" stroke-width="6" stroke-linecap="round" fill="none"/>' } },
    superheroina: { nome: 'Heroína', o: { corpo: '#e5484d', cabelo: '#2a1c14', acc: '#ffd34d', labio: '#c13a5a',
      a: H('longoAtras') + '<path d="M22 68C14 82 12 94 10 104h80c-2-10-4-22-12-36z" fill="#2a62d6"/><path d="M22 68C14 82 12 94 10 104h14c2-12 4-24 8-34z" fill="#000" opacity=".2"/>',
      c: '<path d="M30 76l20 8 20-8" stroke="url(#@ac)" stroke-width="3" fill="none"/>' + estrela(50, 88, 7, '#ffd34d'),
      f: H('franja') + '<path d="M28 44q22-10 44 0v7q-6 6-14 3l-8-3-8 3q-8 3-14-3z" fill="#2a62d6" stroke="#1b3f8f" stroke-width="1"/><ellipse cx="40.500" cy="48" rx="4.800" ry="3.800" fill="#fff"/><ellipse cx="59.500" cy="48" rx="4.800" ry="3.800" fill="#fff"/><circle cx="41" cy="48.200" r="2" fill="#1b1410"/><circle cx="59" cy="48.200" r="2" fill="#1b1410"/>' + estrela(50, 22, 5, '#ffd34d') } },
    cientista: { nome: 'Cientista', o: { corpo: '#f7f9fc', cabelo: '#b4532a', acc: '#4dd2ff', iris: '#3a6ea8', labio: '#c74a5a',
      a: H('longoAtras'),
      c: '<path d="M38 72l12 18 12-18" fill="#dfe6f0"/><path d="M38 72l12 18 12-18" stroke="#b9c4d4" stroke-width="1.400" fill="none"/><rect x="62" y="82" width="8" height="12" rx="2" fill="#bff0ff" stroke="#8ab6cc"/><rect x="62" y="86" width="8" height="8" rx="1" fill="#4dd2ff" opacity=".8"/>',
      f: H('franja') + H('coque') + '<g><circle cx="40.500" cy="48.500" r="9" fill="#cfe9ff" fill-opacity=".3" stroke="#2a2a38" stroke-width="2.200"/><circle cx="59.500" cy="48.500" r="9" fill="#cfe9ff" fill-opacity=".3" stroke="#2a2a38" stroke-width="2.200"/><path d="M49.500 47.500h1" stroke="#2a2a38" stroke-width="2.200"/><path d="M34 44q3-3 7-3" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round"/></g>' } },
    popstar: { nome: 'Pop star', o: { corpo: '#9b5de5', cabelo: '#f062c0', acc: '#ffd34d', iris: '#7a4ad8', labio: '#e0407a',
      a: '<path d="M22 42q-8 18 0 34M78 42q8 18 0 34" stroke="url(#@hr)" stroke-width="9" stroke-linecap="round" fill="none"/>' + H('maria'),
      c: '<path d="M30 76l20 6 20-6" stroke="url(#@ac)" stroke-width="2.400" fill="none"/><circle cx="38" cy="90" r="1.400" fill="#fff"/><circle cx="50" cy="94" r="1.400" fill="#fff"/><circle cx="62" cy="90" r="1.400" fill="#fff"/>',
      f: H('franja') + estrela(28, 26, 4.600, '#ffd34d') + estrela(74, 22, 3.600, '#fff') + estrela(82, 44, 3, '#ffd34d') } },
    gamergirl: { nome: 'Gamer Girl', o: { corpo: '#f0629f', cabelo: '#8d6bff', acc: '#ff8fc7', labio: '#d24a72', iris: '#3a6ea8',
      a: H('longoAtras'),
      c: '<path d="M42 74q8 7 16 0" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round"/><circle cx="42" cy="82" r="2" fill="#fff"/><circle cx="58" cy="82" r="2" fill="#fff"/>',
      f: H('franja') + HEADSET() } }
  };
  const LISTA = Object.keys(BONECOS);
  const ehBoneco = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(BONECOS, id);
  const nomeDe = id => (ehBoneco(id) ? BONECOS[id].nome : '');
  const cache = {};
  /** Marcação SVG (texto) de um boneco; vazio se o id não existe. */
  const svg = id => (ehBoneco(id) ? (cache[id] || (cache[id] = montar(id, BONECOS[id].o))) : '');
  /** Elemento SVG pronto para inserir na página (navegador). Sem innerHTML: o texto passa por um parser de XML. */
  function elemento(id) {
    const doc = new DOMParser().parseFromString(svg(id), 'image/svg+xml');
    return document.importNode(doc.documentElement, true);
  }
  return { LISTA, BONECOS, ehBoneco, nomeDe, svg, elemento };
});
