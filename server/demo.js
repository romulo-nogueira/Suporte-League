'use strict';
/* Dados FICTÍCIOS de demonstração, carregados e removidos pelo administrador (Painel de controle → Atendentes).
 * Os atendentes criados aqui levam a marca `demo: true`: só eles são apagados em "Remover demonstração",
 * então os dados reais nunca são tocados. */
const crypto = require('crypto');

const TIME = [
  ['Ana Souza', 'ana', 'Aninha', '🦸', '#1FA463'], ['Bruno Lima', 'bruno', 'Brunão', '🥷', '#2F6FDE'], ['Carla Dias', 'carla', 'CarlaFlash', '👑', '#E08A00'],
  ['Diego Alves', 'diego', 'DiegoPro', '🤖', '#8A63D2'], ['Elisa Ramos', 'elisa', 'Eli', '🤩', '#C2417B'], ['Felipe Costa', 'felipe', 'Felps', '💎', '#18A0B0'],
  ['Gabriela Nunes', 'gabriela', 'Gabi', '⚔️', '#D9534F'], ['Heitor Martins', 'heitor', 'Heitor10', '💪', '#6B8E23'], ['Isabela Rocha', 'isabela', 'Isa', '🧙', '#7B68EE'],
  ['João Pedro Lopes', 'joaopedro', 'JP', '🧛', '#2E8B8B'], ['Karina Teixeira', 'karina', 'Kah', '☄️', '#E75480'], ['Lucas Moreira', 'lucas', 'Lukinha', '🛡️', '#3C8D2F'],
  ['Marina Araújo', 'marina', 'Mari', '🏆', '#B8860B'], ['Nicolas Freitas', 'nicolas', 'Nick', '🚀', '#4169E1'], ['Olívia Barros', 'olivia', 'Oli', '😎', '#C71585'],
  ['Paulo Cardoso', 'paulo', 'PauloX', '🥊', '#1E90FF'], ['Queila Mendes', 'queila', 'Queen', '⚡', '#DAA520'], ['Rafael Pires', 'rafael', 'Rafa', '👾', '#2F4F4F'],
  ['Sofia Batista', 'sofia', 'Sofi', '🎸', '#FF7F50'], ['Thiago Ribeiro', 'thiago', 'Thigas', '🎧', '#5F9EA0'],
];
const RECADOS = [
  'Bora bater a meta da semana, time! 💪', 'Parabéns a todos pelo CSAT de ontem! 🎉', 'Quem topa a missão extra de FCR?',
  'Dica: confirmar a solução com o cliente antes de encerrar ajuda no FCR.', 'Ótimo trabalho no plantão do fim de semana! 👏',
];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function demoUsers(store) { return (await store.d.listUsers()).filter(u => u.papel === 'atendente' && u.demo); }

async function carregarDemo(store) {
  if ((await demoUsers(store)).length) return { erro: 'Os dados de demonstração já estão carregados.' };
  for (const [, usuario] of TIME) if (await store.userByLogin(usuario)) return { erro: `O usuário "${usuario}" já existe: remova-o antes de carregar a demonstração.` };
  const senha = 'demo' + crypto.randomInt(100000, 999999);
  const ids = [];
  for (const [nome, usuario, apelido, emoji, cor] of TIME) {
    const r = await store.criarUsuario({ nome, apelido, usuario, senha, avatar: { emoji, cor } });
    if (r.erro) { await removerDemo(store); return { erro: r.erro }; }
    const u = await store.userById(r.user.id);
    await store._gravarUser({ ...u, demo: true });
    ids.push(u.id);
  }
  const dias = [];
  for (let d = new Date(); dias.length < 16; d.setDate(d.getDate() - 1)) if (d.getDay() % 6) dias.unshift(iso(d));
  for (let di = 0; di < dias.length; di++) for (let i = 0; i < ids.length; i++) {
    const n = (di * 7 + i * 13) % 5;
    await store.lancar(dias[di], ids[i], {
      tmaSeg: 300 + (i * 37) % 200 + n * 10,
      notas: { 5: 6 + (i % 7) + n, 4: 4 + n % 3, 3: n % 2, 2: 0, 1: i === 5 && n === 4 ? 2 : 0 },
      fcr: Math.min(98, 60 + (i * 5) % 35 + n * 2), atend: 40 + (i % 9) * 3 + di, registros: Math.round((40 + (i % 9) * 3 + di) * (0.88 + ((i * 7 + n) % 12) / 100)),
    });
  }
  for (let k = 0; k < RECADOS.length; k++) await store.criarComentario(await store.userById(ids[k * 3]), RECADOS[k]);
  return { ok: true, criados: ids.length, senha };
}

async function removerDemo(store) {
  let n = 0;
  for (const u of await demoUsers(store)) { await store.excluirAtendente(u.id); n++; }
  return { ok: true, removidos: n };
}

module.exports = { carregarDemo, removerDemo, demoUsers };
