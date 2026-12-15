/* Tema claro/escuro.
 *  · A primeira visita (sem escolha guardada) é sempre clara.
 *  · A escolha vale na conta: quem entra vê o tema que escolheu, em qualquer aparelho ou navegador.
 *  · Também fica guardada no navegador (localStorage), para valer na tela de login e no ranking aberto sem login,
 *    e para a página já abrir no tema certo, sem piscar. */
(function () {
  'use strict';
  const CHAVE = 'suporte-league:tema';
  const root = document.documentElement;
  const valido = t => (t === 'dark' || t === 'light' ? t : '');
  const ler = () => { try { return valido(localStorage.getItem(CHAVE)); } catch (e) { return ''; } };   // '' = ainda não escolheu
  const gravar = t => { try { localStorage.setItem(CHAVE, t); } catch (e) { /* sem armazenamento: vale só nesta visita */ } };
  root.dataset.theme = ler() || 'light';   // roda no <head>, antes de desenhar a página

  let logado = false;   // há alguém logado (a escolha também vai para a conta)
  const salvaNaConta = t => fetch('/api/meu-perfil', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tema: t }) }).catch(() => { /* offline: fica só no navegador */ });
  let pinta = () => {};
  const aplica = t => { root.dataset.theme = t; pinta(); };

  /** Chamado com o usuário logado (login e carga da página): o tema da conta manda; se a conta ainda não tem, guarda o atual nela. */
  function usuario(u) {
    logado = !!(u && u.id);
    if (!logado) return;
    if (valido(u.tema)) { gravar(u.tema); aplica(u.tema); }
    else if (ler()) salvaNaConta(ler());
  }
  window.Tema = { usuario };

  window.addEventListener('DOMContentLoaded', () => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'theme-toggle';
    pinta = () => {
      const escuro = root.dataset.theme === 'dark';
      btn.textContent = escuro ? '☀️' : '🌙';
      const txt = escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro';
      btn.title = txt; btn.setAttribute('aria-label', txt);
    };
    btn.addEventListener('click', () => {
      const novo = root.dataset.theme === 'dark' ? 'light' : 'dark';
      gravar(novo); aplica(novo);
      if (logado) salvaNaConta(novo);
    });
    window.addEventListener('storage', e => { if (e.key === CHAVE) aplica(ler() || 'light'); });   // outra aba mudou
    pinta();
    document.body.append(btn);
    // quem já está logado (página aberta de novo, ranking aberto pelo botão): busca o tema da conta
    fetch('/api/me').then(r => r.json()).then(r => usuario(r && r.user)).catch(() => {});
  });
})();
