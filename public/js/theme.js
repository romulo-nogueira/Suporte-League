/* Tema: a primeira visita sempre abre no modo claro. Depois que a pessoa troca pelo botão, a escolha fica guardada no
 * navegador (localStorage) e vale ao reabrir a página, ao mudar de tela (ranking, área individual) e entre abas abertas. */
(function () {
  'use strict';
  const CHAVE = 'suporte-league:tema';
  const root = document.documentElement;
  const ler = () => { try { return localStorage.getItem(CHAVE) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } };   // sem armazenamento (aba privada, bloqueio): claro
  const gravar = tema => { try { localStorage.setItem(CHAVE, tema); } catch (e) { /* sem armazenamento: vale só nesta visita */ } };
  root.dataset.theme = ler();   // roda no <head>, antes de desenhar a página: sem piscada de claro para escuro

  window.addEventListener('DOMContentLoaded', () => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'theme-toggle';
    const pinta = () => {
      const escuro = root.dataset.theme === 'dark';
      btn.textContent = escuro ? '☀️' : '🌙';
      const txt = escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro';
      btn.title = txt; btn.setAttribute('aria-label', txt);
    };
    btn.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; gravar(root.dataset.theme); pinta(); });
    // outra aba ou tela mudou o tema: acompanha
    window.addEventListener('storage', e => { if (e.key === CHAVE) { root.dataset.theme = ler(); pinta(); } });
    pinta();
    document.body.append(btn);
  });
})();
