<h1 align="center">Deck de Mesa</h1>

<p align="center">Tem um celular Android velho parado na gaveta? Ele vira o painel da sua mesa: e-mails, música, clima, uso do PC, bateria do fone e do mouse, e botões de atalho. Grátis e de código aberto.</p>

<p align="center"><a href="README.en.md">English</a> · <b>Português</b></p>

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

![Os quatro temas prontos e dois temas personalizados](docs/temas.gif)

## Baixar

| Onde | Arquivo | Link |
|---|---|---|
| PC com Windows | Instalador (`.exe`) | [DeckDeMesa-Setup.exe](../../releases/latest/download/DeckDeMesa-Setup.exe) |
| Celular Android | App (`.apk`) | [DeckDeMesa.apk](../../releases/latest/download/DeckDeMesa.apk) |

Todas as versões ficam em [Releases](../../releases), junto com o `SHA256SUMS.txt`.

Quer conferir se o arquivo veio inteiro? No PowerShell:

```powershell
Get-FileHash .\DeckDeMesa-Setup.exe -Algorithm SHA256
```

O resultado tem que ser igual ao da linha do `.exe` no `SHA256SUMS.txt`.

> **O Windows vai reclamar.** O instalador não tem assinatura paga, então o SmartScreen avisa. Clique em **Mais informações** e depois em **Executar assim mesmo**.

## Começar em 3 passos

1. Instale o `.exe` no PC e abra o Deck de Mesa. Ele fica ao lado do relógio do Windows.
2. Instale o `.apk` no celular, que precisa estar no mesmo Wi-Fi.
3. No app do PC, clique em **Gerar QR code**. No celular, toque em **Escanear QR code**.

Pronto, o painel já aparece no celular. Os detalhes estão em [Instalar](#instalar).

## Como ele é

![Painel principal no celular](docs/painel.png)

O projeto nasceu de uma ideia simples: aproveitar um celular parado como segundo painel, sem pagar por um stream deck e sem abrir mão de um monitor.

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
- Relógio, data e o clima da cidade que você escolher.
- **E-mails:** os últimos que chegaram no Outlook. Quando entra um novo, aparece uma faixa no topo, o celular vibra e toca um aviso. Você pode mostrar só o remetente ou desligar.
- **Música:** capa, título, artista e barra de progresso do que estiver tocando, seja no Spotify ou em qualquer outro player do Windows. Tem anterior, pausar, próxima e volume.
- **Uso do PC:** processador, placa de vídeo, memória e rede em tempo real.
- **Bateria Bluetooth:** na lateral, só o desenho do aparelho (controle, fone, mouse, caixa de som ou teclado) e a porcentagem. Só aparece o que está conectado naquele momento, e fica vermelho quando chega a 20% ou menos.

**Temas e painel editável**
- Quatro temas prontos: Grafite, Entardecer, Neon e Claro.
- Tema personalizado: você escolhe as quatro cores, um degradê opcional, a fonte (nove opções) e o arredondamento dos cantos, com prévia ao vivo no app do PC.
- Na aba **Painel** do app do PC, você arrasta os blocos (relógio, clima, e-mails, música, processador, placa de vídeo, memória e rede), puxa o canto para mudar o tamanho e esconde o que não quer ver. O celular atualiza sozinho. Pelo teclado, as setas movem, Shift com as setas muda o tamanho e Delete esconde.

| Entardecer | Painel montado do seu jeito (Neon) |
|---|---|
| ![Tema Entardecer](docs/tema-entardecer.png) | ![Painel personalizado](docs/painel-personalizado.png) |

![Editor do painel no app do PC](docs/pc-painel.png)

**Espelho de janela**
- Na aba **Espelho** do app do PC, escolha uma janela e ela aparece na tela Espelho do celular, como um segundo monitor. Não leva som. Só o celular pareado recebe a imagem, e você para quando quiser.
- Vídeo com proteção (Netflix e parecidos no navegador) e jogo em tela cheia exclusiva podem aparecer pretos. Em modo janela ou tela cheia sem bordas costuma funcionar.

**Tela de e-mails**
- Lista enxuta com remetente, assunto e hora, e um botão para abrir o Outlook no PC.

**Atalhos**
- São doze botões, em três grupos: print de área, gravar a tela, Obsidian, janela anônima, reunião (pausa a música, muta o microfone e abre o Teams), microfone, saída de áudio, Teams, começar o dia, foco de 25 minutos, Spotify e bloquear o PC.
- Dá para trocar o nome e o que cada botão abre direto no app do PC, sem mexer em arquivo.

## Como funciona

```
┌────────────┐   Wi-Fi (HTTPS)   ┌──────────────────────────┐
│  Celular   │ ◄───────────────► │  App do PC (Windows)     │
│  (Kotlin)  │   mesmo roteador  │  servidor local + Outlook│
└────────────┘                   └──────────────────────────┘
```

| Pasta | O que é | Tecnologia |
|---|---|---|
| `pc/` | App do Windows: ícone na bandeja, QR code de pareamento, aparelhos conectados, e-mails, atalhos, painel e ajustes | Electron, Node.js, PowerShell |
| `android/` | App do celular: tela cheia, tela sempre acesa, reconecta sozinho se o IP do PC mudar | Kotlin |

**E-mails.** Com o Outlook clássico aberto, o app lê os e-mails não lidos dele. No Outlook novo ou no site, ele lê as notificações que o Windows já recebeu, então elas precisam estar ligadas. Só o remetente e o assunto saem do PC. O texto do e-mail nunca é lido.

**Bateria.** Vem do próprio Windows, para os aparelhos Bluetooth que estiverem conectados e informarem a carga. Nem todo aparelho informa. Para o celular vão só o tipo e a porcentagem, nunca o nome.

**Música e volume.** Vêm do controle de mídia do Windows, o mesmo das teclas multimídia do teclado.

## Instalar

Baixe os dois arquivos na seção [Baixar](#baixar) e siga estes passos.

**No PC**
1. Rode o instalador. Quando o SmartScreen avisar, clique em **Mais informações** e depois em **Executar assim mesmo**.
2. Se o firewall perguntar, libere **somente em redes privadas** (portas 3443/TCP e 3444/UDP).
3. Em **Ajustes**, escolha a cidade do clima.

**No celular**
1. Abra o `.apk` e autorize a instalação por essa fonte. Depois você pode desligar a autorização.
2. No PC, abra **Parear celular** e gere o QR code. No celular, toque em **Escanear QR code**.

Se uma atualização do `.apk` for recusada, desinstale o app antigo e instale de novo.

## O que é suportado

| | Testado e suportado | Deve funcionar, sem garantia |
|---|---|---|
| PC | Windows 11 | Windows 10 |
| Celular | Android 8 ou mais novo | Qualquer navegador abrindo `https://IP-DO-PC:3443` |
| E-mails | Outlook clássico aberto. Outlook novo ou site, com as notificações ligadas | Outros programas que mostrem notificações do Windows |

O celular e o PC precisam estar na mesma rede Wi-Fi. Redes que isolam os aparelhos entre si, como a rede de visitantes de alguns roteadores, não funcionam.

## O que sai do PC

| Dado | Vai para o celular? |
|---|---|
| Remetente e assunto dos e-mails | Sim. Você escolhe entre os dois, só o remetente ou nada |
| Texto dos e-mails | Nunca é lido |
| Música, clima e uso do PC | Sim |
| Bateria Bluetooth | Só o tipo (mouse, fone...) e a porcentagem, nunca o nome do aparelho |
| Imagem de uma janela | Só quando você liga o Espelho, e só para o celular pareado |
| Qualquer coisa para a internet | Só o clima: a cidade e as coordenadas vão para o serviço Open-Meteo |

## Segurança

O Deck foi feito para ficar só na sua rede, mas sem deixar a porta aberta para quem estiver nela:

- **HTTPS** com um certificado próprio do PC. O app do celular só aceita esse certificado exato, cuja impressão digital vem no QR code.
- **Pareamento** com código de 8 dígitos, de uso único, que vale 2 minutos e trava depois de 5 erros. O código só existe quando você pede.
- Cada celular recebe uma **chave aleatória própria**, e o PC guarda apenas o hash dela. Dá para desconectar todos de uma vez.
- O celular manda só o **identificador do botão**. O que cada botão faz fica definido no PC, então o celular não consegue mandar comandos livres.
- O servidor **recusa quem não está na rede local** e confere o endereço e a origem de cada pedido.
- Do e-mail saem só o remetente e o assunto, e só para o celular pareado.

## Desenvolver

```bash
cd pc
npm install
npm start     # abre o app do PC
npm test      # testa servidor, pareamento, e-mails, atalhos e Bluetooth
```

Dá para abrir o servidor num navegador (`https://IP-DO-PC:3443`) e testar o painel sem o app Android. O app do celular é compilado com Gradle, na pasta `android/`. O GitHub Actions faz tudo isso a cada envio, inclusive rodar os testes num Windows de verdade.

## Perguntas e problemas

| Problema | O que fazer |
|---|---|
| O celular não encontra o PC | Os dois precisam estar no mesmo Wi-Fi. Confira se o firewall liberou as portas 3443/TCP e 3444/UDP em rede privada. |
| O QR code expirou | Ele vale 2 minutos. Gere outro em **Parear celular**. |
| Os e-mails não aparecem | No Outlook novo ou no site, ligue as notificações dele no Windows e confira se a opção de e-mails não está em "Nada (desligado)". |
| O Bluetooth não mostra a bateria | Nem todo aparelho informa a carga ao Windows. Só aparece quem informa e está conectado. |
| O `.apk` novo foi recusado | Desinstale o app antigo e instale de novo. |

Não resolveu? [Abra uma issue](../../issues/new/choose). Falha de segurança tem outro caminho, no [SECURITY.md](SECURITY.md). O histórico de mudanças está no [CHANGELOG.md](CHANGELOG.md).

## Estado do projeto

O Deck de Mesa é um projeto pessoal que está em evolução. Seja realista com a expectativa:

| Recurso | Situação |
|---|---|
| Pareamento, atalhos, música, volume, clima, uso do PC | Funciona e é testado a cada versão |
| Temas e painel editável | Funciona |
| E-mails do Outlook | Depende do que o Windows mostra de notificação; há um diagnóstico no app para ajudar |
| Bateria Bluetooth | Depende de o aparelho informar a bateria ao Windows; nem todo fone informa |
| Espelho de janela | Experimental: algumas janelas saem pretas, e a "Tela inteira" é o plano B |

Achou um problema? [Abra uma issue](../../issues/new/choose), contando o que aparece no diagnóstico do app. Isso ajuda muito.

## Roadmap

Nada disso está pronto, é só a direção:

- [x] Temas prontos e tema personalizado (cores, fonte e cantos)
- [x] Painel com blocos que você move e redimensiona
- [ ] API organizada por módulos e versionada
- [ ] Layout por aparelho e perfis (trabalho, jogos, descanso)
- [ ] Módulos novos (calendário, Pomodoro, monitor de internet)
- [ ] Versão com ESP32 e tela touch, que funciona também sem o PC ligado
- [ ] Atualização automática

Tem ideia ou quer ajudar? Abra uma [ideia](../../issues/new/choose) ou leia o [CONTRIBUTING.md](CONTRIBUTING.md).

## Limitações

- Só funciona com PC Windows, porque a leitura de música, volume e notificações usa recursos do próprio Windows.
- O Outlook é lido pelo que o Windows e o Outlook clássico mostram. Não existe login nem ligação com a nuvem da Microsoft.
- O `.exe` e o `.apk` não têm assinatura paga.

## Contribuir

Ideias, problemas e melhorias são bem-vindos. Antes de começar, leia o [CONTRIBUTING.md](CONTRIBUTING.md) e o [Código de Conduta](CODE_OF_CONDUCT.md).

## Licença

[MIT](LICENSE). Pode usar, copiar e modificar, mantendo o aviso de licença.

## Créditos

Fontes [Inter](https://github.com/rsms/inter), [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), [Playfair Display](https://github.com/clauseggers/Playfair), [Bebas Neue](https://github.com/dharmatype/Bebas-Neue), [Geist](https://github.com/vercel/geist-font), [Outfit](https://github.com/Outfitio/Outfit-Fonts) e [Space Grotesk](https://github.com/floriankarsten/space-grotesk), todas com licença OFL. Os arquivos ficam em `pc/servidor/public/fontes/`.
