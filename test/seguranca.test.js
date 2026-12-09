'use strict';
/* Testes de segurança de ponta a ponta: sobe o servidor de verdade (armazenamento em pasta temporária) e ataca pela rede. */
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const PORT = 3900 + Math.floor(Math.random() * 90);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seg-'));
const BASE = 'http://127.0.0.1:' + PORT;
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dir, ADMIN_USER: 'chefe', ADMIN_PASSWORD: 'senhaforte123', TRUST_PROXY: '1', COOKIE_SECURE: '1', RANKING_TOKEN: 'tok-secreto' };
delete env.MONGODB_URI;
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], { env, stdio: 'ignore' });

const t = n => { console.log('  ok - ' + n); };
async function req(metodo, rota, { body, cookie, headers = {}, raw } = {}) {
  const r = await fetch(BASE + rota, { method: metodo, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie') || '';
  let j = null; try { j = await r.json(); } catch (e) { /* sem corpo JSON */ }
  return { s: r.status, j, h: r.headers, cookie: (sc.match(/sid=[^;]*/) || [''])[0] };
}
const login = (usuario, senha, ip) => req('POST', '/api/login', { body: { usuario, senha }, headers: ip ? { 'X-Forwarded-For': ip } : {} });

(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/healthz').then(r => r.json())).ok) break; } catch (e) { /* ainda subindo */ } await new Promise(r => setTimeout(r, 200)); }

  // cabeçalhos de segurança
  const pg = await req('GET', '/');
  assert.ok(pg.h.get('strict-transport-security') && pg.h.get('permissions-policy') && pg.h.get('x-frame-options') === 'DENY', 'cabeçalhos'); t('cabeçalhos de segurança (HSTS, Permissions-Policy, X-Frame-Options)');
  assert.strictEqual((await req('GET', '/%E0%A4%A')).s, 400); t('endereço com % quebrado dá 400, não 500');
  assert.strictEqual((await req('GET', '/../server/store.js')).s, 404); t('não lê arquivos fora de /public');
  assert.strictEqual((await req('GET', '/api/ranking')).s, 401); assert.strictEqual((await req('GET', '/api/ranking?t=tok-secreto')).s, 200); t('ranking exige o token');

  // login + origem + tipo de conteúdo
  const adm = await login('chefe', 'senhaforte123');
  assert.strictEqual(adm.s, 200); assert.ok(/Secure/.test((await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'chefe', senha: 'senhaforte123' }) })).headers.get('set-cookie'))); t('login do admin; cookie com Secure');
  const A = adm.cookie;
  assert.strictEqual((await req('POST', '/api/admin/atendentes', { cookie: A, body: { nome: 'X', usuario: 'xx1', senha: 'abc12345' }, headers: { Origin: 'https://site-malicioso.example' } })).s, 403); t('pedido de outra origem é recusado');
  assert.strictEqual((await req('POST', '/api/admin/atendentes', { cookie: A, raw: '{"nome":"X"}', headers: { 'Content-Type': 'text/plain' } })).s, 415); t('corpo que não é JSON é recusado');

  // senha mínima
  assert.ok((await req('POST', '/api/admin/atendentes', { cookie: A, body: { nome: 'Curta', usuario: 'curta', senha: 'abc123' } })).j.erro); t('atendente: senha de 6 caracteres é recusada (mínimo 8)');
  const ana = await req('POST', '/api/admin/atendentes', { cookie: A, body: { nome: 'Ana', usuario: 'ana', senha: 'abc12345' } });
  assert.ok(ana.j.user); t('atendente: senha de 8 caracteres é aceita');
  const anaId = ana.j.user.id;

  // limite por usuário não é burlado trocando o IP
  let barrado = 0;
  for (let i = 0; i < 25; i++) { const r = await login('ana', 'errada' + i, '10.0.0.' + i); if (r.s === 429) barrado++; }
  assert.ok(barrado >= 4, 'esperava bloqueio por usuário, bloqueados: ' + barrado); t('trocar de IP (X-Forwarded-For) não burla o limite de tentativas por usuário (' + barrado + ' barradas)');
  assert.strictEqual((await login('ana', 'abc12345', '10.9.9.9')).s, 429); t('conta sob ataque fica bloqueada por alguns minutos, até com a senha certa');

  // usuário inexistente responde igual ao existente
  const ine = await login('ninguem', 'qualquer123', '10.7.7.7');
  assert.strictEqual(ine.s, 401); assert.strictEqual(ine.j.erro, 'Usuário ou senha incorretos.'); t('usuário inexistente recebe a mesma resposta');

  // sessões encerradas ao redefinir a senha / desativar
  const bia = (await req('POST', '/api/admin/atendentes', { cookie: A, body: { nome: 'Bia', usuario: 'bia', senha: 'abc12345' } })).j.user;
  const s1 = await login('bia', 'abc12345', '10.1.1.1'), s2 = await login('bia', 'abc12345', '10.1.1.2');
  assert.ok((await req('GET', '/api/me', { cookie: s1.cookie })).j.user && (await req('GET', '/api/me', { cookie: s2.cookie })).j.user);
  const tr = await req('PUT', '/api/meu-perfil', { cookie: s1.cookie, body: { senhaAtual: 'abc12345', novaSenha: 'novasenha99' } });
  assert.ok(tr.j.user, JSON.stringify(tr.j));
  assert.ok((await req('GET', '/api/me', { cookie: s1.cookie })).j.user, 'sessão atual deve continuar'); assert.strictEqual((await req('GET', '/api/me', { cookie: s2.cookie })).j.user, null); t('trocar a senha derruba as outras sessões e mantém a atual');
  const s3 = await login('bia', 'novasenha99', '10.1.1.3');
  await req('PUT', '/api/admin/atendentes/' + bia.id, { cookie: A, body: { nome: 'Bia', usuario: 'bia', senha: 'outrasenha88' } });
  assert.strictEqual((await req('GET', '/api/me', { cookie: s3.cookie })).j.user, null); t('o admin redefinir a senha derruba as sessões abertas da pessoa');
  void anaId;

  console.log('seguranca: ok');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignora */ } });
