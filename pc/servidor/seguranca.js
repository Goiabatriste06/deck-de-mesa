import { execFile } from 'node:child_process';

// O Deck não precisa de privilégio de administrador. Rodando como administrador, um atalho
// abriria programas com poderes demais; por isso o app avisa. `net session` só funciona elevado.
export function ehAdministrador() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((ok) => {
    execFile('net', ['session'], { windowsHide: true, timeout: 5000 }, (erro) => ok(!erro));
  });
}
