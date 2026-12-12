# Diagnostico: lista os aparelhos Bluetooth que o Windows conhece e se cada um informa bateria.
# So leitura. Devolve JSON: [{"nome":"...","tipo":"classico|le","conectado":true,"bateria":85,"origem":"..."}]
$ErrorActionPreference = 'SilentlyContinue'
$bateria = '{104EA319-6EE2-4701-BD47-8DDBF425BBC5} 2'
$conectado = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'
$todos = @(Get-PnpDevice -PresentOnly)
function Bateria($id) {
  foreach ($p in (Get-PnpDeviceProperty -InstanceId $id)) {
    if ($p.KeyName -like '{104EA319-6EE2-4701-BD47-8DDBF425BBC5}*' -and $null -ne $p.Data) {
      try { $n = [int]$p.Data } catch { continue }
      if ($n -ge 0 -and $n -le 100) { return $n }
    }
  }
  return $null
}
$lista = @()
foreach ($d in $todos) {
  if ($d.InstanceId -notmatch '^(BTHENUM|BTHLE)\\DEV_([0-9A-Fa-f]{12})') { continue }
  $mac = $Matches[2]
  if (-not $d.FriendlyName) { continue }
  $nivel = $null; $origem = $null
  foreach ($n in ($todos | Where-Object { $_.InstanceId -like "*$mac*" })) {
    $nivel = (Get-PnpDeviceProperty -InstanceId $n.InstanceId -KeyName $bateria).Data
    if ($null -eq $nivel -or $nivel -lt 0 -or $nivel -gt 100) { $nivel = Bateria $n.InstanceId }
    if ($null -ne $nivel) { $origem = ($n.InstanceId -split '\\')[0] + ' / ' + $n.Class; break }
  }
  # tudo que o Windows guarda desse aparelho com valor inteiro de 0 a 100 (um deles costuma ser a bateria)
  $cand = @()
  foreach ($n in ($todos | Where-Object { $_.InstanceId -like "*$mac*" })) {
    foreach ($p in (Get-PnpDeviceProperty -InstanceId $n.InstanceId)) {
      if ($null -ne $p.Data -and ($p.Data -is [int] -or $p.Data -is [byte] -or $p.Data -is [uint32] -or $p.Data -is [int16]) -and [int]$p.Data -ge 0 -and [int]$p.Data -le 100) {
        $cand += (($n.InstanceId -split '\\')[0] + ' ' + $p.KeyName + ' = ' + [int]$p.Data)
      }
    }
  }
  $ligado = (Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $conectado).Data
  $lista += @{
    nome = [string]$d.FriendlyName
    tipo = $(if ($d.InstanceId -like 'BTHLE*') { 'le' } else { 'classico' })
    conectado = $(if ($null -eq $ligado) { $null } else { [bool]$ligado })
    bateria = $(if ($null -ne $nivel) { [int]$nivel } else { $null })
    origem = $origem
    candidatos = @($cand | Select-Object -First 14)
    nos = @($todos | Where-Object { $_.InstanceId -like "*$mac*" }).Count
  }
}
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::Out.WriteLine((ConvertTo-Json -InputObject @($lista) -Compress -Depth 3))
