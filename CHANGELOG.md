# Mudanças

## 1.10.0
- Espelho só em vídeo ao vivo: acabou a transmissão por fotos. Se o vídeo não abrir, o celular avisa e tenta de novo, em vez de mostrar imagens atrasadas. No PC, a aba Espelho mostra quantos aparelhos estão assistindo.
- Segurança: as rotas antigas de imagem (/api/espelho e /api/espelho/quadro) foram removidas, e o modo alternativo de capturar miniaturas também.

## 1.9.1
- Arrastar a tela para o lado não troca mais de página: as telas só mudam ao tocar no menu. Assim dá para mexer nos controles deslizantes do mixer e do volume sem sair da tela.

## 1.9.0
- Espelho da tela bem mais rápido: o celular agora recebe o vídeo ao vivo (WebRTC), direto do PC pela rede local, com cerca de 30 quadros por segundo e atraso bem menor. Se o vídeo ao vivo não abrir (por exemplo, firewall bloqueando), o app volta sozinho para as imagens de antes.
- Segurança do vídeo ao vivo: só aparelhos pareados com a permissão Espelho conseguem abrir; a conexão é criptografada e a chave dela só passa pelo canal HTTPS autenticado; sem servidores externos (STUN/TURN), só endereços da rede local; no máximo 2 aparelhos assistindo; revogar o aparelho, vencer o acesso, parar o espelho ou trocar de janela derruba o vídeo na hora; tudo entra no registro de atividade.

## 1.8.0
- Jogos: novos botões Modo jogo (abre a Steam e deixa o microfone ativo, sem mexer na sua música), Steam, Roblox e Fechar jogo. O botão Fechar jogo mostra qual jogo está aberto e há quanto tempo, e fecha só jogos da biblioteca da Steam ou o Roblox, nunca outros programas nem a própria Steam. Pede toque duplo para confirmar.
- Mixer: nova tela no celular com o volume de cada programa que está tocando som (Spotify, navegador, jogo).
- Música: botões de voltar e avançar 10 segundos no player (funcionam quando o player do Windows permite, como Spotify e vídeos no navegador).
- Segurança: o mixer só aceita nomes de programa simples e valores de 0 a 100, exige a permissão de mídia e entra no registro de atividade.

## 1.7.0
- Atalhos em sequência: passos com espera entre eles (ex.: abrir o Teams, esperar 2 segundos, abrir o e-mail). A sequência roda no PC e o celular não fica esperando.
- Texto pronto: um botão que cola uma resposta ou assinatura onde o cursor estiver (copia o texto e aperta Ctrl+V).
- Pastas de botões e mais de 12 botões: os novos aparecem em "Meus botões", com rolagem; botões dentro de pasta abrem com "Voltar".
- No app do PC, aba Atalhos: criar e apagar seus próprios botões (abrir, texto pronto, sequência, pasta). Os botões que já vêm com o app não podem ser apagados.
- Segurança: passos e textos são validados (tipos conhecidos, limites de tamanho, até 20 passos e 60 s de espera); um atalho adulterado no arquivo não executa.

## 1.6.0
Segurança reforçada (detalhes em docs/SEGURANCA.md).
- Pareamento: depois do código, o PC pergunta "Aceitar o aparelho X?" e deixa escolher o que ele pode fazer. Sem aceitar, não entra.
- Cada aparelho tem chave própria com validade de 90 dias e permissões (ver painel, música e volume, atalhos, espelho). O espelho agora é opt-in.
- Dá para desconectar um aparelho só; a conexão cai na hora.
- Limite de pedidos e bloqueio de origens que tentam adivinhar chaves ou códigos.
- Registro de atividade (90 dias, sem segredos), cópia de segurança diária do banco e aviso se o app rodar como administrador.
- Dados dos aparelhos agora em SQLite; quem já estava pareado continua pareado.
- Novo canal em tempo real autenticado (`/api/v1/ws`) e rotas `/api/v1`; as rotas antigas seguem funcionando.
- Validação mais rígida de atalhos e pedidos; `npm audit` no CI; APK pode ser assinado com chave própria.

## 1.5.3
- Música: a barra de progresso e o nome do artista voltam a aparecer no bloco do player (uma regra de tamanho escondia os dois cedo demais).
- Espelho: tenta primeiro o vídeo contínuo, que tem menos atraso, e só usa um quadro por vez se nenhuma imagem chegar em 3 segundos.
- E-mail de teste: o app espera o aviso chegar ao painel e diz o que fazer se ele não chegar.

## 1.5.2
- Música: a barra de progresso anda sozinha, sem pular de segundo em segundo, e o tempo considera o que passou desde a última atualização do player.
- Volume: nova barra fina, no estilo do Spotify.
- Espelho: se em 4 segundos nenhum quadro chegar, o app passa sozinho para o modo alternativo, qualquer que seja o motivo. A aba Espelho do PC mostra o modo, quantos quadros foram enviados e o erro, se houver.

## 1.5.1
- Espelho: o celular agora pede um quadro por vez, o que funciona mesmo quando o vídeo contínuo não aparece no app.
- Bluetooth: o diagnóstico lista todos os valores de 0 a 100 que o Windows guarda do aparelho, para achar onde está a bateria do fone.

## 1.5.0
- Tema personalizado: quatro cores, degradê opcional, fonte (Inter, JetBrains Mono, Playfair Display, Bebas Neue e as anteriores) e arredondamento dos cantos, com prévia ao vivo no app do PC. Os quatro temas prontos continuam iguais.
- Licença MIT.

## 1.4.2
- Bluetooth: a bateria agora é procurada em todos os itens do aparelho no Windows (fones como o QCY passam a aparecer).
- Espelho: se a captura sair preta, o app troca sozinho para um modo alternativo; o celular avisa quando não chega imagem.
- Blocos de CPU, GPU, memória e rede mostram as duas linhas de detalhe também no tamanho padrão.

## 1.4.1
- Nome do processador e da placa de vídeo, memória usada e total e velocidade da rede voltam nos blocos de uso do PC.
- Espelho: opção de espelhar a tela inteira, aviso no app do PC quando a imagem sai preta e leitura dos quadros mais robusta.
- E-mails: diagnóstico no app do PC mostra de onde vêm as notificações do Windows, e dá para marcar a sua fonte (por exemplo, o Outlook da empresa no navegador).
- Bluetooth: diagnóstico no app do PC mostra o que o Windows informa de cada aparelho.
- Texto do README e das mensagens revisado.

## 1.4.0
- Temas: Grafite, Entardecer, Neon e Claro (só cores e fonte).
- Painel editável: no app do PC, aba Painel, arraste e redimensione os blocos, esconda ou traga de volta. O celular atualiza sozinho.

## 1.3.0
- Espelho de janela: escolha uma janela no app do PC e ela vira um segundo monitor na tela Espelho do celular (sem som).

## 1.2.0
- Bateria dos aparelhos Bluetooth conectados (controle, fone, mouse, caixa de som, teclado), só ícone e porcentagem.
- Ícones próprios; só aparece o que está conectado no momento.
- Prints de exemplo no README.

## 1.1.0
- App do PC (Electron) e app Android (Kotlin).
- E-mails do Outlook no painel, com aviso de e-mail novo.
- Novo visual, tons neutros, fonte Geist.
- Atalho do Obsidian no lugar de "Registrar bug".
- Cidade do clima configurável.

## 1.0.0
- Painel com música, clima e uso do PC, pareamento por código e HTTPS.
