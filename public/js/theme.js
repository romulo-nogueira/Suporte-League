/* Tema: toda abertura começa no modo claro; o botão alterna só durante a visita. */
(function () {
  'use strict';
  const root = document.documentElement;
  root.dataset.theme = 'light';

  window.addEventListener('DOMContentLoaded', () => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'theme-toggle';
    const pinta = () => {
      const escuro = root.dataset.theme === 'dark';
      btn.textContent = escuro ? '☀️' : '🌙';
      const txt = escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro';
      btn.title = txt; btn.setAttribute('aria-label', txt);
    };
    btn.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; pinta(); });
    pinta();
    document.body.append(btn);
  });
})();
