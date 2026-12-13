# Segurança

O Deck de Mesa abre um servidor HTTPS na rede local do seu PC, então segurança importa aqui.

## Como reportar uma falha

Abra uma [vulnerabilidade privada](../../security/advisories/new) neste repositório (aba **Security → Report a vulnerability**). Se não aparecer, abra uma issue pedindo contato, sem detalhar a falha.

Inclua a versão, o que dá para fazer e como repetir. Não coloque códigos de pareamento reais.

## O que já é protegido

HTTPS com certificado fixado, pareamento com código de uso único **e aprovação no PC**, chave individual por aparelho com validade e permissões, limite de tentativas, registro de atividade e banco local protegido. O detalhamento está em [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Versões

Só a última versão publicada em [Releases](../../releases/latest) recebe correções.
