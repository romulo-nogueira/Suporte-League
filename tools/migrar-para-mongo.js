'use strict';
/* Copia os dados do arquivo JSON local (DATA_DIR/db.json) para o MongoDB (MONGODB_URI / MONGODB_DB).
 * Pode rodar mais de uma vez: regrava por id/data, não duplica. Não apaga nada no MongoDB.
 *   npm run migrar            (usa DATA_DIR, padrão ./data)
 *   node --env-file=.env tools/migrar-para-mongo.js */
const JsonDriver = require('../server/drivers/json.js');
const MongoDriver = require('../server/drivers/mongo.js');

(async () => {
  if (!process.env.MONGODB_URI) { console.error('Defina MONGODB_URI (string de conexão do MongoDB Atlas). Veja o README.'); process.exit(1); }
  const origem = new JsonDriver();
  const fs = require('fs');
  if (!fs.existsSync(origem.file)) { console.error('Arquivo não encontrado: ' + origem.file); process.exit(1); }
  await origem.init();
  const destino = new MongoDriver(process.env.MONGODB_URI, process.env.MONGODB_DB || 'ranking');
  await destino.init();

  const users = await origem.listUsers(), configs = await origem.listConfigs(), entries = await origem.listEntries(), bonus = await origem.listBonus();
  for (const u of users) await destino.saveUser(u);
  for (const c of configs) await destino.saveConfig(c);
  for (const e of entries) await destino.saveEntry(e);
  for (const b of bonus) await destino.saveBonus(b);

  console.log(`Migrado para o banco "${destino.dbName}": ${users.length} usuários, ${configs.length} versões de metas, ${entries.length} lançamentos, ${bonus.length} bônus.`);
  await destino.close();
})().catch(e => { console.error('Falha na migração:', e.message); process.exit(1); });
