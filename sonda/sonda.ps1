$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$conv = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Esperar($op, $tipo) { $t = $conv.MakeGenericMethod($tipo).Invoke($null, @($op)); if (-not $t.Wait(5000)) { throw 'tempo' }; $t.Result }

$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>Maria Silva</text><text>Assunto de teste</text><text placement="attribution">outlook.office.com</text></binding></visual></toast>')
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
try { [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml)); 'toast enviado' } catch { "toast: $_" }
Start-Sleep 8

try {
  $tl = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $l = $tl::Current
  "acesso: $($l.GetAccessStatus())"
  try { $st = [Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus, Windows.UI.Notifications, ContentType = WindowsRuntime]; "pedido: $(Esperar ($l.RequestAccessAsync()) $st)" } catch { "pedido falhou: $_" }
  $tipoUN = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $lista = [System.Collections.Generic.IReadOnlyList`1].MakeGenericType($tipoUN)
  $r = Esperar ($l.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $lista
  "total: $($r.Count)"
  foreach ($n in $r) {
    "app: $($n.AppInfo.DisplayInfo.DisplayName) | $($n.AppInfo.AppUserModelId) | $($n.Id) | $($n.CreationTime)"
    $b = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]::ToastGeneric)
    "textos: $(($b.GetTextElements() | ForEach-Object { $_.Text }) -join ' / ')"
  }
} catch { "listener: $($_.Exception.Message) $($_.Exception.InnerException.Message)" }
$db = "$env:LOCALAPPDATA\Microsoft\Windows\Notifications\wpndatabase.db"
"banco existe: $(Test-Path $db)"
$k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userNotificationListener'
"consentimento: $((Get-ItemProperty $k -ErrorAction SilentlyContinue).Value)"
