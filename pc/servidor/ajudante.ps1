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
