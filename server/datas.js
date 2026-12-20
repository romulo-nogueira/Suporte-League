'use strict';
/* Data de hoje (fuso do servidor) em 'YYYY-MM-DD'. */
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

module.exports = { hoje };
