'use strict';
/* Senhas: hash (scrypt), conferência, senha temporária e tamanho mínimo. */
const crypto = require('crypto');

function hashSenha(senha, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(senha), salt, 64).toString('hex') };
}
function confereSenha(senha, u) {
  const h = crypto.scryptSync(String(senha), u.salt, 64);
  const ref = Buffer.from(u.hash, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}

/** Confere a senha sem bloquear o servidor (scrypt assíncrono). Sem usuário, compara com um hash falso: o tempo de resposta
 *  é o mesmo e não revela quais logins existem. */
const FALSO = { salt: crypto.randomBytes(16).toString('hex'), hash: crypto.randomBytes(64).toString('hex') };
function confereSenhaAsync(senha, u) {
  const alvo = u || FALSO;
  return new Promise(ok => crypto.scrypt(String(senha), alvo.salt, 64, (err, h) => {
    const ref = Buffer.from(alvo.hash, 'hex');
    ok(!err && !!u && h.length === ref.length && crypto.timingSafeEqual(h, ref));
  }));
}
/** Senha temporária: 10 caracteres aleatórios, sem os que se confundem (0/O, 1/l/I) para ficar fácil de ditar e digitar. */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const gerarSenhaTemp = () => Array.from({ length: 10 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
/** Tamanho mínimo da senha: o administrador tem acesso a tudo, então a exigência é maior. */
const SENHA_MIN = { admin: 10, atendente: 8 };
const msgSenha = papel => `A senha precisa ter pelo menos ${SENHA_MIN[papel] || 8} caracteres.`;

module.exports = { hashSenha, confereSenha, confereSenhaAsync, gerarSenhaTemp, SENHA_MIN, msgSenha };
