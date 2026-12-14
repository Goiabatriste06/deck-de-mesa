# Ajudante do Deck de Mesa: musica, volume, microfone, teclas e programas.
# Le um pedido (JSON) por linha e responde uma linha. Nunca executa texto vindo do celular.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p);
  int GetChannelCount(out int n);
  int SetMasterVolumeLevel(float db, Guid ctx); int SetMasterVolumeLevelScalar(float v, Guid ctx);
  int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float v);
  int SetChannelVolumeLevel(int c, float db, Guid ctx); int SetChannelVolumeLevelScalar(int c, float v, Guid ctx);
  int GetChannelVolumeLevel(int c, out float db); int GetChannelVolumeLevelScalar(int c, out float v);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, Guid ctx);
  int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
  int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
  int SetMasterVolume(float v, ref Guid ctx); int GetMasterVolume(out float v);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  int GetState(out int s);
  int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n);
  int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string n, ref Guid ctx);
  int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string p);
  int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string p, ref Guid ctx);
  int GetGroupingParam(out Guid g);
  int SetGroupingParam(ref Guid g, ref Guid ctx);
  int RegisterAudioSessionNotification(IntPtr n);
  int UnregisterAudioSessionNotification(IntPtr n);
  int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
  int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
  int GetProcessId(out uint pid);
  int IsSystemSoundsSession();
  int SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool o);
}
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  int GetCount(out int n);
  int GetSession(int i, out IAudioSessionControl2 s);
}
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  int GetAudioSessionControl(IntPtr a, int f, out IntPtr c);
  int GetSimpleAudioVolume(IntPtr a, int f, out IntPtr v);
  int GetSessionEnumerator(out IAudioSessionEnumerator e);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
public static class Deck {
  static IAudioEndpointVolume Ponto(int flow, int role) {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(flow, role, out d));
    var iid = typeof(IAudioEndpointVolume).GUID; object o;
    Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o));
    return (IAudioEndpointVolume)o;
  }
  public static int Volume() { float v; Marshal.ThrowExceptionForHR(Ponto(0, 1).GetMasterVolumeLevelScalar(out v)); return (int)Math.Round(v * 100); }
  public static void DefinirVolume(int v) { Marshal.ThrowExceptionForHR(Ponto(0, 1).SetMasterVolumeLevelScalar(v / 100f, Guid.Empty)); }
  public static bool MicMudo() { bool m; Marshal.ThrowExceptionForHR(Ponto(1, 2).GetMute(out m)); return m; }
  public static void DefinirMic(bool mudo) {
    for (int papel = 0; papel < 3; papel++) Marshal.ThrowExceptionForHR(Ponto(1, papel).SetMute(mudo, Guid.Empty));
  }
  // Volume por programa: cada programa tocando som tem uma "sessao" no Windows.
  static IAudioSessionEnumerator Sessoes_() {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));
    var iid = typeof(IAudioSessionManager2).GUID; object o;
    Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o));
    IAudioSessionEnumerator en; Marshal.ThrowExceptionForHR(((IAudioSessionManager2)o).GetSessionEnumerator(out en));
    return en;
  }
  // cada item: "pid;volume;mudo"
  public static string[] Sessoes() {
    var en = Sessoes_(); int n; en.GetCount(out n);
    var lista = new System.Collections.Generic.List<string>();
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 c; if (en.GetSession(i, out c) != 0) continue;
      int estado; c.GetState(out estado); if (estado == 2) continue;
      uint pid; c.GetProcessId(out pid); if (pid == 0) continue;
      var v = (ISimpleAudioVolume)c; float vol; bool mudo; v.GetMasterVolume(out vol); v.GetMute(out mudo);
      lista.Add(pid + ";" + (int)Math.Round(vol * 100) + ";" + (mudo ? "1" : "0"));
    }
    return lista.ToArray();
  }
  public static void DefinirApp(uint[] pids, int valor) {
    var en = Sessoes_(); int n; en.GetCount(out n); var ctx = Guid.Empty;
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 c; if (en.GetSession(i, out c) != 0) continue;
      uint pid; c.GetProcessId(out pid);
      if (Array.IndexOf(pids, pid) >= 0) ((ISimpleAudioVolume)c).SetMasterVolume(valor / 100f, ref ctx);
    }
  }
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool LockWorkStation();
  public static void Teclas(byte[] vks) {
    foreach (var k in vks) keybd_event(k, 0, 0, UIntPtr.Zero);
    for (int i = vks.Length - 1; i >= 0; i--) keybd_event(vks[i], 0, 2, UIntPtr.Zero);
  }
}
'@

# ---------- musica (controle de midia do proprio Windows) ----------
$sessoes = $null
$converter = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $converter = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
} catch {}

function Esperar($operacao, $tipo) {
  $tarefa = $converter.MakeGenericMethod($tipo).Invoke($null, @($operacao))
  if (-not $tarefa.Wait(2000)) { throw 'tempo esgotado' }
  $tarefa.Result
}

try {
  $tipoGerente = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $tipoDados = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
  $sessoes = Esperar ($tipoGerente::RequestAsync()) $tipoGerente
} catch {}

function Musica {
  try {
    $s = $sessoes.GetCurrentSession()
    if (-not $s) { return $null }
    $d = Esperar ($s.TryGetMediaPropertiesAsync()) $tipoDados
    $t = $s.GetTimelineProperties()
    $tocando = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing')
    $dur = $t.EndTime.TotalSeconds
    $pos = $t.Position.TotalSeconds
    # o Windows guarda a posicao do momento da ultima atualizacao do player: soma o tempo que passou desde entao
    if ($tocando) {
      try {
        $passou = ([DateTimeOffset]::UtcNow - $t.LastUpdatedTime).TotalSeconds
        if ($passou -gt 0 -and $passou -lt 600) { $pos += $passou }
      } catch {}
    }
    if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
    @{
      titulo = $d.Title; artista = $d.Artist; app = $s.SourceAppUserModelId
      tocando = $tocando
      posicao = [math]::Round([double]$pos, 2); duracao = [int]$dur
    }
  } catch { $null }
}

# Mixer: volume de cada programa que esta tocando som
function Mixer {
  $itens = @{}
  # sem placa de som (ou sem programa tocando) a lista simplesmente vem vazia
  $linhas = @()
  try { $linhas = [Deck]::Sessoes() } catch { return @() }
  foreach ($linha in $linhas) {
    $partes = $linha.Split(';')
    $proc = Get-Process -Id ([int]$partes[0]) -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    $nome = $proc.ProcessName.ToLower()
    if (-not $itens.ContainsKey($nome)) { $itens[$nome] = @{ nome = $nome; vol = [int]$partes[1]; mudo = ($partes[2] -eq '1') } }
  }
  return @($itens.Values | Sort-Object { $_.nome })
}
function MixerDefinir($app, $valor) {
  $ids = @(Get-Process -Name $app -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
  if ($ids.Count -eq 0) { throw 'Programa nao encontrado.' }
  [Deck]::DefinirApp([uint32[]]$ids, [int]$valor)
}
# Avanca ou volta a musica/video que estiver tocando (se o player deixar)
function Pular($seg) {
  $s = $sessoes.GetCurrentSession()
  if (-not $s) { throw 'Nada tocando.' }
  $t = $s.GetTimelineProperties()
  $pos = $t.Position.TotalSeconds
  if ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') {
    try { $passou = ([DateTimeOffset]::UtcNow - $t.LastUpdatedTime).TotalSeconds; if ($passou -gt 0 -and $passou -lt 600) { $pos += $passou } } catch {}
  }
  $novo = [math]::Max(0, $pos + $seg)
  if ($t.EndTime.TotalSeconds -gt 0) { $novo = [math]::Min($novo, $t.EndTime.TotalSeconds - 1) }
  $ok = Esperar ($s.TryChangePlaybackPositionAsync([int64]($novo * 10000000))) ([bool])
  if (-not $ok) { throw 'Este player nao deixa avancar ou voltar.' }
}

# Capa do que esta tocando, lida do proprio Windows (nada vem da internet)
function Capa {
  if (-not $sessoes) { return $null }
  $s = $sessoes.GetCurrentSession()
  if (-not $s) { return $null }
  $d = Esperar ($s.TryGetMediaPropertiesAsync()) $tipoDados
  if (-not $d.Thumbnail) { return $null }
  $tipoFluxo = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $tipoEntrada = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $fluxo = Esperar ($d.Thumbnail.OpenReadAsync()) $tipoFluxo
  $leitor = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@($tipoEntrada)).Invoke($null, @($fluxo))
  $memoria = New-Object System.IO.MemoryStream
  try {
    $leitor.CopyTo($memoria)
    if ($memoria.Length -eq 0 -or $memoria.Length -gt 2MB) { return $null }
    [Convert]::ToBase64String($memoria.ToArray())
  } finally { $leitor.Dispose(); $memoria.Dispose() }
}

# Cria uma anotacao de bug com data e hora e abre no Bloco de Notas
function NovoBug {
  $pasta = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Bugs'
  [void](New-Item -ItemType Directory -Force -Path $pasta)
  $agora = Get-Date
  $arquivo = Join-Path $pasta ('bug-' + $agora.ToString('yyyy-MM-dd-HHmmss') + '.txt')
  $modelo = @(
    ('Data: ' + $agora.ToString('dd/MM/yyyy HH:mm')),
    'Onde (app ou site):', 'Versao:', 'Usuario ou cliente:', '',
    'Passos para repetir:', '1. ', '2. ', '',
    'O que era esperado:', '', 'O que aconteceu:', '', 'Evidencia (print ou video):'
  )
  Set-Content -LiteralPath $arquivo -Value $modelo -Encoding UTF8
  Start-Process -FilePath 'notepad.exe' -ArgumentList ('"' + $arquivo + '"')
}

# Abre o Outlook que a pessoa usa: o classico, o novo ou o site
function AbrirOutlook {
  if (Get-Process -Name OUTLOOK -ErrorAction SilentlyContinue) { Start-Process -FilePath 'outlook.exe' }
  elseif (Get-Process -Name olk -ErrorAction SilentlyContinue) { Start-Process -FilePath 'olk.exe' }
  else { Start-Process -FilePath 'https://outlook.office.com/mail/' }
}

# Notificacao de exemplo, para conferir se ela chega ao celular
function TesteEmail {
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $hora = (Get-Date).ToString('HH:mm:ss')
  $xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>Deck de Mesa</text><text>E-mail de teste das ' + $hora + '</text><text placement="attribution">outlook.office.com</text></binding></visual></toast>')
  $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))
}


# Jogos abertos: programas da biblioteca da Steam (pasta steamapps\common) e o Roblox.
# Nunca mexe em outros programas, nem na própria Steam.
function ProcessosDeJogo {
  $achados = @()
  foreach ($proc in (Get-Process -ErrorAction SilentlyContinue)) {
    try {
      $caminho = $proc.Path
      if ($caminho -and $caminho -like '*\steamapps\common\*') {
        $nome = [regex]::Match($caminho, '\\steamapps\\common\\([^\\]+)\\').Groups[1].Value
        if ($nome -and $nome -ne 'Steamworks Shared') { $achados += [pscustomobject]@{ P = $proc; Nome = $nome; Fonte = 'steam' } }
      } elseif ($proc.ProcessName -eq 'RobloxPlayerBeta') {
        $achados += [pscustomobject]@{ P = $proc; Nome = 'Roblox'; Fonte = 'roblox' }
      }
    } catch {}
  }
  return $achados
}
function JogoAtual {
  $lista = @(ProcessosDeJogo)
  if ($lista.Count -eq 0) { return $null }
  $primeiro = $lista | Sort-Object { $_.P.StartTime } | Select-Object -First 1
  return @{ nome = $primeiro.Nome; fonte = $primeiro.Fonte; desde = [int64](([DateTimeOffset]$primeiro.P.StartTime).ToUnixTimeMilliseconds()) }
}
function FecharJogo {
  $lista = @(ProcessosDeJogo)
  if ($lista.Count -eq 0) { throw 'Nenhum jogo aberto.' }
  $alvo = ($lista | Sort-Object { $_.P.StartTime } | Select-Object -First 1).Nome
  foreach ($item in ($lista | Where-Object { $_.Nome -eq $alvo })) { Stop-Process -Id $item.P.Id -Force -ErrorAction SilentlyContinue }
}

$codigos = @{ ctrl = 0x11; shift = 0x10; alt = 0x12; win = 0x5B; esc = 0x1B; enter = 0x0D; tab = 0x09; espaco = 0x20; printscreen = 0x2C }
function Codigo($nome) {
  if ($codigos.ContainsKey($nome)) { return [byte]$codigos[$nome] }
  if ($nome -match '^[a-z0-9]$') { return [byte][char]($nome.ToUpper()) }
  if ($nome -match '^f([1-9]|1[0-2])$') { return [byte](0x6F + [int]$Matches[1]) }
  throw "tecla desconhecida: $nome"
}

while ($null -ne ($linha = [Console]::In.ReadLine())) {
  $resposta = @{ ok = $true }
  try {
    $p = $linha | ConvertFrom-Json
    switch ($p.c) {
      'tecla' { [Deck]::Teclas([byte[]]@($p.teclas | ForEach-Object { Codigo $_ })) }
      'midia' {
        $vk = @{ playpause = 0xB3; proxima = 0xB0; anterior = 0xB1 }[[string]$p.acao]
        if ($vk) { [Deck]::Teclas([byte[]]@($vk)) }
      }
      'pausar' { $m = Musica; if ($m -and $m.tocando) { [Deck]::Teclas([byte[]]@(0xB3)) } }
      'volume' { [Deck]::DefinirVolume([int]$p.valor) }
      'mic' {
        if ($null -eq $p.mudo) { [Deck]::DefinirMic(-not [Deck]::MicMudo()) } else { [Deck]::DefinirMic([bool]$p.mudo) }
      }
      'abrir' {
        if ($p.args) { Start-Process -FilePath $p.alvo -ArgumentList @($p.args) } else { Start-Process -FilePath $p.alvo }
      }
      'jogo' { $resposta.jogo = JogoAtual }
      'mixer' { $resposta.mixer = @(Mixer) }
      'mixerdef' { MixerDefinir ([string]$p.app) ([int]$p.valor) }
      'pular' { Pular ([int]$p.seg) }
      'fecharjogo' { FecharJogo }
      'copiar' { Set-Clipboard -Value ([string]$p.texto) }
      'bloquear' { [void][Deck]::LockWorkStation() }
      'bug' { NovoBug }
      'outlook' { AbrirOutlook }
      'testeEmail' { TesteEmail }
      'capa' { $resposta.capa = Capa }
      'estado' {}
      default { throw 'pedido desconhecido' }
    }
  } catch {
    $resposta.ok = $false
    $resposta.erro = $_.Exception.Message
  }
  $resposta.musica = Musica
  try { $resposta.volume = [Deck]::Volume() } catch { $resposta.volume = $null }
  try { $resposta.micMudo = [Deck]::MicMudo() } catch { $resposta.micMudo = $null }
  [Console]::Out.WriteLine(($resposta | ConvertTo-Json -Compress))
}
