import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { interpretar, lerNotificacoes, fontesVistas, filtrar, bloqueadoPeloWindows } from '../servidor/emails.js';

const toast = (textos, atribuicao = '') => `<toast><visual><binding template="ToastGeneric">${textos.map((t) => `<text>${t}</text>`).join('')}${atribuicao ? `<text placement="attribution">${atribuicao}</text>` : ''}</binding></visual></toast>`;

// Outlook novo: remetente e assunto, sem o corpo
const novo = interpretar(toast(['Maria Silva', 'Pátio &amp; docas &#233; hoje', 'corpo secreto']), 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows');
assert.deepEqual(novo, { de: 'Maria Silva', assunto: 'Pátio & docas é hoje' });

// Outlook pelo site, no navegador: reconhecido pela origem
assert.equal(interpretar(toast(['João', 'Relatório\ncorpo'], 'outlook.office.com'), 'Opera.exe').assunto, 'Relatório');

// fontes marcadas pelo dono (por exemplo, o Outlook da empresa em outro endereço)
const empresa = toast(['Chefe', 'Reunião'], 'mail.empresa.com.br');
assert.equal(interpretar(empresa, 'Opera.exe'), null);
assert.deepEqual(interpretar(empresa, 'Opera.exe', [{ app: 'Opera.exe', origem: 'mail.empresa.com.br' }]), { de: 'Chefe', assunto: 'Reunião' });
assert.equal(interpretar(empresa, 'Chrome', [{ app: 'Opera.exe', origem: 'mail.empresa.com.br' }]), null, 'marca vale só para o programa e a origem exatos');

// outras notificações não entram, nem site que só imita o nome
assert.equal(interpretar(toast(['Promo', 'x'], 'loja.com'), 'Chrome'), null);
assert.equal(interpretar(toast(['Golpe', 'x'], 'outlook.office.com.golpe.net'), 'Chrome'), null);
assert.equal(interpretar(toast(['Fulano', 'olá outlook.office.com']), 'MSTeams'), null);

// leitura de um banco no mesmo formato do Windows
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-mail-'));
const arquivo = path.join(pasta, 'wpndatabase.db');
const db = new DatabaseSync(arquivo);
db.exec(`CREATE TABLE NotificationHandler (RecordId INTEGER PRIMARY KEY, PrimaryId TEXT);
  CREATE TABLE Notification (Id INTEGER, HandlerId INTEGER, Type TEXT, Payload BLOB, ArrivalTime INTEGER);
  INSERT INTO NotificationHandler VALUES (1, 'Microsoft.Office.OUTLOOK.EXE.15'), (2, 'Spotify');`);
const filetime = (ms) => (BigInt(ms) + 11644473600000n) * 10000n;
const por = db.prepare('INSERT INTO Notification VALUES (?, ?, ?, ?, ?)');
por.run(10, 1, 'toast', Buffer.from(toast(['Ana', 'Primeiro'])), filetime(1_000_000));
por.run(11, 1, 'toast', Buffer.from(toast(['Beto', 'Segundo'])), filetime(2_000_000));
por.run(12, 2, 'toast', Buffer.from(toast(['Música', 'x'])), filetime(3_000_000));
db.close();
const lista = lerNotificacoes(arquivo);
assert.deepEqual(lista.map((e) => [e.de, e.quando]), [['Beto', 2_000_000], ['Ana', 1_000_000]]);
assert.ok(lista[0].id !== lista[1].id);

// o que sai para o celular respeita a escolha de privacidade
assert.equal(filtrar(lista, 'remetente')[0].assunto, '');
assert.equal(filtrar(lista, 'completo')[0].assunto, 'Segundo');
assert.deepEqual(filtrar(lista, 'desligado'), []);

// diagnóstico: mostra programa e origem, nunca o texto
const fontes = fontesVistas(arquivo);
assert.ok(fontes.length >= 1 && fontes.every((f) => typeof f.app === 'string' && f.qtd > 0));
assert.ok(!JSON.stringify(fontes).includes('Segundo'), 'o diagnóstico não vaza o conteúdo');

// a chave de privacidade do Windows manda
assert.equal(bloqueadoPeloWindows(['    Value    REG_SZ    Allow', '']), false);
assert.equal(bloqueadoPeloWindows(['    Value    REG_SZ    Allow', '    Value    REG_SZ    Deny']), true);

fs.rmSync(pasta, { recursive: true, force: true });
console.log('e-mails: todos os testes passaram');

// atalhos antigos: "Registrar bug" vira Obsidian e o resto fica como está
const { definirPasta, lerAtalhos } = await import('../servidor/controle.js');
const velha = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-atalhos-'));
fs.writeFileSync(path.join(velha, 'atalhos.json'), JSON.stringify([
  { id: 'bug', nome: 'Registrar bug', tipo: 'bug' }, { id: 'teams', nome: 'Meu Teams', tipo: 'abrir', alvo: 'msteams:' },
]));
definirPasta(velha);
const migrados = lerAtalhos();
assert.deepEqual(migrados.slice(0, 2).map((a) => [a.id, a.nome, a.alvo]), [['bug', 'Obsidian', 'obsidian://open'], ['teams', 'Meu Teams', 'msteams:']]);
assert.deepEqual(migrados.slice(2).map((a) => a.id), ['jogar', 'steam', 'roblox', 'fecharjogo'], 'botões de jogo entram no fim, sem mexer no resto');
fs.rmSync(velha, { recursive: true, force: true });
console.log('atalhos: migração ok');
