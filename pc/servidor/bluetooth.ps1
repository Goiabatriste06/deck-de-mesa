# Le a bateria dos aparelhos Bluetooth conectados (mouse, fone, controle...) pelo proprio Windows.
# So leitura. Devolve uma lista JSON: [{"nome":"...","nivel":85}]
$ErrorActionPreference = 'SilentlyContinue'
$bateria = '{104EA319-6EE2-4701-BD47-8DDBF425BBC5} 2'
$pai = '{4340A6C5-93FA-4706-972C-7B648008A5A7} 8'
$conectado = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'
$generico = 'HID|compat|input device|Bluetooth|Dispositivo|Device|Controlador|Enumerator'
# Aparelho pareado mas desligado nao conta: sobe pela arvore de dispositivos procurando o estado de conexao.
function Conectado($id) {
  for ($i = 0; $i -lt 4 -and $id; $i++) {
    $v = (Get-PnpDeviceProperty -InstanceId $id -KeyName $conectado).Data
    if ($null -ne $v) { return [bool]$v }
    $id = (Get-PnpDeviceProperty -InstanceId $id -KeyName $pai).Data
  }
  return $true
}
$achados = @{}
$todos = @(Get-PnpDevice -PresentOnly)
# O Windows guarda a bateria as vezes em outro no do mesmo aparelho (perfil de audio, HFP...).
# Por isso agrupamos os nos pelo endereco do aparelho (12 digitos hex) e olhamos todos.
function Bateria($id) {
  foreach ($p in (Get-PnpDeviceProperty -InstanceId $id)) {
    if ($p.KeyName -like '{104EA319-6EE2-4701-BD47-8DDBF425BBC5}*' -and $null -ne $p.Data) {
      try { $n = [int]$p.Data } catch { continue }
      if ($n -ge 0 -and $n -le 100) { return $n }
    }
  }
  return $null
}
foreach ($d in $todos) {
  if ($d.InstanceId -notmatch '^(BTHENUM|BTHLE)\\DEV_([0-9A-Fa-f]{12})') { continue }
  $mac = $Matches[2]
  if (-not $d.FriendlyName -or $d.FriendlyName -match $generico) { continue }
  $nivel = $null
  foreach ($n in ($todos | Where-Object { $_.InstanceId -like "*$mac*" })) {
    $nivel = (Get-PnpDeviceProperty -InstanceId $n.InstanceId -KeyName $bateria).Data
    if ($null -eq $nivel -or $nivel -lt 0 -or $nivel -gt 100) { $nivel = Bateria $n.InstanceId }
    if ($null -ne $nivel) { break }
  }
  if ($null -eq $nivel) { continue }
  if (-not (Conectado $d.InstanceId)) { continue }
  if (-not $achados.ContainsKey($d.FriendlyName)) { $achados[$d.FriendlyName] = [int]$nivel }
}
# Aparelhos HID (mouse, teclado, controle) que expoem a bateria no proprio no
foreach ($d in $todos) {
  if ($d.InstanceId -notmatch '^(BTHENUM|BTHLE)\\' -and $d.InstanceId -notmatch '^HID\\\{0000(1812|1124)-') { continue }
  $nivel = (Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $bateria).Data
  if ($null -eq $nivel -or $nivel -lt 0 -or $nivel -gt 100) { continue }
  if (-not (Conectado $d.InstanceId)) { continue }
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
