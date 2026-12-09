# Segurança

O Deck de Mesa abre um servidor HTTPS na rede local do seu PC, então segurança importa aqui.

## Como reportar uma falha

Abra uma [vulnerabilidade privada](../../security/advisories/new) neste repositório (aba **Security → Report a vulnerability**). Se não aparecer, abra uma issue pedindo contato, sem detalhar a falha.

Inclua a versão, o que dá para fazer e como repetir. Não coloque códigos de pareamento reais.

## O que já é protegido

HTTPS com certificado fixado, pareamento com código de 8 dígitos de uso único, chave por celular (só o hash fica no PC), o celular envia só identificadores de atalho, e o servidor recusa quem está fora da rede local. Os detalhes estão na seção Segurança do [README](README.md).

## Versões

Só a última versão publicada em [Releases](../../releases/latest) recebe correções.
