/* Suporte League — interface (sem frameworks). Etapa 1: login + modal de administração. */
(function () {
  'use strict';
  const $app = document.getElementById('app');   // ausente no painel de ranking (index.html), onde só o botão de administração é montado

  /* ---------- utilitários ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style') el.style.cssText = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  let toastT;
  function toast(msg) {
    const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3800);
  }
  async function api(method, path, body) {
    const r = await fetch('/api' + path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    let d = null; try { d = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) { const e = new Error((d && d.erro) || 'Erro ' + r.status); e.status = r.status; e.trocarSenha = !!(d && d.trocarSenha); throw e; }
    return d;
  }
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const nf = (v, d = 1) => (v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const num = v => { const s = String(v).trim().replace(',', '.'); return s === '' ? NaN : Number(s); };
  const fmtMMSS = seg => `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, '0')}`;
  function parseMMSS(s) {
    const m = String(s).trim().match(/^(\d{1,3})(?::(\d{1,2}))?$/);
    return m ? Number(m[1]) * 60 + Number(m[2] || 0) : NaN;
  }

  function avatar(u, size = 36) {
    const a = u.avatar || {}, ini = (u.exibicao || u.nome || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
    return h('span', { class: 'av' + (a.boneco ? ' boneco' : ''), style: `--s:${size}px;background:${a.cor || '#2F6FDE'}`, 'aria-hidden': 'true' }, a.boneco && Bonecos.ehBoneco(a.boneco) ? Bonecos.elemento(a.boneco) : ini);
  }

  const CORES = ['#2F6FDE', '#1FA463', '#C2417B', '#8A63D2', '#E08A00', '#18A0B0', '#D2504F', '#5C687A'];
  window.UI = { h, api, nf, num, avatar, fmtMMSS, parseMMSS, hoje, toast, abrirPerfil, muralCard, perfilConteudo, tempoAtras, telaLogin, CORES };

  /* ---------- painel de administração: o código só é baixado quando o administrador o abre ---------- */
  let carregandoAdmin;
  const carregaScript = src => new Promise((ok, no) => { const s = h('script', { src, onload: ok, onerror: () => no(new Error('Falha ao carregar ' + src)) }); s.async = false; document.head.append(s); });
  function abrirAdmin(user) {
    carregandoAdmin = carregandoAdmin || ['js/ixc.js', 'js/gerencial.js', 'js/admin.js'].reduce((p, src) => p.then(() => carregaScript('/' + src)), Promise.resolve());
    carregandoAdmin.then(() => window.UI.abrirAdmin(user), () => { carregandoAdmin = null; toast('Não foi possível abrir o painel. Tente de novo.'); });
  }

  /* ---------- login ---------- */
  function telaLogin() {
    const msg = h('p', { class: 'err', role: 'alert' });
    const usuario = h('input', { type: 'text', autocomplete: 'username', required: true, autocapitalize: 'none' });
    const senha = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Entrar');
    $app.replaceChildren(h('div', { class: 'login' }, h('form', {
      onsubmit: async ev => {
        ev.preventDefault(); msg.textContent = ''; btn.disabled = true;
        try { const r = await api('POST', '/login', { usuario: usuario.value, senha: senha.value }); if (window.Tema) window.Tema.usuario(r.user); batePresenca(); telaInicial(r.user); }
        catch (e) { msg.textContent = e.message; btn.disabled = false; }
      }
    }, h('h1', { class: 'logo' }, h('span', { class: 'logo-ico', 'aria-hidden': 'true' }, '🏆'), h('span', { class: 'logo-txt' }, 'Suporte League')), h('p', { class: 'muted' }, 'Entre com seu usuário e senha.'),
    h('label', { class: 'f' }, 'Usuário', usuario), h('label', { class: 'f' }, 'Senha', senha), msg, btn,
    h('p', { style: 'text-align:center;margin-top:14px' }, h('a', { href: '/', class: 'muted' }, '← Voltar ao ranking')))));
    usuario.focus();
  }

  /* ---------- primeiro acesso: troca obrigatória da senha temporária ---------- */
  function telaTrocaSenha(user) {
    const msg = h('p', { class: 'err', role: 'alert' });
    const atual = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const nova = h('input', { type: 'password', autocomplete: 'new-password', required: true, placeholder: 'mínimo 8 caracteres' });
    const repete = h('input', { type: 'password', autocomplete: 'new-password', required: true });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Salvar e entrar');
    $app.replaceChildren(h('div', { class: 'login' }, h('form', {
      onsubmit: async ev => {
        ev.preventDefault(); msg.textContent = '';
        if (nova.value !== repete.value) { msg.textContent = 'A confirmação não é igual à nova senha.'; return; }
        btn.disabled = true;
        try { const r = await api('PUT', '/meu-perfil', { senhaAtual: atual.value, novaSenha: nova.value }); toast('Senha criada. Bem-vindo(a)!'); telaInicial(r.user); }
        catch (e) { msg.textContent = e.message; btn.disabled = false; }
      }
    }, h('h1', { class: 'logo' }, h('span', { class: 'logo-ico', 'aria-hidden': 'true' }, '🏆'), h('span', { class: 'logo-txt' }, 'Suporte League')),
    h('p', {}, h('b', {}, 'Olá, ' + (user.exibicao || user.nome).split(' ')[0] + '! '), 'Antes de continuar, crie a sua senha. A senha temporária que você recebeu serve só para este primeiro acesso.'),
    h('label', { class: 'f' }, 'Senha temporária (a que você recebeu)', atual), h('label', { class: 'f' }, 'Nova senha', nova), h('label', { class: 'f' }, 'Repita a nova senha', repete), msg, btn,
    h('p', { style: 'text-align:center;margin-top:14px' }, h('button', { class: 'btn', type: 'button', onclick: async () => { await api('POST', '/logout'); location.replace('/'); } }, 'Sair')))));
    atual.focus();
  }

  /* ---------- inicial ---------- */
  function telaInicial(user) {
    if (user.trocarSenha) return telaTrocaSenha(user);   // senha temporária: só libera o sistema depois de criar a própria
    // administrador abre direto no painel de ranking; a administração é um botão lá
    if (user.papel === 'admin') { api('GET', '/admin/ranking-link').then(r => location.replace(r.caminho), () => location.replace('/')); return; }
    const home = h('div', { class: 'home' });
    $app.replaceChildren(home);
    window.renderAtendente(home, user);
  }

  function tempoAtras(iso) {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (min < 1) return 'agora'; if (min < 60) return 'há ' + min + ' min';
    const hh = Math.round(min / 60); if (hh < 24) return 'há ' + hh + ' h';
    const dd = Math.round(hh / 24); return dd === 1 ? 'ontem' : 'há ' + dd + ' dias';
  }
  function muralCard(moderar) {
    const lista = h('div', { class: 'mural-lista' }), msg = h('p', { class: 'err', role: 'alert' });
    const txt = h('textarea', { maxlength: '140', rows: '2', placeholder: 'Deixe um recado para o time (até 140 caracteres)', 'aria-label': 'Recado' });
    const cont = h('span', { class: 'muted' }, '0/140');
    txt.addEventListener('input', () => { cont.textContent = txt.value.length + '/140'; });
    const publicar = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      msg.textContent = '';
      try { await api('POST', '/comentarios', { texto: txt.value }); txt.value = ''; cont.textContent = '0/140'; toast('Recado publicado.'); await carrega(); }
      catch (e) { msg.textContent = e.message; }
    } }, 'Publicar');
    async function carrega() {
      try {
        const { comentarios } = await api('GET', '/comentarios');
        lista.replaceChildren(...(comentarios.length ? comentarios.map(c => h('div', { class: 'recado' + (c.destaque ? ' fixo' : '') },
          avatar({ nome: c.autor.nome, avatar: c.autor.avatar }, 38),
          h('div', { class: 'recado-corpo' },
            h('div', { class: 'recado-topo' }, h('b', {}, c.autor.nome), c.autor.papel === 'admin' ? h('span', { class: 'recado-selo' }, 'supervisão') : '', c.destaque ? h('span', { class: 'recado-estrela' }, '⭐ destaque') : '', h('span', { class: 'muted' }, tempoAtras(c.criadoEm))),
            h('p', { class: 'recado-texto' }, c.texto),
            (moderar || c.meu) ? h('div', { class: 'row', style: 'gap:12px;margin-top:4px' },
              moderar ? h('button', { class: 'btn', type: 'button', onclick: async () => { try { await api('POST', '/admin/comentarios/' + c.id + '/destaque', { destaque: !c.destaque }); await carrega(); } catch (e) { msg.textContent = e.message; } } }, c.destaque ? 'Tirar destaque' : '⭐ Destacar') : '',
              h('button', { class: 'link-excluir', type: 'button', onclick: async () => { if (!confirm('Apagar este recado?')) return; try { await api('DELETE', '/comentarios/' + c.id); await carrega(); } catch (e) { msg.textContent = e.message; } } }, 'Apagar')) : ''))) : [h('p', { class: 'muted' }, 'Nenhum recado ainda. Seja o primeiro!')]));
      } catch (e) { lista.replaceChildren(h('p', { class: 'err' }, e.message)); }
    }
    carrega();
    return h('div', { class: moderar ? '' : 'card' },
      h('b', {}, '💬 Mural do time'),
      h('p', { class: 'muted', style: 'margin:4px 0 8px' }, moderar ? 'Recados do time. Os destacados ficam fixos no ranking; os demais aparecem por 7 dias.' : 'Seu recado aparece no painel do ranking com o seu nome. O administrador pode destacar os melhores.'),
      txt, h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin-top:6px' }, cont, publicar), msg, lista);
  }

  /** Conteúdo do "Meu perfil" (apelido, avatar, senha). Serve ao modal próprio e à aba do painel do administrador. */
  function perfilConteudo(user, fechar, aoSalvar) {
    const P = { boneco: (user.avatar || {}).boneco || '', cor: (user.avatar || {}).cor || CORES[0] };
    const prev = h('div'), emojis = h('div', { class: 'emojis' }), cores = h('div', { class: 'cores' }), msg = h('p', { class: 'err', role: 'alert' });
    const atual = h('input', { type: 'password', autocomplete: 'current-password' });
    const nova = h('input', { type: 'password', autocomplete: 'new-password', placeholder: user.papel === 'admin' ? 'mínimo 10 caracteres' : 'mínimo 8 caracteres' });
    const repete = h('input', { type: 'password', autocomplete: 'new-password' });
    const trava = user.apelidoLiberaEm && !user.apelidoPedido ? user.apelidoLiberaEm.split('-').reverse().join('/') : '';   // apelido só troca depois do fim do mês
    const apel = h('input', { type: 'text', maxlength: '24', value: user.papel === 'admin' ? (user.apelido || '') : (user.apelidoPedido || ''), disabled: !!trava, placeholder: user.apelido ? 'Ex.: ' + user.apelido : 'Ex.: Thigas' });
    function desenha() {
      prev.replaceChildren(avatar({ nome: user.exibicao || user.nome, avatar: P }, 56));
      emojis.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(!P.boneco), title: 'Iniciais', onclick: () => { P.boneco = ''; desenha(); } }, 'Aa'),
        ...Bonecos.LISTA.map(id => h('button', { type: 'button', class: 'bn', 'aria-pressed': String(P.boneco === id), title: Bonecos.nomeDe(id), 'aria-label': Bonecos.nomeDe(id), style: `--bg:${P.cor}`, onclick: () => { P.boneco = id; desenha(); } }, Bonecos.elemento(id))));
      cores.replaceChildren(...CORES.map(c => h('button', { type: 'button', style: `background:${c}`, 'aria-label': 'Cor ' + c, 'aria-pressed': String(P.cor === c), onclick: () => { P.cor = c; desenha(); } })));
    }
    async function salvar() {
      msg.textContent = '';
      const dados = { avatar: { boneco: P.boneco, cor: P.cor } };
      if (user.papel === 'atendente' && !trava && apel.value.trim() !== (user.apelidoPedido || '')) dados.apelido = apel.value;
      if (user.papel === 'admin' && apel.value.trim() !== (user.apelido || '')) dados.apelido = apel.value;
      if (atual.value || nova.value || repete.value) {
        if (!atual.value) { msg.textContent = 'Informe a senha atual para trocar a senha.'; return; }
        if (nova.value !== repete.value) { msg.textContent = 'A confirmação não é igual à nova senha.'; return; }
        dados.senhaAtual = atual.value; dados.novaSenha = nova.value;
      }
      try {
        const r = await api('PUT', '/meu-perfil', dados);
        Object.assign(user, r.user);
        toast(dados.novaSenha ? 'Perfil e senha atualizados.' : 'Perfil atualizado.');
        fechar(); if (aoSalvar) aoSalvar();
      } catch (e) { msg.textContent = e.message; }
    }
    const raiz = h('div', {},
          user.papel === 'atendente' ? h('div', { class: 'psec' }, h('div', { class: 'sec', style: 'margin-top:0' }, '✏️ Apelido'),
            h('label', { class: 'f' }, user.apelidoPedido ? `Aguardando aprovação: ${user.apelidoPedido}` : (user.apelido ? 'Pedir troca de apelido' : 'Escolha seu apelido'), apel),
            h('p', { class: 'muted', style: 'margin:4px 0 0' }, trava ? `🔒 Seu apelido só pode ser trocado a partir de ${trava}, depois do fim do mês.` : 'É o que aparece para o time no ranking. A supervisão aprova antes de valer. Depois de aprovado, só dá para trocar no mês seguinte.')) : '',
          user.papel === 'admin' ? h('div', { class: 'psec' }, h('div', { class: 'sec', style: 'margin-top:0' }, '✏️ Apelido'),
            h('label', { class: 'f' }, 'Seu apelido', apel),
            h('p', { class: 'muted', style: 'margin:4px 0 0' }, 'É o nome que aparece nos seus comentários no mural. Vale na hora e você pode trocar quando quiser. Em branco, aparece o nome do cadastro.')) : '',
          h('div', { class: 'psec' }, h('div', { class: 'sec', style: 'margin-top:0' }, '🎭 Avatar'),
            h('div', { class: 'row', style: 'align-items:flex-start' }, h('div', { class: 'prev-av' }, prev), h('div', { style: 'flex:1;min-width:220px;display:grid;gap:10px' }, emojis, cores))),
          h('div', { class: 'psec' }, h('div', { class: 'sec', style: 'margin-top:0' }, '🔑 Trocar senha (opcional)'),
            h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Senha atual', atual), h('label', { class: 'f' }, 'Nova senha', nova), h('label', { class: 'f' }, 'Repita a nova senha', repete))),
          user.papel === 'atendente' ? h('p', { class: 'muted', style: 'font-size:12px;margin:12px 0 0' }, 'ℹ️ A supervisão vê quando você acessou a plataforma (último acesso e dias de uso).') : '',
          msg, h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: fechar }, 'Cancelar'), h('button', { class: 'btn primary', type: 'button', onclick: salvar }, 'Salvar')));
    desenha();
    return raiz;
  }
  /* ---------- modal "Meu perfil": o próprio usuário troca apelido, avatar e senha ---------- */
  function abrirPerfil(user, aoSalvar) {
    const prevFocus = document.activeElement;
    const fechar = () => { ov.remove(); document.removeEventListener('keydown', onKey); prevFocus && prevFocus.focus && prevFocus.focus(); };
    const onKey = e => { if (e.key === 'Escape') fechar(); };
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) fechar(); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Meu perfil', style: 'max-width:560px' },
        h('div', { class: 'm-head' }, h('h2', {}, 'Meu perfil'), h('button', { class: 'x', 'aria-label': 'Fechar', onclick: fechar }, '×')),
        h('div', { class: 'm-body' }, perfilConteudo(user, fechar, aoSalvar))));
    document.addEventListener('keydown', onKey);
    document.body.append(ov);
  }

  /* ----- importação da base do IXC: registros e FCR de cada pessoa por dia ----- */
  /* ---------- presença: avisa o servidor que a página está aberta (para a aba "Acessos" do administrador) ---------- */
  let cidPresenca = '';
  function batePresenca() {
    try {
      if (!cidPresenca) { cidPresenca = sessionStorage.getItem('sl_cid') || Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('sl_cid', cidPresenca); }
      fetch('/api/presenca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cid: cidPresenca }), keepalive: true }).catch(() => {});
    } catch (e) { /* sem presença: o site funciona igual */ }
  }
  batePresenca();
  setInterval(() => { if (!document.hidden) batePresenca(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) batePresenca(); });

  /* ---------- início ---------- */
  /* No painel de ranking (sem #app): quem é administrador ganha os botões de administração e de sair. */
  function botoesNoPainel(user) {
    // no celular só o ícone aparece (o texto some via CSS); title/aria-label mantêm o significado
    const rot = (ic, txt, extra) => [h('span', { 'aria-hidden': 'true' }, ic), h('span', { class: 'rtxt' }, ' ' + txt)];
    const minhaArea = h('button', { class: 'btn primary', title: 'Minha área', 'aria-label': 'Minha área', onclick: () => location.assign('/area') }, rot('👤', 'Minha área'));
    const nomeSair = 'Sair (' + (user && (user.exibicao || user.nome)) + ')';
    const sair = h('button', { class: 'btn', title: nomeSair, 'aria-label': nomeSair, onclick: async () => { await api('POST', '/logout'); location.replace('/'); } }, rot('🚪', nomeSair));
    // visitante: só "Minha área" (lá faz o login); administrador: painel de controle; atendente: a própria área
    document.body.append(h('div', { class: 'rk-admin' },
      user && user.papel === 'admin' ? h('button', { class: 'btn primary', title: 'Meu perfil e painel de controle', 'aria-label': 'Meu perfil', onclick: () => abrirAdmin(user) }, rot('👤', 'Meu perfil')) : minhaArea,
      user && user.papel !== 'admin' ? sair : ''));
  }
  api('GET', '/me').then(r => {
    if ($app) return r.user ? telaInicial(r.user) : telaLogin();
    botoesNoPainel(r.user);
  }).catch(() => { if ($app) telaLogin(); else botoesNoPainel(null); });
})();
