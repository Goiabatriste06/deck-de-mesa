// Baixa o Sunshine para Windows (release oficial do LizardByte, GPL-3.0) e coloca em pc/sunshine-bin,
// de onde o instalador o leva para resources/sunshine. Roda antes do empacotamento.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const destino = path.join(raiz, 'sunshine-bin');
const tag = process.env.SUNSHINE_TAG; // opcional: fixa uma versão
const cab = { 'user-agent': 'deck-de-mesa', accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };

if (fs.existsSync(path.join(destino, 'sunshine.exe')) && !process.env.SUNSHINE_REFAZER) { console.log('Sunshine já está em sunshine-bin'); process.exit(0); }

const url = `https://api.github.com/repos/LizardByte/Sunshine/releases/${tag ? `tags/${tag}` : 'latest'}`;
const rel = await (await fetch(url, { headers: cab })).json();
if (!rel.assets) throw new Error(`release do Sunshine não encontrada: ${rel.message ?? ''}`);
// pacote portátil/lite para Windows 64 bits (o nome mudou entre versões), nunca o de símbolos de depuração
const asset = rel.assets.find((a) => /^Sunshine-Windows-AMD64.*\.zip$/i.test(a.name) && !/debug/i.test(a.name));
if (!asset) throw new Error(`sem pacote .zip do Windows. Arquivos: ${rel.assets.map((a) => a.name).join(', ')}`);
console.log(`Sunshine ${rel.tag_name}: ${asset.name}`);

const zip = path.join(raiz, 'sunshine.zip');
const r = await fetch(asset.browser_download_url, { headers: { 'user-agent': 'deck-de-mesa' }, redirect: 'follow' });
if (!r.ok) throw new Error(`download falhou: ${r.status}`);
fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
const sha = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
console.log(`sha256 ${sha}`);

fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(destino, { recursive: true });
execFileSync('tar', ['-xf', zip, '-C', destino], { stdio: 'inherit' });
fs.rmSync(zip);

// alguns pacotes vêm dentro de uma pasta: sobe o conteúdo um nível
if (!fs.existsSync(path.join(destino, 'sunshine.exe'))) {
  const sub = fs.readdirSync(destino).map((n) => path.join(destino, n)).find((p) => fs.existsSync(path.join(p, 'sunshine.exe')));
  if (!sub) throw new Error('sunshine.exe não está no pacote');
  for (const n of fs.readdirSync(sub)) fs.renameSync(path.join(sub, n), path.join(destino, n));
}
fs.writeFileSync(path.join(destino, 'VERSAO-SUNSHINE.txt'), `Sunshine ${rel.tag_name}\nsha256 do pacote: ${sha}\nFonte: https://github.com/LizardByte/Sunshine (GPL-3.0)\n`);
console.log('Sunshine pronto em sunshine-bin');
