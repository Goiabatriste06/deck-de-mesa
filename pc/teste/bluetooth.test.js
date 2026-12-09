import assert from 'node:assert/strict';
import { classificar, interpretar } from '../servidor/bluetooth.js';

assert.equal(classificar('Xbox Wireless Controller'), 'controle');
assert.equal(classificar('Logitech MX Master 3S'), 'mouse');
assert.equal(classificar('WH-1000XM5'), 'fone');
assert.equal(classificar('JBL Tune Buds'), 'fone');
assert.equal(classificar('Teclado Bluetooth'), 'teclado');
assert.equal(classificar('JBL Flip 6'), 'caixa');
assert.equal(classificar('JBL Tune Buds'), 'fone');
assert.equal(classificar('Coisa Estranha'), 'bluetooth');

// o nome do aparelho não sai da lista: só tipo e porcentagem
const r = interpretar('[{"nome":"Meu Fone Buds","nivel":80},{"nome":"Mouse X","nivel":15},{"nome":"ruim","nivel":150},{"nome":5,"nivel":10}]');
assert.deepEqual(r, [{ tipo: 'mouse', nivel: 15 }, { tipo: 'fone', nivel: 80 }]);
assert.deepEqual(interpretar('{"nome":"Controle","nivel":55}'), [{ tipo: 'controle', nivel: 55 }], 'um só aparelho vem sem lista no PowerShell');
assert.deepEqual(interpretar('[]'), []);
assert.deepEqual(interpretar('lixo'), []);
assert.equal(interpretar(JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ nome: 'Mouse ' + i, nivel: i })))).length, 4);
console.log('bluetooth: todos os testes passaram');
