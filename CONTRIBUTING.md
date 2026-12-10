# Contribuindo

Obrigado por querer ajudar. Este guia diz o que o projeto aceita e como mandar sua mudança.

## O que combina com o projeto

O Deck de Mesa é um painel de mesa e um stream deck que roda só na sua rede. Entram melhorias que ajudem o dia a dia no computador: novos blocos, atalhos, temas, correções e melhor suporte a aparelhos.

Não entram:
- Qualquer coisa que mande dados para a internet (o clima é a única exceção).
- Comandos livres vindos do celular. O celular só envia o identificador de um atalho, e o que ele faz fica definido no PC.
- Temas que usem nome, logo ou fonte de marcas de terceiros. Temas usam só cores e fontes livres.
- Dependências novas sem motivo claro. Cada uma vira algo a manter e a vigiar.

## Como contribuir

1. Abra uma [issue](../../issues/new/choose) para combinar antes de mexer em algo grande.
2. Faça um fork e crie uma branch com um nome que diga o que muda.
3. Em `pc/`, rode `npm install` e `npm test`. Os testes cobrem servidor, pareamento, e-mails, atalhos e Bluetooth, e no Windows rodam os ajudantes de verdade.
4. Mexeu na tela do celular? Abra `https://IP-DO-PC:3443` no navegador e confira em telas pequenas (de 640×270 a 915×412) e nos quatro temas.
5. Abra o pull request. O modelo pede o que mudou e como você testou.

## Checklist do pull request

- [ ] Uma mudança por pull request, com título que diz o que muda.
- [ ] `npm test` passa e o build do GitHub Actions fica verde.
- [ ] Nenhum dado pessoal em código, prints ou mensagens de commit. Prints usam dados de exemplo.
- [ ] Texto da interface em português do Brasil, frases simples.
- [ ] Mudou comportamento? Atualize o [CHANGELOG.md](CHANGELOG.md) e, se preciso, o README.
- [ ] Mexeu em segurança (pareamento, rotas do servidor, certificado)? Explique no pull request e adicione um teste em `pc/teste/servidor.test.js`.

## Estilo

- Siga o `.editorconfig`.
- Prefira código simples e comentários que explicam o porquê, não o quê.
- Rotas que mudam algo exigem aparelho pareado e pedido vindo da própria página.

## Falhas de segurança

Não abra issue pública. Veja o [SECURITY.md](SECURITY.md).

Ao participar, você concorda em seguir o [Código de Conduta](CODE_OF_CONDUCT.md).
