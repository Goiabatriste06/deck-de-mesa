# Deck de Mesa

Transforma um celular Android parado em um painel de mesa para quem trabalha o dia inteiro no computador. Ele fica em pé ao lado do monitor e mostra o que importa sem você trocar de janela: e-mails novos do Outlook, a música que está tocando, o clima e quanto o PC está sendo exigido. Em outra tela, ficam botões de atalho, no estilo de um stream deck.

Tudo conversa pela sua rede Wi-Fi. Não existe conta, nuvem nem servidor de terceiros: o celular fala direto com o seu PC.


## Como ele é

![Painel principal no celular](docs/painel.png)

| E-mails | Atalhos |
|---|---|
| ![Tela de e-mails](docs/emails.png) | ![Tela de atalhos](docs/atalhos.png) |

O app do PC cuida do pareamento, dos e-mails e dos atalhos:

| Parear | E-mails | Atalhos |
|---|---|---|
| ![Parear celular](docs/pc-parear.png) | ![E-mails no app do PC](docs/pc-emails.png) | ![Atalhos no app do PC](docs/pc-atalhos.png) |

> Os prints usam dados de exemplo.

## O que ele faz

**Painel**
- Relógio, data e clima da cidade que você escolher.
- **E-mails:** os últimos recebidos no Outlook. Quando chega um novo, aparece uma faixa no topo, o celular vibra e toca um aviso. Dá para mostrar só o remetente, ou desligar.
- **Player:** capa, título, artista e barra de progresso do que estiver tocando (Spotify ou qualquer player do Windows), com anterior, tocar/pausar, próxima e volume.
- **Uso do PC:** processador, placa de vídeo, memória e rede, em tempo real.
- **Bateria dos aparelhos Bluetooth:** na lateral, só o desenho (controle, fone, mouse, caixa de som ou teclado) e a porcentagem. Aparece apenas o que estiver conectado naquele momento. Fica vermelho quando está em 20% ou menos.

**Tela de e-mails**
- Lista compacta com remetente, assunto e hora, e um botão para abrir o Outlook no PC.

**Atalhos**
- Doze botões, em três grupos: print de área, gravar a tela, Obsidian, janela anônima, reunião (pausa a música, muta o microfone e abre o Teams), microfone, saída de áudio, Teams, começar o dia, foco de 25 minutos, Spotify e bloquear o PC.
- Os nomes e o que cada botão abre podem ser trocados no app do PC, sem editar arquivo.

## Como funciona

```
┌────────────┐   Wi-Fi (HTTPS)   ┌──────────────────────────┐
│  Celular   │ ◄───────────────► │  App do PC (Windows)     │
│  (Kotlin)  │   mesmo roteador  │  servidor local + Outlook│
└────────────┘                   └──────────────────────────┘
```

| Pasta | O que é | Tecnologia |
|---|---|---|
| `pc/` | App do Windows: ícone na bandeja, QR code de pareamento, aparelhos conectados, e-mails, atalhos e ajustes | Electron, Node.js, PowerShell |
| `android/` | App do celular: tela cheia, tela sempre acesa, reconecta sozinho se o IP do PC mudar | Kotlin |

**E-mails.** Se o Outlook clássico estiver aberto, o app lê os não lidos dele. Para o Outlook novo ou pelo site, ele lê as notificações que o Windows já recebeu, então elas precisam estar ligadas. Só o remetente e o assunto saem do PC; o texto do e-mail nunca é lido.

**Bateria.** É lida do próprio Windows, para os aparelhos Bluetooth que estiverem conectados e informarem a carga. Nem todo aparelho informa. Só o tipo e a porcentagem vão para o celular, o nome do aparelho não.

**Música e volume.** Vêm do controle de mídia do próprio Windows, o mesmo que aparece ao apertar as teclas multimídia.

## Instalar

Os arquivos são gerados automaticamente pelo GitHub. Abra a aba **Actions**, entre na última execução verde de **Compilar** e baixe, em **Artifacts**:

- `DeckDeMesa-PC`: instalador do Windows (`.exe`)
- `DeckDeMesa-Android`: app do celular (`.apk`)

Cada um vem dentro de um `.zip`.

**No PC**
1. Rode o instalador. Ele não é assinado, então o Windows SmartScreen avisa: clique em **Mais informações → Executar assim mesmo**.
2. Se o firewall perguntar, permita **somente em redes privadas** (portas 3443/TCP e 3444/UDP).
3. Em **Ajustes**, escolha a cidade do clima.

**No celular**
1. Abra o `.apk` e autorize a instalação por essa fonte. Depois você pode desligar a autorização.
2. No PC, abra **Parear celular** e gere o código. No celular, toque em **Escanear QR code**.

Se uma atualização do `.apk` for recusada, desinstale o app antigo e instale de novo.

## Segurança

Foi pensado para ficar só na sua rede, mas sem facilitar a vida de quem estiver nela:

- **HTTPS** com certificado próprio do PC. O app do celular só aceita aquele certificado exato, cuja impressão digital vem no QR code.
- **Pareamento** com código de 8 dígitos, de uso único, que vale 2 minutos e bloqueia depois de 5 erros. Ele só existe quando você pede.
- Cada celular recebe uma **chave aleatória própria**; o PC guarda apenas o hash dela. Dá para desconectar todos de uma vez.
- O celular envia só o **identificador do botão**. O que cada botão faz fica definido no PC, então o celular não consegue mandar comandos livres.
- O servidor **recusa quem não estiver na rede local** e confere o endereço e a origem de cada pedido.
- Do e-mail saem apenas remetente e assunto, e só para o celular pareado.

## Desenvolver

```bash
cd pc
npm install
npm start     # abre o app do PC
npm test      # testa servidor, pareamento, e-mails e atalhos
```

O servidor também pode ser aberto num navegador (`https://IP-DO-PC:3443`) para testar o painel sem o app Android. O celular é compilado com Gradle em `android/` e o GitHub Actions faz tudo isso a cada envio, inclusive rodar os testes num Windows de verdade.

## Limitações

- Só o PC com Windows é suportado (a leitura de música, volume e notificações usa recursos do Windows).
- O Outlook é lido pelo que o Windows e o Outlook clássico expõem; não há login nem integração com a nuvem da Microsoft.
- O `.exe` e o `.apk` não são assinados com certificado pago.

## Créditos

Fonte [Geist](https://github.com/vercel/geist-font), licença OFL (arquivo em `pc/servidor/public/fontes/`).
