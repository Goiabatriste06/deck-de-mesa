// Bateria dos aparelhos Bluetooth ligados ao PC. Só o tipo (pelo nome) e a porcentagem vão para o celular.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const MAXIMO = 4;

// O nome diz o tipo; se não der para saber, aparece o símbolo do Bluetooth.
const TIPOS = [
  ['controle', /controller|gamepad|xbox|dualsense|dualshock|joy-?con|wireless controller|controle|joystick/i],
  ['fone', /head(set|phone)|fone|buds|airpods|earbud|earphone|wh-|wf-|jabra|galaxy buds|pods/i],
  ['caixa', /speaker|caixa de som|soundbar|boombox|soundlink|homepod|echo (dot|pop|studio)|jbl (flip|charge|go|boombox|xtreme|clip|pulse)|marshall|ue (boom|megaboom|wonderboom)/i],
  ['mouse', /mouse|mx (master|anywhere)|trackball|trackpad|razer (viper|deathadder|basilisk)|g\d{3} /i],
  ['teclado', /keyboard|teclado|keys|k\d{3}\b/i],
];
export const classificar = (nome) => TIPOS.find(([, regra]) => regra.test(nome))?.[0] ?? 'bluetooth';

export function interpretar(saida) {
  let bruto;
  try { bruto = JSON.parse(String(saida).trim()); } catch { return []; }
  return [bruto].flat()
    .filter((x) => x && typeof x.nome === 'string' && Number.isInteger(x.nivel) && x.nivel >= 0 && x.nivel <= 100)
    .map((x) => ({ tipo: classificar(x.nome), nivel: x.nivel }))
    .sort((a, b) => a.nivel - b.nivel)
    .slice(0, MAXIMO);
}

let lista = [];
let lendo = false;

function ler() {
  if (lendo) return;
  lendo = true;
  const script = fs.readFileSync(path.join(RAIZ, 'bluetooth.ps1'), 'utf8');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 25000 }, (erro, saida) => {
    lendo = false;
    if (!erro) lista = interpretar(saida);
  });
}

export function iniciarBluetooth() {
  if (process.platform !== 'win32') return () => {};
  ler();
  const relogio = setInterval(ler, 20_000);
  return () => clearInterval(relogio);
}

export const lerBluetooth = () => lista;
export const lerBluetoothAgora = () => new Promise((ok) => {
  if (process.platform !== 'win32') return ok([]);
  const script = fs.readFileSync(path.join(RAIZ, 'bluetooth.ps1'), 'utf8');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 25000 }, (erro, saida) => ok(erro ? null : interpretar(saida)));
});

// Diagnóstico para o app do PC: mostra o que o Windows sabe de cada aparelho. Os nomes só aparecem no PC.
export const diagnosticarBluetooth = () => new Promise((ok) => {
  if (process.platform !== 'win32') return ok([]);
  const script = fs.readFileSync(path.join(RAIZ, 'bluetooth-diag.ps1'), 'utf8');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 30000 }, (erro, saida) => {
    if (erro) return ok(null);
    try {
      ok([JSON.parse(String(saida).trim())].flat().filter((x) => x && typeof x.nome === 'string').map((x) => ({
        nome: x.nome.slice(0, 80), tipo: x.tipo === 'le' ? 'le' : 'classico',
        conectado: typeof x.conectado === 'boolean' ? x.conectado : null,
        bateria: Number.isInteger(x.bateria) ? x.bateria : null,
        origem: typeof x.origem === 'string' ? x.origem.slice(0, 60) : null,
        nos: Number.isInteger(x.nos) ? x.nos : 0,
        candidatos: [x.candidatos].flat().filter((c) => typeof c === 'string').map((c) => c.slice(0, 110)).slice(0, 14),
      })));
    } catch { ok(null); }
  });
});
