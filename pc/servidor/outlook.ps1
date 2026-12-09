# Le os e-mails nao lidos do Outlook classico, apenas se ele ja estiver aberto.
# Nao abre o Outlook, nao marca nada como lido e nao le o corpo das mensagens.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

while ($true) {
  $resposta = @{ ok = $false }
  try {
    if (Get-Process -Name OUTLOOK -ErrorAction SilentlyContinue) {
      $outlook = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application')
      $caixa = $outlook.GetNamespace('MAPI').GetDefaultFolder(6)
      $itens = $caixa.Items.Restrict('[UnRead] = true')
      $itens.Sort('[ReceivedTime]', $true)
      $lista = @()
      for ($i = 1; $i -le [Math]::Min(8, $itens.Count); $i++) {
        try {
          $m = $itens.Item($i)
          $lista += @{
            id = [string]$m.EntryID; de = [string]$m.SenderName; assunto = [string]$m.Subject
            quando = ([DateTimeOffset]$m.ReceivedTime).ToUnixTimeMilliseconds()
          }
        } catch {}
      }
      $resposta = @{ ok = $true; total = $caixa.UnReadItemCount; lista = $lista }
    }
  } catch {}
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $resposta -Compress -Depth 4))
  Start-Sleep -Seconds 8
}
