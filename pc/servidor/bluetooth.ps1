# Le a bateria dos aparelhos Bluetooth conectados (mouse, fone, controle...) pelo proprio Windows.
# So leitura. Devolve uma lista JSON: [{"nome":"...","nivel":85}]
$ErrorActionPreference = 'SilentlyContinue'
$bateria = '{104EA319-6EE2-4701-BD47-8DDBF425BBC5} 2'
$pai = '{4340A6C5-93FA-4706-972C-7B648008A5A7} 8'
$generico = 'HID|compat|input device|Bluetooth|Dispositivo|Device|Controlador|Enumerator'
$achados = @{}
foreach ($d in (Get-PnpDevice -PresentOnly)) {
  if ($d.InstanceId -notmatch '^(BTHENUM|BTHLE)\\' -and $d.InstanceId -notmatch '^HID\\\{0000(1812|1124)-') { continue }
  $nivel = (Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $bateria).Data
  if ($null -eq $nivel -or $nivel -lt 0 -or $nivel -gt 100) { continue }
  $nome = $d.FriendlyName
  $id = $d.InstanceId
  for ($i = 0; $i -lt 3 -and (-not $nome -or $nome -match $generico); $i++) {
    $id = (Get-PnpDeviceProperty -InstanceId $id -KeyName $pai).Data
    if (-not $id) { break }
    $nome = (Get-PnpDevice -InstanceId $id).FriendlyName
  }
  if (-not $nome) { continue }
  if (-not $achados.ContainsKey($nome)) { $achados[$nome] = [int]$nivel }
}
$lista = @($achados.GetEnumerator() | ForEach-Object { @{ nome = [string]$_.Key; nivel = [int]$_.Value } })
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::Out.WriteLine((ConvertTo-Json -InputObject $lista -Compress -Depth 3))
