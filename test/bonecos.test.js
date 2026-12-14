'use strict';
const assert = require('assert');
const B = require('../public/js/bonecos.js');
assert.ok(B.LISTA.length >= 26, 'pelo menos 26 bonecos');
for (const id of ['princesa', 'rainha', 'fada', 'sereia', 'bruxa', 'guerreira', 'superheroina', 'cientista', 'popstar', 'gamergirl']) assert.ok(B.ehBoneco(id), 'boneco feminino: ' + id);
for (const id of B.LISTA) {
  assert.ok(B.nomeDe(id), 'tem nome: ' + id);
  const x = B.svg(id);
  assert.ok(x.startsWith('<svg') && x.endsWith('</svg>'), 'svg completo: ' + id);
  assert.ok(!/<script|on\w+=|javascript:|href=/i.test(x), 'svg sem script nem links: ' + id);
  assert.strictEqual((x.match(/</g) || []).length, (x.match(/>/g) || []).length, 'marcação equilibrada: ' + id);
}
assert.ok(!B.ehBoneco('__proto__') && !B.ehBoneco('toString') && !B.ehBoneco(null) && B.ehBoneco('ninja'), 'só ids da lista valem');
assert.strictEqual(B.svg('nao-existe'), '');
console.log('bonecos: ok');
