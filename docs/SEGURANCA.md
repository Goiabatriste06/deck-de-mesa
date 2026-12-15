# Segurança do Deck de Mesa

Este documento explica o que o Deck protege, como e por quê. Nada aqui depende de serviço pago ou de internet: tudo roda no seu PC.

## Princípios
- A rede Wi-Fi não é confiável por si só. Estar na mesma rede não dá acesso a nada.
- Cada aparelho tem identidade própria, entra só com aprovação do dono no PC e pode ser desconectado a qualquer momento.
- Cada aparelho tem só as permissões de que precisa (menor privilégio).
- Nenhuma funcionalidade é considerada segura só porque funciona: cada uma tem teste automatizado (`pc/teste/seguranca.test.js`, rodado a cada alteração no CI).

## Pareamento
1. O dono gera um código de 8 dígitos no app do PC. Ele só existe enquanto está na tela, vale 2 minutos, serve uma vez e morre depois de 5 erros.
2. Com o código certo o celular **ainda não entra**: o PC mostra "Aceitar o aparelho X?" com o endereço de origem e as permissões. O dono escolhe e aceita ou recusa (90 s para decidir; um pedido por vez).
3. Só depois da aceitação o celular recebe sua chave individual (256 bits, aleatória), uma única vez.

**Força bruta no código.** Quem baixar o app ou abrir o link não consegue "tentar senhas": o código só existe quando o dono o gera, são no máximo 5 chutes por código (chance de 5 em 100 milhões), 8 erros em 10 minutos bloqueiam a origem por 15 minutos e, mesmo acertando, ainda é preciso o dono aceitar no PC.

## Chaves e permissões
- A chave fica no celular; o PC guarda só o hash SHA-256 (banco SQLite local `deck.db`). Chave nunca vai para o registro.
- Validade de 90 dias, renovada a cada uso. Dá para desconectar um aparelho ou todos; o acesso e a conexão em tempo real caem na hora.
- Permissões: `ler` (ver o painel), `midia` (música e volume), `atalhos`, `espelho` (ver a tela do PC). Um aparelho novo recebe ler, midia e atalhos; o espelho só se o dono marcar.
- Quem já estava pareado antes da 1.6.0 é migrado com as permissões que já tinha.

## Proteções do servidor
- HTTPS com certificado fixado pelo app; acesso só da rede local, com checagem de Host e de origem (CSRF).
- Limites de pedidos por origem e por aparelho (respondem 429 com Retry-After); chaves inválidas repetidas bloqueiam a origem.
- Entradas validadas: corpo no máximo 1 KB, só JSON, endereço até 300 caracteres, tempos limite de cabeçalho e de pedido.
- Banco: apenas consultas parametrizadas (testado com texto de injeção de SQL).
- Arquivos: só uma lista fixa de arquivos públicos; nada de caminhos livres.
- Ações: lista fechada de tipos; atalhos executam só o que o dono criou, o celular manda apenas o identificador; parâmetros são validados (tamanho, caracteres de controle).
- WebSocket (`/api/v1/ws`): exige chave com permissão `ler`, confere a origem, aceita só `{"tipo":"ping"}`, limita tamanho e taxa, fecha ao revogar.
- O app avisa se estiver rodando como administrador (não precisa).

## Espelho ao vivo (WebRTC)
- O celular manda a proposta de conexão (SDP) para `POST /api/espelho/rtc`, já autenticado, com a permissão `espelho`, limite de pedidos e a mesma checagem de origem das outras ações. Só essa rota aceita corpo maior que 1 KB (até cerca de 8 KB).
- O SDP é validado linha a linha (`servidor/sdp.js`): exatamente uma mídia de vídeo, criptografada (DTLS-SRTP), sem áudio e sem canal de dados; o celular só recebe e o PC só envia. Candidatos de conexão que não sejam `host` em endereço da rede local (10.x, 172.16-31.x, 192.168.x, 169.254.x, 100.64.x, IPv6 local ou nomes `.local`) são removidos, na ida e na volta.
- Sem servidores STUN/TURN: nada sai da rede local. A impressão digital do certificado da mídia só viaja pelo HTTPS autenticado, então outro aparelho na rede não consegue entrar no meio nem assistir.
- No máximo 2 aparelhos assistindo; o mesmo aparelho só mantém uma conexão. A conexão é encerrada ao revogar o aparelho, vencer o acesso, perder a permissão, restaurar backup, parar o espelho ou cair para o modo alternativo. Eventos `rtc_conectado`, `rtc_encerrado` e `rtc_recusado` no registro, sem guardar o SDP.
- Testes: `teste/webrtc.test.js` (validação, permissões, limites, revogação) e um teste de ponta a ponta com o Electron real enviando e um Chromium recebendo.
- Não existe mais envio por imagens (JPEG): as rotas antigas foram removidas, reduzindo a superfície de ataque. Limite conhecido: o vídeo ao vivo usa portas UDP; se o firewall do Windows bloquear, o celular avisa que não conseguiu abrir o vídeo.

## Registro de atividade
Guarda 90 dias: códigos gerados, pedidos, aprovações, recusas, falhas de autenticação, bloqueios, ações executadas, espelho ligado. Nunca guarda código de pareamento, chave ou senha. Aparece na aba Aparelhos.

## Cópia de segurança
Cópia diária automática do banco (7 últimas, pasta `backups`), mais "Fazer cópia agora" e "Restaurar" no app.

## Dependências e APK
- `npm audit` roda no CI e quebra a compilação com vulnerabilidade alta.
- O APK pode ser assinado com chave própria (veja abaixo). Sem ela, usa a chave de testes.

### Assinar o APK com chave própria (uma vez)
No seu PC, com o Java instalado:
```
keytool -genkeypair -v -keystore deck.jks -alias deck -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 deck.jks   (no Windows PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("deck.jks")))
```
No GitHub: Settings → Secrets and variables → Actions → New repository secret, crie `DECK_KEYSTORE_B64` (a saída do base64), `DECK_KEYSTORE_SENHA`, `DECK_KEY_ALIAS` (deck) e `DECK_KEY_SENHA`. Guarde o `deck.jks` em local seguro e **nunca** o coloque no repositório. Na primeira vez, desinstale o app antigo do celular (a assinatura muda).

## Limites conhecidos
- Quem tem acesso físico ao PC desbloqueado pode aprovar aparelhos.
- O celular com a chave ativa tem as permissões concedidas até ser desconectado ou a chave vencer.
- O tráfego é cifrado, mas a rede local ainda expõe que o Deck existe (descoberta por UDP).
