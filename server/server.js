'use strict';
/* Servidor: site estático + API JSON. Node 20+.
 * Armazenamento: MONGODB_URI definida → MongoDB (MONGODB_DB, padrão "ranking"); senão arquivo JSON em DATA_DIR.
 * Variáveis: PORT (3000) · ADMIN_USER (admin) · ADMIN_NOME (nome exibido do admin) · ADMIN_PASSWORD (1ª execução; se vazia gera uma e mostra no console)
 *            RANKING_TOKEN (opcional: painel só abre com ?t=TOKEN) · COOKIE_SECURE=1 (atrás de HTTPS) · TRUST_PROXY=1 (atrás de proxy; TRUST_PROXY=2 se houver dois proxies, ex.: CDN + hospedagem) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Store, ICONES_PREMIO, PREMIOS_MAX, confereSenhaAsync, hoje } = require('./store.js');
const { painelAtendente, painelRanking } = require('./ranking.js');
const { niveisDoAjuste } = require('./gamificacao.js');
const { painelGerencial } = require('./gerencial.js');
const { Presenca } = require('./presenca.js');
const presenca = new Presenca();

const RANKING_TOKEN = process.env.RANKING_TOKEN || '';
const PUB = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const SECURE = process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = Math.max(0, parseInt(process.env.TRUST_PROXY, 10) || 0);   // quantos proxies confiáveis existem à frente do servidor
let store = null;   // aberto em start()

/* ----- sessões (em memória: reiniciar o servidor desconecta as pessoas) e proteção contra tentativas de senha ----- */
const sessoes = new Map();   // token -> { id, ate }
const falhas = new Map();    // "ip:1.2.3.4" ou "user:maria" -> { n, ate }
const TTL = 12 * 3600e3;
const LIMITE_IP = 30, LIMITE_USUARIO = 20, JANELA = 600e3, MAX_FALHAS = 20000;
setInterval(() => { const t = Date.now(); for (const [k, s] of sessoes) if (s.ate < t) sessoes.delete(k); for (const [k, f] of falhas) if (f.ate < t) falhas.delete(k); }, 60e3).unref();
/** Limite por IP e também por nome de usuário: quem troca de IP para burlar o primeiro continua preso no segundo. */
const bloqueado = chaves => chaves.some(([k, lim]) => { const f = falhas.get(k); return f && f.ate > Date.now() && f.n >= lim; });
function registraFalha(chaves) {
  const t = Date.now();
  for (const [k] of chaves) {
    const f = falhas.get(k);
    if (!f && falhas.size >= MAX_FALHAS) continue;   // não deixa a tabela crescer sem fim
    falhas.set(k, { n: (f && f.ate > t ? f.n : 0) + 1, ate: t + JANELA });
  }
}
/** Encerra as sessões de uma pessoa (senha trocada ou conta desativada), exceto a indicada em `manter`. */
function encerraSessoes(userId, manter) { for (const [k, v] of sessoes) if (v.id === userId && k !== manter) sessoes.delete(k); }

const erro = (status, msg) => Object.assign(new Error(msg), { status });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(p => [p[0], p.slice(1).join('=')]));
/** Com proxy, vale o IP que o último proxy confiável viu (o começo da lista `X-Forwarded-For` pode ser inventado por quem faz o pedido). */
const clientIp = req => {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  return (TRUST_PROXY && xff.length ? xff[Math.max(0, xff.length - TRUST_PROXY)] : req.socket.remoteAddress) || '?';
};
const igual = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };

/** `livre`: telas de troca de senha, logout e "quem sou eu". Com senha temporária pendente, todo o resto fica bloqueado. */
async function usuarioLogado(req, livre = false) {
  const s = sessoes.get(cookies(req).sid);
  if (!s || s.ate < Date.now()) return null;
  const u = await store.userById(s.id);
  if (!u || !u.ativo) return null;
  if (u.trocarSenha && !livre) throw Object.assign(erro(403, 'Crie sua senha para continuar.'), { trocarSenha: true });
  return u;
}
async function exigeAdmin(req) {
  const u = await usuarioLogado(req);
  if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
  if (u.papel !== 'admin') throw erro(403, 'Acesso restrito ao administrador.');
  return u;
}

/* ----- HTTP ----- */
const SEG = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  ...(SECURE ? { 'Strict-Transport-Security': 'max-age=15552000; includeSubDomains' } : {}),
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};
function json(res, status, obj, extra) {
  let b = Buffer.from(JSON.stringify(obj));
  const gz = b.length > 1024 && /\bgzip\b/.test(String(res.req && res.req.headers['accept-encoding'] || ''));   // respostas grandes vão comprimidas
  if (gz) b = zlib.gzipSync(b, { level: 6 });
  res.writeHead(status, { ...SEG, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}), 'Content-Length': b.length, ...extra });
  res.end(b);
}
function corpo(req) {
  return new Promise((ok, no) => {
    const tipo = String(req.headers['content-type'] || '');
    if (Number(req.headers['content-length'] || 0) > 0 && !/^application\/json\b/i.test(tipo)) return no(erro(415, 'Formato não aceito.'));
    const ch = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > 200e3) { no(erro(413, 'Requisição grande demais.')); req.destroy(); } else ch.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(ch).toString('utf8') || '{}')); } catch (e) { no(erro(400, 'JSON inválido.')); } });
    req.on('error', no);
  });
}
const validaMes = url => { const m = url.searchParams.get('mes') || hoje().slice(0, 7); if (!/^\d{4}-\d{2}$/.test(m)) throw erro(400, 'Mês inválido.'); return m; };

/* O ranking público é o mesmo para todo mundo e abre toda hora (TV, vários aparelhos): guarda o resultado por poucos
 * segundos e recalcula na hora quando qualquer dado muda. Pedidos simultâneos dividem o mesmo cálculo. */
const RANKING_TTL = 20000, rankingCache = new Map();
function rankingEmCache(mes) {
  const c = rankingCache.get(mes);
  if (c && Date.now() - c.t < RANKING_TTL) return c.p;
  const p = painelRanking(store, mes);
  rankingCache.set(mes, { t: Date.now(), p });
  p.catch(() => rankingCache.delete(mes));
  if (rankingCache.size > 24) rankingCache.delete(rankingCache.keys().next().value);
  return p;
}
async function api(req, res, url) {
  const rota = req.method + ' ' + url.pathname;
  const ip = clientIp(req);
  /* pedidos que alteram dados só valem se vierem do próprio site (segunda barreira, além do cookie SameSite) */
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origem = req.headers.origin;
    if (origem) { let h = ''; try { h = new URL(origem).host; } catch (e) { /* inválida */ } if (h !== req.headers.host) throw erro(403, 'Origem não permitida.'); }
  }

  if (rota === 'POST /api/login') {
    const b = await corpo(req);
    const login = String(b.usuario || '').trim().toLowerCase().slice(0, 60);
    const chaves = [['ip:' + ip, LIMITE_IP], ['user:' + login, LIMITE_USUARIO]];
    if (bloqueado(chaves)) throw erro(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const u = await store.userByLogin(login);
    const certa = await confereSenhaAsync(b.senha || '', u);   // roda mesmo sem usuário: mesmo tempo de resposta
    if (!u || !u.ativo || !certa) {
      registraFalha(chaves);
      throw erro(401, 'Usuário ou senha incorretos.');
    }
    const sid = crypto.randomBytes(24).toString('hex');
    sessoes.set(sid, { id: u.id, ate: Date.now() + TTL });
    return json(res, 200, { user: store.publico(u) }, { 'Set-Cookie': `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL / 1000}${SECURE ? '; Secure' : ''}` });
  }
  if (rota === 'POST /api/logout') {
    sessoes.delete(cookies(req).sid);
    return json(res, 200, { ok: true }, { 'Set-Cookie': `sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${SECURE ? '; Secure' : ''}` });
  }
  if (rota === 'GET /api/me') {
    const u = await usuarioLogado(req, true);
    return json(res, 200, { user: u ? store.publico(u) : null });
  }

  /* sinal de presença: a página avisa que está aberta (a cada ~1 min). Vale para visitantes e para quem está logado; nada de IP. */
  if (rota === 'POST /api/presenca') {
    const b = await corpo(req);
    const cid = String(b.cid || '');
    if (!/^[a-z0-9]{8,40}$/.test(cid)) throw erro(400, 'Identificador inválido.');
    const u = await usuarioLogado(req, true);
    const r = presenca.batida(cid, u ? u.id : null, hoje());
    if (r.gravar) await store.registrarAcesso(u ? u.id : null, r.contar);
    return json(res, 200, { ok: true });
  }

  /* perfil próprio: avatar e senha (a senha atual é exigida; erros repetidos entram no limite de tentativas) */
  if (rota === 'PUT /api/meu-perfil') {
    const u = await usuarioLogado(req, true);
    if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
    const chaves = [['ip:' + ip, LIMITE_IP], ['user:' + u.usuario, LIMITE_USUARIO]];
    if (bloqueado(chaves)) throw erro(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const b = await corpo(req);
    const r = await store.atualizarPerfil(u.id, b);
    if (r.erro) {
      if (r.senha) registraFalha(chaves);
      throw erro(400, r.erro);
    }
    if (b.novaSenha) encerraSessoes(u.id, cookies(req).sid);   // trocou a senha: as outras sessões deixam de valer
    return json(res, 200, r);
  }

  /* mural do time: qualquer pessoa logada lê, escreve e apaga os próprios recados (o administrador apaga qualquer um) */
  if (url.pathname === '/api/comentarios' || url.pathname.startsWith('/api/comentarios/')) {
    const u = await usuarioLogado(req);
    if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
    if (rota === 'GET /api/comentarios') return json(res, 200, { comentarios: (await store.listarComentarios()).slice(0, 40).map(c => ({ id: c.id, texto: c.texto, destaque: c.destaque, criadoEm: c.criadoEm, autor: c.autor, meu: c.userId === u.id })) });
    if (rota === 'POST /api/comentarios') {
      const r = await store.criarComentario(u, (await corpo(req)).texto);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/api/comentarios/')) {
      const r = await store.excluirComentario(url.pathname.split('/')[3], u);
      if (r.erro) throw erro(r.proibido ? 403 : 404, r.erro);
      return json(res, 200, r);
    }
  }

  /* quem está logado (atendente ou administrador) abre o painel de ranking pelo botão, sem precisar saber o token */
  if (rota === 'GET /api/ranking-link') {
    if (!await usuarioLogado(req)) throw erro(401, 'Sessão expirada. Entre novamente.');
    return json(res, 200, { caminho: '/' + (RANKING_TOKEN ? '?t=' + encodeURIComponent(RANKING_TOKEN) : '') });
  }

  /* ----- painel público de ranking (TV / link): só pontos. RANKING_TOKEN opcional exige ?t=... ----- */
  if (rota === 'GET /api/ranking') {
    if (RANKING_TOKEN && !igual(url.searchParams.get('t') || '', RANKING_TOKEN)) throw erro(401, 'Link do ranking inválido.');
    return json(res, 200, await rankingEmCache(validaMes(url)));
  }

  /* ----- área do atendente: só os dados da própria pessoa ----- */
  if (rota === 'GET /api/meu-painel') {
    const u = await usuarioLogado(req);
    if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
    if (u.papel !== 'atendente') throw erro(403, 'Disponível apenas para atendentes.');
    return json(res, 200, await painelAtendente(store, u.id, validaMes(url)));
  }

  /* ----- administração ----- */
  if (url.pathname.startsWith('/api/admin/')) {
    await exigeAdmin(req);
    const p = url.pathname.slice('/api/admin/'.length);

    if (rota === 'GET /api/admin/ranking-link') return json(res, 200, { caminho: '/' + (RANKING_TOKEN ? '?t=' + encodeURIComponent(RANKING_TOKEN) : '') });
    if (rota === 'GET /api/admin/atendentes') return json(res, 200, { atendentes: await store.listarAtendentes() });
    if (rota === 'POST /api/admin/demo' || rota === 'DELETE /api/admin/demo') {
      const Demo = require('./demo');
      const r = rota[0] === 'P' ? await Demo.carregarDemo(store) : await Demo.removerDemo(store);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'POST /api/admin/limpar-atendentes') {
      if ((await corpo(req)).confirmacao !== 'LIMPAR') throw erro(400, 'Confirmação ausente: digite LIMPAR.');
      const r = await store.limparAtendentes();
      for (const id of r.ids) encerraSessoes(id);
      delete r.ids;
      return json(res, 200, r);
    }
    if (rota === 'POST /api/admin/atendentes/lote') {
      const b = await corpo(req);
      const r = await store.criarEmLote(b.texto, b.senha);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (req.method === 'POST' && /^atendentes\/[^/]+\/apelido$/.test(p)) {
      const r = await store.moderarApelido(p.split('/')[1], String((await corpo(req)).acao || ''));
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'POST /api/admin/atendentes') {
      const b = await corpo(req); delete b.senha;   // sempre senha temporária gerada pelo sistema
      const r = await store.criarUsuario(b);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    /* missões extras */
    if (rota === 'GET /api/admin/missoes') return json(res, 200, { missoes: await store.listarMissoes() });
    if (rota === 'POST /api/admin/missoes') {
      const r = await store.salvarMissao(null, await corpo(req));
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (req.method === 'POST' && /^comentarios\/[^/]+\/destaque$/.test(p)) {
      const r = await store.destacarComentario(p.split('/')[1], !!(await corpo(req)).destaque);
      if (r.erro) throw erro(404, r.erro);
      return json(res, 200, r);
    }
    if (p.startsWith('missoes/')) {
      const [, id, acao] = p.split('/');
      let r;
      if (req.method === 'PUT' && !acao) r = await store.salvarMissao(id, await corpo(req));
      else if (req.method === 'POST' && acao === 'status') r = await store.definirStatusMissao(id, String((await corpo(req)).status || ''));
      else if (req.method === 'DELETE' && !acao) r = await store.excluirMissao(id);
      if (r) { if (r.erro) throw erro(r.erro === 'Missão não encontrada.' ? 404 : 400, r.erro); return json(res, 200, r); }
    }
    if (req.method === 'POST' && /^atendentes\/[^/]+\/senha$/.test(p)) {
      const id = p.split('/')[1];
      const b = await corpo(req);
      const r = await store.redefinirSenha(id, b.senha != null && b.senha !== '' ? b.senha : undefined);
      if (r.erro) throw erro(r.erro.startsWith('Atendente') ? 404 : 400, r.erro);
      encerraSessoes(id);   // a senha antiga deixa de valer, inclusive nas sessões abertas
      return json(res, 200, r);
    }
    if (req.method === 'DELETE' && p.startsWith('atendentes/')) {
      const r = await store.excluirAtendente(p.split('/')[1]);
      if (r.erro) throw erro(404, r.erro);
      encerraSessoes(p.split('/')[1]);
      return json(res, 200, r);
    }
    if (req.method === 'PUT' && p.startsWith('atendentes/')) {
      const b = await corpo(req), id = p.split('/')[1];
      delete b.senha;   // o administrador não digita senha: usa "gerar senha temporária"
      const r = await store.atualizarAtendente(id, b);
      if (r.erro) throw erro(400, r.erro);
      if (b.ativo === false) encerraSessoes(id);   // conta desativada: derruba as sessões abertas
      return json(res, 200, r);
    }

    if (rota === 'GET /api/admin/bonus') {
      const mes = validaMes(url);
      const nomes = new Map((await store.listarAtendentes()).map(a => [a.id, a.exibicao]));
      const lista = (await store.listarBonus({ desde: mes + '-01', ate: mes + '-31' })).sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm));
      return json(res, 200, { mes, bonus: lista.map(b => ({ ...b, nome: nomes.get(b.userId) || '(removido)' })) });
    }
    if (rota === 'POST /api/admin/bonus') {
      const r = await store.concederBonus(await corpo(req));
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'DELETE /api/admin/bonus') {
      await store.excluirBonus(url.searchParams.get('id') || '');
      return json(res, 200, { ok: true });
    }

    if (rota === 'GET /api/admin/config') {
      const data = url.searchParams.get('data');
      return json(res, 200, { versoes: await store.listarConfigs(), vigente: data ? await store.configNaData(data) : undefined });
    }
    if (rota === 'PUT /api/admin/config') {
      const b = await corpo(req);
      const e = await store.salvarConfig(String(b.from || ''), b.config);
      if (e) throw erro(400, e);
      return json(res, 200, { ok: true });
    }

    if (rota === 'DELETE /api/admin/config') {
      const e = await store.excluirConfig(url.searchParams.get('from') || '');
      if (e) throw erro(400, e);
      return json(res, 200, { ok: true });
    }

    if (rota === 'GET /api/admin/gerencial') return json(res, 200, await painelGerencial(store, validaMes(url)));
    /* acessos: quem está online agora, quantos acessos o mês teve e o histórico por pessoa */
    if (rota === 'GET /api/admin/acessos') {
      const mes = validaMes(url), agora = Date.now();
      const [res1, users] = await Promise.all([store.resumoAcessos(mes), store.listarUsuarios()]);
      const por = new Map(users.map(u => [u.id, u]));
      const on = presenca.online(agora);
      const pub = id => { const u = por.get(id); return u ? { id, nome: u.exibicao, real: u.nome, avatar: u.avatar, papel: u.papel } : null; };
      const online = on.pessoas.map(x => ({ ...pub(x.id), visto: x.visto })).filter(x => x.id).sort((a, b) => a.visto - b.visto);
      const hojeStr = hoje(), dHoje = res1.porDia.find(d => d.data === hojeStr) || { acessos: 0, pessoas: 0, visitantes: 0 };
      const pessoas = users.filter(u => u.papel === 'atendente' && u.ativo).map(u => {
        const m = res1.pessoas[u.id] || { dias: 0, acessos: 0 };
        const ult = [res1.ultimo[u.id] || '', presenca.ultimoSinal(u.id)].sort().pop();
        return { id: u.id, nome: u.exibicao, real: u.nome, avatar: u.avatar, dias: m.dias, acessos: m.acessos, ultimo: ult || null };
      });
      return json(res, 200, { mes, agora: new Date(agora).toISOString(), online, visitantesOnline: on.visitantes, hoje: dHoje, total: res1.total, porDia: res1.porDia, pessoas });
    }
    if (rota === 'GET /api/admin/niveis') {
      const mes = validaMes(url), a = await store.ajusteNiveis(mes);
      // ?dias=&base= só simulam (prévia na tela); sem eles vale o que está salvo
      const pd = url.searchParams.get('dias'), pb = url.searchParams.get('base');
      const sim = pd !== null || pb !== null ? { dias: pd ? Number(pd) : null, base: pb ? Number(pb) : a.base } : a;
      const ok = !sim.dias || (Number.isInteger(sim.dias) && sim.dias >= 1 && sim.dias <= 31) && Number.isInteger(sim.base) && sim.base >= 5 && sim.base <= 31;
      const lista = l => l.map(n => ({ id: n.id, nome: n.nome, cor: n.cor, min: n.min }));
      return json(res, 200, { ...a, padrao: lista(niveisDoAjuste(null)), ajustado: lista(niveisDoAjuste(ok && sim.dias ? sim : null)) });
    }
    if (rota === 'PUT /api/admin/niveis') {
      const b = await corpo(req);
      const r = await store.salvarAjusteNiveis(String(b.mes || ''), b.dias, b.base);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'GET /api/admin/premios') {
      const mes = validaMes(url);
      return json(res, 200, { mes, ...(await store.premiosDoMes(mes)), icones: ICONES_PREMIO, max: PREMIOS_MAX });
    }
    if (rota === 'PUT /api/admin/premios') {
      const b = await corpo(req);
      const r = await store.salvarPremios(String(b.mes || ''), b.itens);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'POST /api/admin/ixc/importar') {
      const b = await corpo(req);
      const r = await store.importarIxc(b.linhas, b.vinculos);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'GET /api/admin/lancamentos') {
      const data = url.searchParams.get('data') || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw erro(400, 'Data inválida.');
      return json(res, 200, { data, config: await store.configNaData(data), lancamentos: await store.entradas({ data }), ixc: await store.listarIxc({ data }) });
    }
    if (rota === 'PUT /api/admin/lancamentos') {
      const b = await corpo(req);
      const r = await store.lancar(String(b.data || ''), String(b.userId || ''), b);
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }
    if (rota === 'DELETE /api/admin/lancamentos') {
      await store.excluirLancamento(url.searchParams.get('data') || '', url.searchParams.get('userId') || '');
      return json(res, 200, { ok: true });
    }
    throw erro(404, 'Rota não encontrada.');
  }
  throw erro(404, 'Rota não encontrada.');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
/* Arquivos do site: lidos uma vez, comprimidos (gzip) e guardados em memória; o navegador revalida com ETag (304, sem baixar de novo). */
const arquivos = new Map();
function arquivo(file) {
  const st = fs.statSync(file), c = arquivos.get(file);
  if (c && c.mtime === st.mtimeMs) return c;
  const buf = fs.readFileSync(file);
  const novo = { mtime: st.mtimeMs, buf, gz: buf.length > 1024 ? zlib.gzipSync(buf, { level: 9 }) : null, etag: '"' + crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 20) + '"' };
  arquivos.set(file, novo);
  return novo;
}
function estatico(req, res, url) {
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { throw erro(400, 'Endereço inválido.'); }
  if (p === '/ranking.html') { res.writeHead(301, { Location: '/' + url.search }); return res.end(); }   // endereço antigo do ranking
  if (p === '/') p = '/index.html';           // o ranking é a página inicial, aberta a todos
  else if (p === '/area') p = '/area.html';   // login e área individual
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB + path.sep) || !MIME[path.extname(file)]) throw erro(404, 'Não encontrado.');
  let a;
  try { a = arquivo(file); } catch (e) { throw erro(404, 'Não encontrado.'); }
  const cab = { ...SEG, 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache', ETag: a.etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, cab); return res.end(); }
  const gz = a.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const corpoB = gz ? a.gz : a.buf;
  res.writeHead(200, { ...cab, ...(gz ? { 'Content-Encoding': 'gzip' } : {}), 'Content-Length': corpoB.length });
  res.end(req.method === 'HEAD' ? undefined : corpoB);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') return json(res, 200, { ok: !!store });
    if (url.pathname.startsWith('/api/')) {
      if (!store) throw erro(503, 'Servidor iniciando (conectando ao banco). Tente de novo em instantes.');
      if (req.method !== 'GET' && req.method !== 'HEAD') rankingCache.clear();
      try { return await api(req, res, url); } finally { if (req.method !== 'GET' && req.method !== 'HEAD') rankingCache.clear(); }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw erro(405, 'Método não permitido.');
    estatico(req, res, url);
  } catch (e) {
    if (e.status) return json(res, e.status, { erro: e.message, ...(e.trocarSenha ? { trocarSenha: true } : {}) });
    console.error(e);
    json(res, 500, { erro: 'Erro interno do servidor.' });
  }
});

/* ----- administrador inicial (só se ainda não existe nenhum no banco) ----- */
async function garantirAdmin() {
  if (await store.existeAdmin()) return;
  const senha = process.env.ADMIN_PASSWORD || crypto.randomBytes(5).toString('hex');
  const login = process.env.ADMIN_USER || 'admin';
  const r = await store.criarUsuario({ nome: (process.env.ADMIN_NOME || 'Administrador').trim(), usuario: login, senha, avatar: { boneco: 'cavaleiro', cor: '#13315C' } }, 'admin');
  if (r.erro) throw new Error('Não foi possível criar o administrador: ' + r.erro);
  console.log(`\n  Administrador criado. Usuário: ${login}   Senha: ${process.env.ADMIN_PASSWORD ? '(a de ADMIN_PASSWORD)' : senha}\n${process.env.ADMIN_PASSWORD ? '' : '  (guarde a senha; ela não será mostrada de novo)\n'}`);
}

async function start() {
  // abre a porta já (hospedagens precisam ver o servidor no ar); a API responde 503 até o banco conectar
  server.listen(PORT, () => console.log(`Suporte League no ar: http://localhost:${PORT} (conectando ao armazenamento…)`));
  store = await Store.abrir();
  await garantirAdmin();
  if (process.env.ADMIN_NOME && await store.definirNomeAdmin(process.env.ADMIN_NOME)) console.log(`Nome do administrador ajustado para "${process.env.ADMIN_NOME.trim()}".`);
  console.log(`Armazenamento: ${store.tipo}${process.env.MONGODB_URI ? ` (banco "${process.env.MONGODB_DB || 'ranking'}")` : ''}`);
  if (!SECURE && process.env.NODE_ENV === 'production') console.warn('Aviso: defina COOKIE_SECURE=1 quando o site estiver em HTTPS.');
}
start().catch(e => { console.error('Falha ao iniciar:', e.message); process.exit(1); });

function encerrar() {
  server.close(async () => { try { if (store) await store.close(); } catch (e) { /* ignora */ } process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
['SIGINT', 'SIGTERM'].forEach(sig => process.on(sig, encerrar));
