# Diagnostico: lista os aparelhos Bluetooth que o Windows conhece e se cada um informa bateria.
# So leitura. Devolve JSON: [{"nome":"...","tipo":"classico|le","conectado":true,"bateria":85}]
$ErrorActionPreference = 'SilentlyContinue'
$bateria = '{104EA319-6EE2-4701-BD47-8DDBF425BBC5} 2'
$conectado = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'
$lista = @()
foreach ($d in (Get-PnpDevice -PresentOnly)) {
  if ($d.InstanceId -notmatch '^(BTHENUM|BTHLE)\\DEV_') { continue }
  if (-not $d.FriendlyName) { continue }
  $nivel = (Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $bateria).Data
  $ligado = (Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $conectado).Data
  $lista += @{
    nome = [string]$d.FriendlyName
    tipo = $(if ($d.InstanceId -like 'BTHLE*') { 'le' } else { 'classico' })
    conectado = $(if ($null -eq $ligado) { $null } else { [bool]$ligado })
    bateria = $(if ($null -ne $nivel -and $nivel -ge 0 -and $nivel -le 100) { [int]$nivel } else { $null })
  }
}
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::Out.WriteLine((ConvertTo-Json -InputObject @($lista) -Compress -Depth 3))
