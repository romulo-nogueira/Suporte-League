// Carrega dados FICTÍCIOS de demonstração num servidor em execução.
// Uso: node tools/demo.mjs [http://localhost:3000] [usuario-admin] [senha-admin]
// Para apagar tudo que foi criado aqui: node tools/demo.mjs <url> <admin> <senha> --remover
// (também dá para excluir cada atendente fictício em Painel de controle → Atendentes).
// A senha dos atendentes fictícios pode ser trocada com a variável DEMO_SENHA (padrão: abc12345).
const args = process.argv.slice(2), remover = args.includes('--remover');
const [base = 'http://localhost:3000', adm = 'admin', senha = 'admin123'] = args.filter(a => a !== '--remover');
const senhaDemo = process.env.DEMO_SENHA || 'abc12345';
let cookie = '';
async function call(m, p, b) {
  const r = await fetch(base + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', cookie }, body: b && JSON.stringify(b) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.erro); return j;
}
await call('POST', '/login', { usuario: adm, senha });
const time = [['Ana Souza', 'ana', 'Aninha', '🦸', '#1FA463'], ['Bruno Lima', 'bruno', 'Brunão', '🥷', '#2F6FDE'], ['Carla Dias', 'carla', 'CarlaFlash', '👑', '#E08A00'], ['Diego Alves', 'diego', 'DiegoPro', '🤖', '#8A63D2'], ['Elisa Ramos', 'elisa', 'Eli', '🤩', '#C2417B'], ['Felipe Costa', 'felipe', 'Felps', '💎', '#18A0B0'],
  ['Gabriela Nunes', 'gabriela', 'Gabi', '⚔️', '#D9534F'], ['Heitor Martins', 'heitor', 'Heitor10', '💪', '#6B8E23'], ['Isabela Rocha', 'isabela', 'Isa', '🧙', '#7B68EE'], ['João Pedro Lopes', 'joaopedro', 'JP', '🧛', '#2E8B8B'], ['Karina Teixeira', 'karina', 'Kah', '☄️', '#E75480'], ['Lucas Moreira', 'lucas', 'Lukinha', '🛡️', '#3C8D2F'],
  ['Marina Araújo', 'marina', 'Mari', '🏆', '#B8860B'], ['Nicolas Freitas', 'nicolas', 'Nick', '🚀', '#4169E1'], ['Olívia Barros', 'olivia', 'Oli', '😎', '#C71585'], ['Paulo Cardoso', 'paulo', 'PauloX', '🥊', '#1E90FF'], ['Queila Mendes', 'queila', 'Queen', '⚡', '#DAA520'], ['Rafael Pires', 'rafael', 'Rafa', '👾', '#2F4F4F'],
  ['Sofia Batista', 'sofia', 'Sofi', '🎸', '#FF7F50'], ['Thiago Ribeiro', 'thiago', 'Thigas', '🎧', '#5F9EA0']];
if (remover) {
  const { atendentes } = await call('GET', '/admin/atendentes');
  const nomes = time.map(t => t[1]);
  let n = 0;
  for (const a of atendentes.filter(a => nomes.includes(a.usuario))) { await call('DELETE', '/admin/atendentes/' + a.id); n++; }
  console.log('Removidos ' + n + ' atendentes fictícios (e seus lançamentos/comentários).');
  process.exit(0);
}
const ids = [];
for (const [nome, usuario, apelido, emoji, cor] of time) ids.push((await call('POST', '/admin/atendentes', { nome, apelido, usuario, senha: senhaDemo, avatar: { emoji, cor } })).user.id);
const hoje = new Date(), dias = [];
for (let d = new Date(hoje); dias.length < 16; d.setDate(d.getDate() - 1)) if (d.getDay() % 6) dias.unshift(d.toISOString().slice(0, 10));
dias.forEach((data, di) => ids.forEach((id, i) => {
  const n = (di * 7 + i * 13) % 5;
  call('PUT', '/admin/lancamentos', { data, userId: id, tmaSeg: 300 + (i * 37) % 200 + n * 10, notas: { 5: 6 + (i % 7) + n, 4: 4 + n % 3, 3: n % 2, 2: 0, 1: i === 5 && n === 4 ? 2 : 0 }, fcr: Math.min(98, 60 + (i * 5) % 35 + n * 2), atend: 40 + (i % 9) * 3 + di, registros: Math.round((40 + (i % 9) * 3 + di) * (0.88 + ((i * 7 + n) % 12) / 100)) }).catch(e => console.error(e.message));
}));
console.log('Demonstração carregada: atendentes ' + time.map(t => t[1]).join(', ') + ' (senha ' + senhaDemo + ').');
