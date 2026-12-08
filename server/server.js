'use strict';
/* Servidor: site estático + API JSON. Node 20+.
 * Armazenamento: MONGODB_URI definida → MongoDB (MONGODB_DB, padrão "ranking"); senão arquivo JSON em DATA_DIR.
 * Variáveis: PORT (3000) · ADMIN_USER (admin) · ADMIN_NOME (nome exibido do admin) · ADMIN_PASSWORD (1ª execução; se vazia gera uma e mostra no console)
 *            RANKING_TOKEN (opcional: painel só abre com ?t=TOKEN) · COOKIE_SECURE=1 (atrás de HTTPS) · TRUST_PROXY=1 (atrás de proxy) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Store, confereSenha, hoje } = require('./store.js');
const { painelAtendente, painelRanking } = require('./ranking.js');

const RANKING_TOKEN = process.env.RANKING_TOKEN || '';
const PUB = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const SECURE = process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
let store = null;   // aberto em start()

/* ----- sessões (em memória: reiniciar o servidor desconecta as pessoas) e proteção contra tentativas de senha ----- */
const sessoes = new Map();   // token -> { id, ate }
const falhas = new Map();    // ip -> { n, ate }
const TTL = 12 * 3600e3;
setInterval(() => { const t = Date.now(); for (const [k, s] of sessoes) if (s.ate < t) sessoes.delete(k); for (const [k, f] of falhas) if (f.ate < t) falhas.delete(k); }, 60e3).unref();

const erro = (status, msg) => Object.assign(new Error(msg), { status });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(p => [p[0], p.slice(1).join('=')]));
const clientIp = req => (TRUST_PROXY && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || '?';

async function usuarioLogado(req) {
  const s = sessoes.get(cookies(req).sid);
  if (!s || s.ate < Date.now()) return null;
  const u = await store.userById(s.id);
  return u && u.ativo ? u : null;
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
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};
function json(res, status, obj, extra) {
  const b = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { ...SEG, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': b.length, ...extra });
  res.end(b);
}
function corpo(req) {
  return new Promise((ok, no) => {
    const ch = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > 200e3) { no(erro(413, 'Requisição grande demais.')); req.destroy(); } else ch.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(ch).toString('utf8') || '{}')); } catch (e) { no(erro(400, 'JSON inválido.')); } });
    req.on('error', no);
  });
}
const validaMes = url => { const m = url.searchParams.get('mes') || hoje().slice(0, 7); if (!/^\d{4}-\d{2}$/.test(m)) throw erro(400, 'Mês inválido.'); return m; };

async function api(req, res, url) {
  const rota = req.method + ' ' + url.pathname;
  const ip = clientIp(req);

  if (rota === 'POST /api/login') {
    const f = falhas.get(ip);
    if (f && f.ate > Date.now() && f.n >= 10) throw erro(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const b = await corpo(req);
    const u = await store.userByLogin(b.usuario || '');
    if (!u || !u.ativo || !confereSenha(b.senha || '', u)) {
      falhas.set(ip, { n: (f && f.ate > Date.now() ? f.n : 0) + 1, ate: Date.now() + 600e3 });
      throw erro(401, 'Usuário ou senha incorretos.');
    }
    const sid = crypto.randomBytes(24).toString('hex');
    sessoes.set(sid, { id: u.id, ate: Date.now() + TTL });
    return json(res, 200, { user: store.publico(u) }, { 'Set-Cookie': `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL / 1000}${SECURE ? '; Secure' : ''}` });
  }
  if (rota === 'POST /api/logout') {
    sessoes.delete(cookies(req).sid);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }
  if (rota === 'GET /api/me') {
    const u = await usuarioLogado(req);
    return json(res, 200, { user: u ? store.publico(u) : null });
  }

  /* perfil próprio: avatar e senha (a senha atual é exigida; erros repetidos entram no limite de tentativas) */
  if (rota === 'PUT /api/meu-perfil') {
    const u = await usuarioLogado(req);
    if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
    const f = falhas.get(ip);
    if (f && f.ate > Date.now() && f.n >= 10) throw erro(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const r = await store.atualizarPerfil(u.id, await corpo(req));
    if (r.erro) {
      if (r.senha) falhas.set(ip, { n: (f && f.ate > Date.now() ? f.n : 0) + 1, ate: Date.now() + 600e3 });
      throw erro(400, r.erro);
    }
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
    if (RANKING_TOKEN && url.searchParams.get('t') !== RANKING_TOKEN) throw erro(401, 'Link do ranking inválido.');
    return json(res, 200, await painelRanking(store, validaMes(url)));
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
    if (rota === 'POST /api/admin/atendentes') {
      const r = await store.criarUsuario(await corpo(req));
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
    if (req.method === 'DELETE' && p.startsWith('atendentes/')) {
      const r = await store.excluirAtendente(p.split('/')[1]);
      if (r.erro) throw erro(404, r.erro);
      return json(res, 200, r);
    }
    if (req.method === 'PUT' && p.startsWith('atendentes/')) {
      const r = await store.atualizarAtendente(p.split('/')[1], await corpo(req));
      if (r.erro) throw erro(400, r.erro);
      return json(res, 200, r);
    }

    if (rota === 'GET /api/admin/bonus') {
      const mes = validaMes(url);
      const nomes = new Map((await store.listarAtendentes()).map(a => [a.id, a.nome]));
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

    if (rota === 'GET /api/admin/lancamentos') {
      const data = url.searchParams.get('data') || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw erro(400, 'Data inválida.');
      return json(res, 200, { data, config: await store.configNaData(data), lancamentos: await store.entradas({ data }) });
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
function estatico(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/ranking.html') { res.writeHead(301, { Location: '/' + url.search }); return res.end(); }   // endereço antigo do ranking
  if (p === '/') p = '/index.html';           // o ranking é a página inicial, aberta a todos
  else if (p === '/area') p = '/area.html';   // login e área individual
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB + path.sep) || !MIME[path.extname(file)]) throw erro(404, 'Não encontrado.');
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) { throw erro(404, 'Não encontrado.'); }
  res.writeHead(200, { ...SEG, 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache', 'Content-Length': buf.length });
  res.end(req.method === 'HEAD' ? undefined : buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') return json(res, 200, { ok: !!store });
    if (url.pathname.startsWith('/api/')) {
      if (!store) throw erro(503, 'Servidor iniciando (conectando ao banco). Tente de novo em instantes.');
      return await api(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw erro(405, 'Método não permitido.');
    estatico(req, res, url);
  } catch (e) {
    if (e.status) return json(res, e.status, { erro: e.message });
    console.error(e);
    json(res, 500, { erro: 'Erro interno do servidor.' });
  }
});

/* ----- administrador inicial (só se ainda não existe nenhum no banco) ----- */
async function garantirAdmin() {
  if (await store.existeAdmin()) return;
  const senha = process.env.ADMIN_PASSWORD || crypto.randomBytes(5).toString('hex');
  const login = process.env.ADMIN_USER || 'admin';
  const r = await store.criarUsuario({ nome: (process.env.ADMIN_NOME || 'Administrador').trim(), usuario: login, senha, avatar: { emoji: '🛡️', cor: '#13315C' } }, 'admin');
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
