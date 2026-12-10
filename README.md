<h1 align="center">Deck de Mesa</h1>

<p align="center">Um celular Android parado vira o painel da sua mesa: e-mails do Outlook, música, clima, uso do PC, bateria dos aparelhos Bluetooth e atalhos.</p>

<p align="center">
  <a href="../../actions/workflows/build.yml"><img alt="Compilação" src="https://img.shields.io/github/actions/workflow/status/Goiabatriste06/deck-de-mesa/build.yml?branch=main&label=compila%C3%A7%C3%A3o"></a>
  <a href="../../releases/latest"><img alt="Versão" src="https://img.shields.io/github/v/release/Goiabatriste06/deck-de-mesa?label=vers%C3%A3o"></a>
  <img alt="Windows 11" src="https://img.shields.io/badge/PC-Windows%2010%2F11-5E5E66">
  <img alt="Android 8+" src="https://img.shields.io/badge/celular-Android%208%2B-5E5E66">
  <img alt="PRs bem-vindos" src="https://img.shields.io/badge/PRs-bem--vindos-5E5E66">
</p>

<p align="center">
  <a href="#baixar">Baixar</a> ·
  <a href="#como-ele-é">Como ele é</a> ·
  <a href="#o-que-ele-faz">O que faz</a> ·
  <a href="#instalar">Instalar</a> ·
  <a href="#segurança">Segurança</a> ·
  <a href="#perguntas-e-problemas">Perguntas</a>
</p>

![Painel principal no celular](docs/painel.png)

## Baixar

| Onde | Arquivo | Link |
|---|---|---|
| PC com Windows | Instalador (`.exe`) | [DeckDeMesa-Setup.exe](../../releases/latest/download/DeckDeMesa-Setup.exe) |
| Celular Android | App (`.apk`) | [DeckDeMesa.apk](../../releases/latest/download/DeckDeMesa.apk) |

Todas as versões e as somas de verificação (`SHA256SUMS.txt`) ficam em [Releases](../../releases). O repositório é privado, então é preciso estar logado no GitHub para baixar.

**Conferir o arquivo (opcional).** Cada versão traz um `SHA256SUMS.txt`. No PowerShell:

```powershell
Get-FileHash .\DeckDeMesa-Setup.exe -Algorithm SHA256
```

O resultado deve ser igual ao da linha do `.exe` em `SHA256SUMS.txt`.

> **Aviso do Windows:** o instalador não é assinado com certificado pago, então o SmartScreen avisa. Clique em **Mais informações → Executar assim mesmo**.

Transforma um celular Android parado em um painel de mesa para quem trabalha o dia inteiro no computador. Ele fica em pé ao lado do monitor e mostra o que importa sem você trocar de janela: e-mails novos do Outlook, a música que está tocando, o clima e quanto o PC está sendo exigido. Em outra tela, ficam botões de atalho, no estilo de um stream deck.

Tudo conversa pela sua rede Wi-Fi. Não existe conta, nuvem nem servidor de terceiros: o celular fala direto com o seu PC.


## Começar em 3 passos

1. Instale o `.exe` no PC e abra o Deck de Mesa. Ele fica ao lado do relógio do Windows.
2. Instale o `.apk` no celular, com o celular no mesmo Wi-Fi.
3. No app do PC, clique em **Gerar QR code**. No celular, toque em **Escanear QR code**.

Pronto. O painel aparece no celular. Detalhes e dicas estão em [Instalar](#instalar).

## Como ele é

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

**Temas e painel editável**
- Quatro temas (Grafite, Entardecer, Neon e Claro), só com cores e fonte.
- Na aba **Painel** do app do PC, você arrasta os blocos (relógio, clima, e-mails, música, processador, placa de vídeo, memória e rede), puxa o canto para mudar o tamanho e esconde o que não quer. O celular atualiza sozinho. Pelo teclado: setas movem, Shift e setas mudam o tamanho, Delete esconde.

| Entardecer | Painel montado do seu jeito (Neon) |
|---|---|
| ![Tema Entardecer](docs/tema-entardecer.png) | ![Painel personalizado](docs/painel-personalizado.png) |

![Editor do painel no app do PC](docs/pc-painel.png)

**Espelho de janela**
- No app do PC, aba **Espelho**, escolha uma janela. Ela aparece na tela Espelho do celular, como um segundo monitor, sem som. Só o celular pareado recebe a imagem e dá para parar a qualquer momento.
- Vídeos com proteção (Netflix e similares no navegador) e jogos em tela cheia exclusiva podem aparecer pretos. Em janela ou tela cheia sem bordas costuma funcionar.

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

Baixe os dois arquivos na seção [Baixar](#baixar) e siga os passos.

**No PC**
1. Rode o instalador. Ele não é assinado, então o Windows SmartScreen avisa: clique em **Mais informações → Executar assim mesmo**.
2. Se o firewall perguntar, permita **somente em redes privadas** (portas 3443/TCP e 3444/UDP).
3. Em **Ajustes**, escolha a cidade do clima.

**No celular**
1. Abra o `.apk` e autorize a instalação por essa fonte. Depois você pode desligar a autorização.
2. No PC, abra **Parear celular** e gere o código. No celular, toque em **Escanear QR code**.

Se uma atualização do `.apk` for recusada, desinstale o app antigo e instale de novo.

## O que é suportado

| | Suporte oficial | Melhor esforço |
|---|---|---|
| PC | Windows 11 | Windows 10 |
| Celular | Android 8 ou mais novo | Outros navegadores abrindo `https://IP-DO-PC:3443` |
| E-mails | Outlook clássico aberto; Outlook novo ou site, com notificações ligadas | Outros clientes que mostrem notificações do Windows |
| Rede | Mesma rede Wi-Fi local | Rede com isolamento de aparelhos (roteador de visitantes) não funciona |

## O que sai do PC

| Dado | Vai para o celular? |
|---|---|
| Remetente e assunto dos e-mails | Sim (você escolhe remetente e assunto, só remetente ou nada) |
| Corpo dos e-mails | Nunca é lido |
| Música, clima, uso do PC | Sim |
| Bateria Bluetooth | Só o tipo (mouse, fone...) e a porcentagem, nunca o nome do aparelho |
| Imagem de uma janela | Só quando você liga o Espelho, e só para o celular pareado |
| Qualquer coisa para a internet | Só o clima (cidade e coordenadas para o serviço Open-Meteo) |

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

## Perguntas e problemas

| Problema | O que fazer |
|---|---|
| O celular não acha o PC | Os dois precisam estar na mesma rede Wi-Fi. Confira se o firewall liberou as portas 3443/TCP e 3444/UDP em rede privada. |
| O QR code expirou | O código vale 2 minutos. Gere outro em **Parear celular**. |
| Não aparecem e-mails | Com o Outlook novo ou o site, ligue as notificações do Outlook no Windows e confira que o modo não é "desligado". |
| Um aparelho Bluetooth não mostra bateria | Nem todo aparelho informa a carga ao Windows. Só aparece quem informa e está conectado. |
| O `.apk` novo foi recusado | Desinstale o app antigo e instale de novo. |

Não resolveu? [Abra uma issue](../../issues/new/choose). Falhas de segurança: veja [SECURITY.md](SECURITY.md). Para contribuir: [CONTRIBUTING.md](CONTRIBUTING.md). Histórico: [CHANGELOG.md](CHANGELOG.md).

## Limitações

- Só o PC com Windows é suportado (a leitura de música, volume e notificações usa recursos do Windows).
- O Outlook é lido pelo que o Windows e o Outlook clássico expõem; não há login nem integração com a nuvem da Microsoft.
- O `.exe` e o `.apk` não são assinados com certificado pago.

## Contribuir

Ideias, problemas e melhorias são bem-vindos. Leia o [CONTRIBUTING.md](CONTRIBUTING.md) e o [Código de Conduta](CODE_OF_CONDUCT.md). Para algo que mexe com segurança, use o [SECURITY.md](SECURITY.md).

## Licença

Ainda não definida. O projeto é privado por enquanto, e a licença será escolhida antes de abrir o código.

## Créditos

Fontes [Geist](https://github.com/vercel/geist-font), [Outfit](https://github.com/Outfitio/Outfit-Fonts) e [Space Grotesk](https://github.com/floriankarsten/space-grotesk), todas com licença OFL (arquivos em `pc/servidor/public/fontes/`).
