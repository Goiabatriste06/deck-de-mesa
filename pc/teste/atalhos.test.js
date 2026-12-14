// Atalhos avançados: passos com espera, texto pronto, pastas e criação pelo app do PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { definirPasta, lerAtalhos, criarAtalho, apagarAtalho, interpretarPassos, passoValido, passosValidos, executar } from '../servidor/controle.js';

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-atalhos-'));
definirPasta(pasta);
const inicial = lerAtalhos().length;

// botões de jogo vêm no padrão e entram em instalações antigas sem apagar o que o dono mudou
for (const id of ['jogar', 'steam', 'roblox', 'fecharjogo']) assert.ok(lerAtalhos().some((a) => a.id === id), `padrão tem ${id}`);
assert.equal(lerAtalhos().find((a) => a.id === 'fecharjogo').confirmar, true, 'fechar jogo pede confirmação');
assert.equal(passoValido({ tipo: 'fecharjogo' }), true);
{
  const velha = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-velha-'));
  fs.writeFileSync(path.join(velha, 'atalhos.json'), JSON.stringify([{ id: 'print', nome: 'Meu print', tipo: 'tecla', teclas: ['win', 'shift', 's'] }]));
  definirPasta(velha);
  const l = lerAtalhos();
  assert.equal(l.find((a) => a.id === 'print').nome, 'Meu print', 'o que o dono mudou fica');
  assert.ok(l.some((a) => a.id === 'fecharjogo') && l.some((a) => a.id === 'jogar'));
  definirPasta(pasta);
}

// passos
assert.equal(passoValido({ tipo: 'espera', ms: 500 }), true);
assert.equal(passoValido({ tipo: 'espera', ms: 20000 }), false, 'espera longa demais');
assert.equal(passoValido({ tipo: 'espera', ms: '500' }), false);
assert.equal(passoValido({ tipo: 'espera', ms: 5 }), false);
assert.equal(passoValido({ tipo: 'texto', texto: 'Olá,\nobrigado pelo contato.\tAtt.' }), true);
assert.equal(passoValido({ tipo: 'texto', texto: 'a\u0000b' }), false, 'caractere de controle');
assert.equal(passoValido({ tipo: 'texto', texto: 'x'.repeat(2001) }), false);
assert.equal(passoValido({ tipo: 'tecla' }), false, 'tecla sem teclas');
assert.equal(passosValidos(Array.from({ length: 21 }, () => ({ tipo: 'pausar' }))), false, 'passos demais');
assert.equal(passosValidos(Array.from({ length: 7 }, () => ({ tipo: 'espera', ms: 10000 }))), false, 'espera total acima de 60 s');
assert.equal(passosValidos([]), false);

// interpretação das linhas
const ok = interpretarPassos('abrir https://exemplo.com\nesperar 1,5\ntecla Ctrl+Shift+S\ntexto Bom dia!\nmic mudo\npausar');
assert.deepEqual(ok.passos, [
  { tipo: 'abrir', alvo: 'https://exemplo.com' }, { tipo: 'espera', ms: 1500 }, { tipo: 'tecla', teclas: ['ctrl', 'shift', 's'] },
  { tipo: 'texto', texto: 'Bom dia!' }, { tipo: 'mic', mudo: true }, { tipo: 'pausar' },
]);
assert.match(interpretarPassos('formatar c:').erro, /Linha 1/);
assert.match(interpretarPassos('abrir a\nesperar 99').erro, /Linha 2/);
assert.ok(interpretarPassos('').erro, 'vazio não vale');
assert.ok(interpretarPassos('mic talvez').erro);

// criação e remoção
assert.equal(criarAtalho({ nome: '', modo: 'abrir', valor: 'x' }).ok, false);
assert.equal(criarAtalho({ nome: 'A'.repeat(25), modo: 'abrir', valor: 'x' }).ok, false);
assert.equal(criarAtalho({ nome: 'Estranho', modo: 'apagar-tudo', valor: 'x' }).ok, false);
const site = criarAtalho({ nome: 'Meu site', modo: 'abrir', valor: 'https://exemplo.com' });
const resp = criarAtalho({ nome: 'Resposta', modo: 'texto', valor: 'Olá!\nTudo bem?' });
const seq = criarAtalho({ nome: 'Rotina', modo: 'sequencia', valor: 'esperar 0,6\nesperar 0,4' });
assert.ok(site.ok && resp.ok && seq.ok);
assert.equal(criarAtalho({ nome: 'Ruim', modo: 'sequencia', valor: 'esperar 1\nvirar-pirata' }).ok, false);
assert.equal(lerAtalhos().length, inicial + 3);
assert.ok(lerAtalhos().find((a) => a.id === seq.id).meu);

// pastas: só com botões que existem, sem pasta dentro de pasta
assert.equal(criarAtalho({ nome: 'Vazia', modo: 'pasta', itens: [] }).ok, false);
assert.equal(criarAtalho({ nome: 'Fantasma', modo: 'pasta', itens: ['nao-existe'] }).ok, false);
const pastaNova = criarAtalho({ nome: 'Suporte', modo: 'pasta', itens: [site.id, resp.id, resp.id, 'nao-existe'] });
assert.ok(pastaNova.ok);
assert.deepEqual(lerAtalhos().find((a) => a.id === pastaNova.id).itens, [site.id, resp.id], 'repetidos e inexistentes saem');
assert.equal(criarAtalho({ nome: 'Dentro', modo: 'pasta', itens: [pastaNova.id] }).ok, false, 'sem pasta dentro de pasta');
assert.equal((await executar(pastaNova.id)).ok, false, 'pasta não executa');

// apagar: só o que o dono criou; a pasta perde o item e some se esvaziar
assert.equal(apagarAtalho('print'), false, 'botão do app não se apaga');
assert.equal(apagarAtalho('nao-existe'), false);
assert.equal(apagarAtalho(site.id), true);
assert.deepEqual(lerAtalhos().find((a) => a.id === pastaNova.id).itens, [resp.id]);
assert.equal(apagarAtalho(resp.id), true);
assert.equal(lerAtalhos().some((a) => a.id === pastaNova.id), false, 'pasta vazia some');

// execução: sequência com espera responde na hora e roda no PC; repetir enquanto roda é recusado
const t0 = Date.now();
const r1 = await executar(seq.id);
assert.equal(r1.ok, true);
assert.ok(Date.now() - t0 < 500, 'não espera a sequência terminar');
assert.equal((await executar(seq.id)).ok, false, 'ainda está rodando');
await new Promise((ok) => setTimeout(ok, 1300));
assert.equal((await executar(seq.id)).ok, true, 'liberou depois de terminar');
await new Promise((ok) => setTimeout(ok, 1300));
assert.equal((await executar('nao-existe')).ok, false);

// atalho adulterado no arquivo não passa
const arq = path.join(pasta, 'atalhos.json');
const lista = JSON.parse(fs.readFileSync(arq, 'utf8'));
lista.push({ id: 'ruim', nome: 'Ruim', passos: [{ tipo: 'powershell', alvo: 'calc' }] });
fs.writeFileSync(arq, JSON.stringify(lista));
assert.equal((await executar('ruim')).ok, false);

console.log('atalhos avançados: todos os testes passaram');
process.exit(0);
