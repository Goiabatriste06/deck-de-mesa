// Coleta os dados do PC e o clima. Nada aqui recebe informação vinda do celular.
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';

// Cidade do clima. Começa em São Paulo e a pessoa troca nos Ajustes do app do PC.
export const LOCAL_PADRAO = { nome: 'São Paulo, SP', lat: -23.5505, lon: -46.6333 };
let local = LOCAL_PADRAO;

export function definirLocal(novo) {
  if (!Number.isFinite(novo?.lat) || !Number.isFinite(novo?.lon) || Math.abs(novo.lat) > 90 || Math.abs(novo.lon) > 180) return false;
  local = { nome: String(novo.nome ?? '').slice(0, 80), lat: novo.lat, lon: novo.lon };
  estado.clima = null;
  buscarClima();
  return true;
}

export async function buscarCidades(nome) {
  const texto = String(nome ?? '').trim().slice(0, 60);
  if (texto.length < 2) return [];
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(texto)}&count=6&language=pt`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return (j.results ?? []).map((c) => ({
    nome: [c.name, c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude,
  }));
}

const estado = { cpu: null, gpu: null, rede: null, clima: null };

// ---------- CPU ----------
let anterior = os.cpus();
function medirCpu() {
  const atual = os.cpus();
  let ocioso = 0;
  let total = 0;
  atual.forEach((c, i) => {
    const antes = anterior[i]?.times;
    if (!antes) return;
    for (const k of Object.keys(c.times)) total += c.times[k] - antes[k];
    ocioso += c.times.idle - antes.idle;
  });
  anterior = atual;
  if (total > 0) estado.cpu = Math.round(100 * (1 - ocioso / total));
}

// ---------- GPU e rede (Windows) ----------
// Usa classes WMI, que têm o mesmo nome em Windows de qualquer idioma.
const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$placasVideo = @(Get-CimInstance Win32_VideoController)
$fisica = $placasVideo | Where-Object { $_.PNPDeviceID -like 'PCI*' } | Select-Object -First 1
if (-not $fisica) { $fisica = $placasVideo | Where-Object { $_.Name -notmatch 'Parsec|Virtual|Remote|Basic' } | Select-Object -First 1 }
$nome = $fisica.Name
while (Get-Process -Id ${process.pid}) {
  $motores = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine
  $uso = $null
  if ($motores) {
    $uso = ($motores | Group-Object { $_.Name -replace '^pid_\\d+_', '' } |
      ForEach-Object { ($_.Group | Measure-Object UtilizationPercentage -Sum).Sum } |
      Measure-Object -Maximum).Maximum
  }
  $placas = Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface
  $desce = ($placas | Measure-Object BytesReceivedPersec -Sum).Sum
  $sobe = ($placas | Measure-Object BytesSentPersec -Sum).Sum
  @{ gpuNome = $nome; gpu = $uso; desce = $desce; sobe = $sobe } | ConvertTo-Json -Compress
  Start-Sleep -Seconds 2
}`;

let nvidia = null;
function medirNvidia() {
  execFile('nvidia-smi',
    ['--query-gpu=name,utilization.gpu,temperature.gpu,power.draw', '--format=csv,noheader,nounits'],
    { timeout: 3000, windowsHide: true },
    (erro, saida) => {
      if (erro) { if (erro.code === 'ENOENT') clearInterval(relogioNvidia); return; }
      const [nome, uso, temp, watts] = saida.split('\n')[0].split(',').map((s) => s.trim());
      const n = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
      nvidia = { nome, uso: n(uso), temp: n(temp), watts: n(watts) };
    });
}
let relogioNvidia;

function iniciarWindows() {
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { windowsHide: true });
  let resto = '';
  ps.stdout.on('data', (d) => {
    const linhas = (resto + d).split('\n');
    resto = linhas.pop();
    for (const linha of linhas) {
      try {
        const j = JSON.parse(linha);
        estado.rede = j.desce == null ? null : { desce: j.desce, sobe: j.sobe };
        estado.gpu = nvidia ?? { nome: j.gpuNome, uso: j.gpu == null ? null : Math.min(100, Math.round(j.gpu)), temp: null, watts: null };
      } catch {}
    }
  });
  ps.on('error', () => console.log('  Nao consegui abrir o PowerShell: GPU e rede ficam sem dados.'));
  ps.on('exit', () => { estado.rede = null; estado.gpu = null; });
  process.on('exit', () => ps.kill());
}

// ---------- clima (Open-Meteo, sem chave) ----------
async function buscarClima() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${local.lat}&longitude=${local.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code' +
    '&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    estado.clima = {
      temp: Math.round(j.current.temperature_2m),
      sensacao: Math.round(j.current.apparent_temperature),
      codigo: j.current.weather_code,
      max: Math.round(j.daily.temperature_2m_max[0]),
      min: Math.round(j.daily.temperature_2m_min[0]),
      quando: Date.now(),
    };
  } catch (e) {
    console.log(`  Clima indisponivel: ${e.message}`);
    if (estado.clima && Date.now() - estado.clima.quando > 60 * 60 * 1000) estado.clima = null;
  }
}

export function iniciarSensores(localSalvo) {
  if (localSalvo) definirLocal(localSalvo);
  setInterval(medirCpu, 2000);
  if (process.platform === 'win32') {
    relogioNvidia = setInterval(medirNvidia, 2000);
    medirNvidia();
    iniciarWindows();
  }
  buscarClima();
  setInterval(buscarClima, 10 * 60 * 1000);
}

export function lerSensores() {
  return {
    pc: os.hostname(),
    cpu: { uso: estado.cpu, nome: os.cpus()[0]?.model.trim() ?? '', nucleos: os.cpus().length },
    gpu: estado.gpu,
    ram: { usada: os.totalmem() - os.freemem(), total: os.totalmem() },
    rede: estado.rede,
    clima: estado.clima,
  };
}
