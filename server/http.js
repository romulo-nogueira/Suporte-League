'use strict';
/* Camada HTTP: erros, cabeçalhos de segurança, respostas JSON (gzip), leitura do corpo e arquivos estáticos (gzip + ETag em memória). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const SECURE = process.env.COOKIE_SECURE === '1';
const PUB = path.join(__dirname, '..', 'public');

const erro = (status, msg) => Object.assign(new Error(msg), { status });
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
/* devolve o resultado do Store: { erro } vira erro HTTP (400 por padrão); o resto vai como 200 */
function resposta(res, r, status = 400) {
  if (r.erro) throw erro(status, r.erro);
  return json(res, 200, r);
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
  else if (p === '/guia') p = '/guia.html';   // guia de pontuação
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

module.exports = { SECURE, erro, json, corpo, resposta, estatico };
