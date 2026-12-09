# Deck de Mesa

Um celular parado vira um painel de mesa: e-mails do Outlook que chegam, player do
Spotify, clima, uso do PC e botões de atalho. O PC e o celular conversam só pela rede Wi-Fi local.

| Pasta | O que é | Tecnologia |
|---|---|---|
| `pc/` | App do Windows: servidor local, pareamento por QR code e editor de atalhos | Electron, Node.js, PowerShell |
| `android/` | App do celular: tela cheia, sempre acesa | Kotlin |

## Baixar

Aba **Actions** → última execução verde de **Compilar** → seção **Artifacts**:

- `DeckDeMesa-PC` — instalador do Windows (`.exe`)
- `DeckDeMesa-Android` — app do celular (`.apk`)

Cada um vem dentro de um `.zip`.

## Instalar

**PC**

1. Se a versão antiga (janela preta) estiver aberta, feche.
2. Rode o instalador. Ele não é assinado, então o Windows SmartScreen avisa:
   **Mais informações → Executar assim mesmo**.
3. Se o firewall perguntar, permita **somente em redes privadas**
   (portas 3443/TCP e 3444/UDP).

**Celular**

1. Abra o `.apk` e autorize a instalação por essa fonte. Depois desligue a autorização.
2. No PC, clique em **Gerar código**. No celular, toque em **Escanear QR code**.

Se uma atualização do `.apk` for recusada, desinstale o app antigo e instale de novo.

## E-mails

O celular mostra remetente e assunto, avisa com faixa amarela, vibração e som.

- **Outlook clássico:** deixe aberto; o app lê os não lidos.
- **Outlook novo ou pelo site:** o app lê as notificações que o Windows recebe, então
  as notificações precisam estar ligadas (no site, também no navegador).
- Se a chave de privacidade de notificações do Windows estiver bloqueada, o app respeita
  e avisa.

Em **E-mails**, no app do PC, dá para mostrar só o remetente, desligar ou enviar um teste.

## Segurança

- HTTPS com certificado próprio do PC; o app do celular só aceita o certificado
  cuja impressão digital veio no QR code.
- Código de pareamento de 8 dígitos, de uso único, vale 2 minutos e bloqueia após 5 erros.
- Cada aparelho recebe uma chave aleatória; o PC guarda apenas o hash.
- O celular envia só o identificador do botão. Os comandos ficam definidos no PC.
- Só atende endereços da rede local.
- Do e-mail saem apenas remetente e assunto, só para o celular pareado.

Em computador de empresa, peça autorização à TI antes de instalar.

## Desenvolver

```bash
cd pc
npm install
npm start    # abre o app
npm test     # testa o servidor
```
