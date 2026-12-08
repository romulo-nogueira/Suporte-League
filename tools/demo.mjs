// Carrega dados FICTÍCIOS de demonstração num servidor em execução.
// Uso: node tools/demo.mjs [http://localhost:3000] [usuario-admin] [senha-admin]
const [base = 'http://localhost:3000', adm = 'admin', senha = 'admin123'] = process.argv.slice(2);
let cookie = '';
async function call(m, p, b) {
  const r = await fetch(base + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', cookie }, body: b && JSON.stringify(b) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.erro); return j;
}
await call('POST', '/login', { usuario: adm, senha });
const time = [['Ana Souza', 'ana', '🦊', '#1FA463'], ['Bruno Lima', 'bruno', '🐼', '#2F6FDE'], ['Carla Dias', 'carla', '🦁', '#E08A00'], ['Diego Alves', 'diego', '🐙', '#8A63D2'], ['Elisa Ramos', 'elisa', '🦄', '#C2417B'], ['Felipe Costa', 'felipe', '🐬', '#18A0B0']];
const ids = [];
for (const [nome, usuario, emoji, cor] of time) ids.push((await call('POST', '/admin/atendentes', { nome, usuario, senha: 'abc123', avatar: { emoji, cor } })).user.id);
const hoje = new Date(), dias = [];
for (let d = new Date(hoje); dias.length < 16; d.setDate(d.getDate() - 1)) if (d.getDay() % 6) dias.unshift(d.toISOString().slice(0, 10));
dias.forEach((data, di) => ids.forEach((id, i) => {
  const n = (di * 7 + i * 13) % 5;
  call('PUT', '/admin/lancamentos', { data, userId: id, tmaSeg: 300 + i * 25 + n * 10, notas: { 5: 6 + i + n, 4: 4 + n % 3, 3: n % 2, 2: 0, 1: i === 5 && n === 4 ? 2 : 0 }, fcr: 72 + i * 2 + n * 2, atend: 40 + i * 3 + di }).catch(e => console.error(e.message));
}));
console.log('Demonstração carregada: atendentes ' + time.map(t => t[1]).join(', ') + ' (senha abc123).');
