/* Avatares em forma de boneco (personagens desenhados em SVG, sem imagens externas e sem emojis).
 * Usado pelo servidor (lista de ids válidos) e pelo navegador (desenho). Cada boneco cabe num quadrado 64×64 e aparece sobre
 * o círculo colorido que a pessoa escolhe. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bonecos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PELE = '#F2C9A0', ESC = '#2A2A35';
  /* peças comuns */
  const corpo = (cor, extra = '') => `<path d="M6 66c0-15 11-22 26-22s26 7 26 22z" fill="${cor}"/>${extra}`;
  const cabeca = (pele = PELE) => `<rect x="27" y="40" width="10" height="8" rx="3" fill="${pele}"/><circle cx="32" cy="30" r="14" fill="${pele}"/>`;
  const olhos = (cor = ESC, y = 30) => `<circle cx="26.5" cy="${y}" r="1.9" fill="${cor}"/><circle cx="37.5" cy="${y}" r="1.9" fill="${cor}"/>`;
  const sorriso = (y = 36, cor = ESC) => `<path d="M27 ${y}q5 4.5 10 0" stroke="${cor}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
  const rosto = (y = 30) => olhos(ESC, y) + sorriso(y + 6) + `<circle cx="22.5" cy="${y + 4}" r="2.2" fill="#F08A8A" opacity=".45"/><circle cx="41.5" cy="${y + 4}" r="2.2" fill="#F08A8A" opacity=".45"/>`;

  /** id → { nome, desenho } */
  const BONECOS = {
    astronauta: { nome: 'Astronauta', d: corpo('#E9EEF5', '<rect x="26" y="52" width="12" height="6" rx="2" fill="#E5484D"/>') + cabeca() + rosto() +
      '<circle cx="32" cy="30" r="19" fill="#9FD3FF" opacity=".28" stroke="#DCE4EE" stroke-width="3.5"/><path d="M20 22a15 15 0 0 1 9-7" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".8"/>' },
    ninja: { nome: 'Ninja', d: corpo('#2B2B3A', '<path d="M26 48l6 8 6-8" fill="#E5484D"/>') + '<circle cx="32" cy="30" r="14.5" fill="#2B2B3A"/><rect x="18.5" y="25" width="27" height="10" rx="5" fill="#F2C9A0"/>' +
      '<ellipse cx="26.5" cy="30" rx="2.6" ry="2" fill="#fff"/><ellipse cx="37.5" cy="30" rx="2.6" ry="2" fill="#fff"/><circle cx="27" cy="30" r="1.2" fill="#222"/><circle cx="37" cy="30" r="1.2" fill="#222"/>' +
      '<rect x="17.5" y="21" width="29" height="4" fill="#E5484D"/><path d="M46 22l9 -3-3 7z" fill="#E5484D"/><path d="M46 24l8 4-9 0z" fill="#C93A3F"/>' },
    robo: { nome: 'Robô', d: corpo('#8FA3B8', '<rect x="24" y="52" width="16" height="7" rx="2" fill="#5E7288"/><circle cx="32" cy="55.5" r="1.6" fill="#7CF0FF"/>') +
      '<rect x="31" y="9" width="2" height="8" fill="#5E7288"/><circle cx="32" cy="8" r="3" fill="#E5484D"/><rect x="29" y="40" width="6" height="5" fill="#5E7288"/><rect x="17" y="16" width="30" height="26" rx="7" fill="#C3CFDB"/>' +
      '<rect x="14" y="24" width="4" height="10" rx="2" fill="#5E7288"/><rect x="46" y="24" width="4" height="10" rx="2" fill="#5E7288"/><rect x="22" y="23" width="8" height="8" rx="2" fill="#0E2A3A"/><rect x="34" y="23" width="8" height="8" rx="2" fill="#0E2A3A"/>' +
      '<rect x="24" y="25" width="4" height="4" fill="#7CF0FF"/><rect x="36" y="25" width="4" height="4" fill="#7CF0FF"/><rect x="24" y="35" width="16" height="3.5" rx="1.5" fill="#5E7288"/><path d="M27 35v3.5M32 35v3.5M37 35v3.5" stroke="#C3CFDB" stroke-width="1"/>' },
    mago: { nome: 'Mago', d: corpo('#5B3FA0', '<circle cx="32" cy="56" r="2" fill="#F5C518"/>') + cabeca() + '<path d="M22 36q10 22 20 0q-10 6 -20 0z" fill="#EFEFF4"/>' + olhos() + sorriso(35) +
      '<ellipse cx="32" cy="22" rx="21" ry="4.5" fill="#4A3190"/><path d="M32 -2l13 23H19z" fill="#6D4BC2"/><rect x="19" y="18" width="26" height="4" fill="#F5C518"/><circle cx="30" cy="9" r="1.6" fill="#F5C518"/><circle cx="35" cy="14" r="1.2" fill="#fff"/>' },
    cavaleiro: { nome: 'Cavaleiro', d: corpo('#9AA7B5', '<path d="M18 50l14 8 14-8" stroke="#6F7B88" stroke-width="2" fill="none"/>') + '<path d="M32 4q4 -3 6 2l-4 8z" fill="#E5484D"/><rect x="27" y="40" width="10" height="8" fill="#7E8996"/>' +
      '<path d="M17 32a15 16 0 0 1 30 0v6q0 7-15 7t-15-7z" fill="#B6C1CD"/><rect x="21" y="27" width="22" height="5" rx="2" fill="#2A2F36"/><path d="M32 16v29" stroke="#8E9AA7" stroke-width="2"/><path d="M26 38h12" stroke="#8E9AA7" stroke-width="2"/>' },
    pirata: { nome: 'Pirata', d: corpo('#B33A3A', '<path d="M10 56h44M12 62h40" stroke="#fff" stroke-width="3" opacity=".7"/>') + cabeca('#E9B98C') + olhos(ESC, 31).replace('<circle cx="26.5"', '<circle cx="26.5" opacity="0"') + '<circle cx="37.5" cy="31" r="1.9" fill="#222"/>' +
      '<path d="M27 37q5 4 10 0" stroke="#222" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M21 26l11 7" stroke="#222" stroke-width="1.6"/><ellipse cx="25.5" cy="31" rx="4.2" ry="3.6" fill="#1B1B22"/>' +
      '<path d="M17 25q0-13 15-13t15 13q-15-5-30 0z" fill="#D93A3A"/><path d="M45 22l8 6-3 4-6-5z" fill="#D93A3A"/><circle cx="46" cy="38" r="2.4" fill="none" stroke="#F5C518" stroke-width="1.6"/>' },
    viking: { nome: 'Viking', d: corpo('#7A4B2A', '<rect x="12" y="54" width="40" height="4" fill="#5C3720"/>') + cabeca() + '<path d="M19 33q13 22 26 0q-3 6-13 6t-13-6z" fill="#D9822B"/>' + olhos() + sorriso(36) +
      '<path d="M17 27a15 13 0 0 1 30 0z" fill="#9AA3AD"/><rect x="17" y="25" width="30" height="3.5" fill="#6E7782"/><path d="M17 24q-8 -2 -7-12q5 5 9 8z" fill="#F4EBD0"/><path d="M47 24q8 -2 7-12q-5 5-9 8z" fill="#F4EBD0"/>' },
    alien: { nome: 'Alien', d: corpo('#3C7A5A') + '<rect x="28" y="40" width="8" height="8" fill="#6BC46B"/><ellipse cx="32" cy="29" rx="16" ry="17" fill="#7ED67E"/><ellipse cx="25" cy="30" rx="5.2" ry="7" fill="#12221A" transform="rotate(18 25 30)"/><ellipse cx="39" cy="30" rx="5.2" ry="7" fill="#12221A" transform="rotate(-18 39 30)"/>' +
      '<circle cx="23.5" cy="27.5" r="1.4" fill="#fff"/><circle cx="37.5" cy="27.5" r="1.4" fill="#fff"/><path d="M29 38q3 2 6 0" stroke="#2F6B2F" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M24 14l-4-8M40 14l4-8" stroke="#6BC46B" stroke-width="2"/><circle cx="19.5" cy="5.5" r="2.4" fill="#F5C518"/><circle cx="44.5" cy="5.5" r="2.4" fill="#F5C518"/>' },
    heroi: { nome: 'Herói', d: '<path d="M6 66l8-26q18 -6 36 0l8 26z" fill="#2F6FDE"/>' + corpo('#D94141', '<circle cx="32" cy="54" r="5" fill="#F5C518"/><path d="M29.5 54h5M32 51.5v5" stroke="#D94141" stroke-width="1.6"/>') + cabeca() + sorriso(36) +
      '<path d="M17 27q15 -8 30 0v7q-6 3-9 -1q-6 -2-12 0q-3 4-9 1z" fill="#2F6FDE"/><ellipse cx="26.5" cy="30" rx="3.2" ry="2.4" fill="#fff"/><ellipse cx="37.5" cy="30" rx="3.2" ry="2.4" fill="#fff"/><circle cx="26.5" cy="30" r="1.2" fill="#222"/><circle cx="37.5" cy="30" r="1.2" fill="#222"/><path d="M18 20q14 -11 28 0q-14 -5 -28 0z" fill="#3B2A20"/>' },
    piloto: { nome: 'Piloto', d: corpo('#8A5A33', '<path d="M22 46l10 9 10-9" fill="#F4EBD0"/>') + cabeca() + rosto(31) + '<path d="M16 29a16 16 0 0 1 32 0q-16 -6 -32 0z" fill="#7A4B2A"/><path d="M15 29q0 12 4 14M49 29q0 12 -4 14" stroke="#7A4B2A" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<rect x="18" y="20" width="28" height="7" rx="3.5" fill="#3A3F4A"/><circle cx="25.5" cy="23.5" r="4.2" fill="#F5C518" stroke="#2A2F36" stroke-width="1.6"/><circle cx="38.5" cy="23.5" r="4.2" fill="#F5C518" stroke="#2A2F36" stroke-width="1.6"/>' },
    rockstar: { nome: 'Rockstar', d: corpo('#22222B', '<path d="M32 49l-5 7 5 2 5-2z" fill="#E5484D"/><path d="M22 52l4 8M42 52l-4 8" stroke="#555" stroke-width="2"/>') + cabeca() + sorriso(37) +
      '<path d="M16 28L12 10l9 8 3-12 7 11 4-13 5 12 8-8-3 18q-16 -6 -32 0z" fill="#2A2A35"/><rect x="19" y="27" width="11" height="7" rx="3" fill="#111"/><rect x="34" y="27" width="11" height="7" rx="3" fill="#111"/><rect x="29" y="29" width="6" height="2" fill="#111"/><path d="M21 29l5 0" stroke="#7CF0FF" stroke-width="1.2" opacity=".7"/>' },
    lutador: { nome: 'Lutador', d: corpo('#E5484D', '<path d="M6 66c0-6 3-10 8-13M58 66c0-6-3-10-8-13" stroke="#fff" stroke-width="3" fill="none"/>') + cabeca() + '<path d="M22 27l7 3M42 27l-7 3" stroke="#222" stroke-width="2.4" stroke-linecap="round"/>' + olhos(ESC, 31) + '<path d="M27 38q5 -3 10 0" stroke="#222" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
      '<rect x="17.5" y="20" width="29" height="5" rx="2.5" fill="#fff"/><path d="M46 22l9 -3-1 8z" fill="#fff"/><path d="M46 23l8 7-9 -1z" fill="#E6E6EE"/><path d="M17 20q15 -13 30 0q-15 -6 -30 0z" fill="#1F1F28"/>' },
    rei: { nome: 'Rei', d: corpo('#7B2D8E', '<path d="M10 54q22 10 44 0v6q-22 10-44 0z" fill="#F4F0F7"/><circle cx="18" cy="57" r="1.2" fill="#222"/><circle cx="32" cy="61" r="1.2" fill="#222"/><circle cx="46" cy="57" r="1.2" fill="#222"/>') + cabeca() + '<path d="M19 34q13 20 26 0q-2 5-13 5t-13-5z" fill="#7A4B2A"/>' + olhos() + sorriso(35, '#fff') +
      '<path d="M18 21l3-13 7 8 4-10 4 10 7-8 3 13z" fill="#F5C518"/><rect x="18" y="19" width="28" height="5" rx="1" fill="#E0A800"/><circle cx="26" cy="21.5" r="1.4" fill="#E5484D"/><circle cx="32" cy="21.5" r="1.4" fill="#2F6FDE"/><circle cx="38" cy="21.5" r="1.4" fill="#E5484D"/>' },
    dj: { nome: 'DJ', d: corpo('#1B8A8A', '<path d="M24 50l8 6 8-6" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>') + cabeca('#C98F5F') + olhos() + '<path d="M26 35q6 7 12 0z" fill="#fff"/><path d="M26 35h12" stroke="#222" stroke-width="1.4"/>' +
      '<path d="M16 20q16 -16 32 0q-16 -6 -32 0z" fill="#1F1F28"/><path d="M15 31V26a17 17 0 0 1 34 0v5" stroke="#2A2A35" stroke-width="3.5" fill="none"/><rect x="11" y="28" width="7" height="12" rx="3.5" fill="#E5484D"/><rect x="46" y="28" width="7" height="12" rx="3.5" fill="#E5484D"/>' },
    gamer: { nome: 'Gamer', d: corpo('#3B3B58', '<rect x="22" y="52" width="20" height="8" rx="4" fill="#1F1F2E"/><path d="M26 56h4M28 54v4" stroke="#7CF0FF" stroke-width="1.5"/><circle cx="37" cy="55" r="1.2" fill="#E5484D"/><circle cx="39.5" cy="57" r="1.2" fill="#30A46C"/>') + cabeca() + rosto() +
      '<path d="M17 26q2 -14 15 -14t15 14q-15 -8 -30 0z" fill="#5C3720"/><path d="M15 31V27a17 17 0 0 1 34 0v4" stroke="#7CF0FF" stroke-width="3" fill="none"/><rect x="11" y="28" width="7" height="11" rx="3.5" fill="#2A2A3A"/><rect x="46" y="28" width="7" height="11" rx="3.5" fill="#2A2A3A"/><path d="M14 38q0 7 10 9" stroke="#2A2A3A" stroke-width="2" fill="none"/><circle cx="25" cy="47" r="2.2" fill="#7CF0FF"/>' },
    elfo: { nome: 'Elfo', d: corpo('#2F7D4F', '<path d="M22 48l10 6 10-6" fill="#F5C518" opacity=".9"/>') + '<path d="M17.5 31l-9 -5 7 11z" fill="#F2C9A0"/><path d="M46.5 31l9 -5-7 11z" fill="#F2C9A0"/>' + cabeca() + rosto() +
      '<path d="M17 25q2-12 15-12t15 12q-15-7-30 0z" fill="#E0A82E"/><path d="M20 20q4-16 20-18q-4 6-3 16z" fill="#3E9A5F"/><path d="M40 2q8 -2 10 4-6-1-10-4z" fill="#3E9A5F"/>' }
  };
  const LISTA = Object.keys(BONECOS);
  const ehBoneco = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(BONECOS, id);
  const nomeDe = id => (ehBoneco(id) ? BONECOS[id].nome : '');
  /** Marcação SVG (texto) de um boneco; vazio se o id não existe. */
  const svg = id => (ehBoneco(id) ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false">${BONECOS[id].d}</svg>` : '');
  /** Elemento SVG pronto para inserir na página (navegador). Sem innerHTML: o texto passa por um parser de XML. */
  function elemento(id) {
    const doc = new DOMParser().parseFromString(svg(id), 'image/svg+xml');
    return document.importNode(doc.documentElement, true);
  }
  return { LISTA, BONECOS, ehBoneco, nomeDe, svg, elemento };
});
