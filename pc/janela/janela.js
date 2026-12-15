const $ = (id) => document.getElementById(id);
let atual = null;

function situacao(m) {
  if (m.estado === 'desligado') return 'Desligado.';
  if (m.estado === 'bloqueado') return 'O Windows está bloqueando o acesso às notificações. Abra a privacidade do Windows e permita, ou deixe o Outlook clássico aberto.';
  if (m.estado === 'indisponivel') return 'Não consegui ler as notificações neste PC.';
  return m.fonte === 'outlook' ? 'Lendo os não lidos do Outlook clássico.' : 'Lendo as notificações do Outlook que o Windows recebe.';
}

function mostrarEmails(m) {
  if (document.activeElement !== $('modo')) $('modo').value = m.modo;
  $('situacao').textContent = situacao(m);
  $('detectados').replaceChildren(...(m.lista.length ? m.lista : [{ de: 'Nenhum e-mail agora', assunto: '' }]).map((x) => {
    const tr = document.createElement('tr');
    for (const texto of [x.de, x.assunto]) {
      const td = document.createElement('td');
      td.textContent = texto;
      tr.append(td);
    }
    return tr;
  }));
}


const NOME_ESCOPO = { ler: 'ver o painel', midia: 'controlar música e volume', atalhos: 'usar atalhos', espelho: 'ver a tela do PC' };
const NOME_EVENTO = {
  pareamento_codigo: 'Código de pareamento gerado', pareamento_pedido: 'Aparelho pediu para parear', pareamento_aprovado: 'Aparelho aprovado',
  pareamento_recusado: 'Aparelho recusado', pareamento_expirou: 'Pedido de pareamento expirou', pareamento_falha: 'Código de pareamento errado',
  pareamento_substituido: 'Pedido antigo substituído', auth_falha: 'Chave de acesso inválida', token_velho: 'Aparelho revogado ou vencido tentou entrar',
  escopo_negado: 'Ação sem permissão', limite: 'Pedidos demais (limitado)', ip_bloqueado: 'Origem bloqueada por tentativas demais',
  acao: 'Ação executada', pedido_invalido: 'Pedido inválido', revogar: 'Aparelho desconectado', revogar_todos: 'Todos desconectados',
  ws_aberto: 'Conexão em tempo real aberta', ws_recusado: 'Conexão em tempo real recusada', ws_invalido: 'Mensagem inválida na conexão',
  espelho_ligado: 'Espelho ligado', espelho_desligado: 'Espelho desligado',
};
const celula = (tr, texto) => { const td = document.createElement('td'); td.textContent = texto; tr.append(td); return td; };

function desenharAparelhos(e) {
  const linhas = e.aparelhos.length ? e.aparelhos : [null];
  $('lista').replaceChildren(...linhas.map((a) => {
    const tr = document.createElement('tr');
    if (!a) { celula(tr, 'Nenhum aparelho pareado'); return tr; }
    celula(tr, `${a.nome} (${a.ip ?? '?'})`);
    celula(tr, a.escopos.map((x) => NOME_ESCOPO[x] ?? x).join(', ') || 'nada');
    celula(tr, a.ultimoUso ? new Date(a.ultimoUso).toLocaleString('pt-BR') : `pareou em ${new Date(a.desde).toLocaleString('pt-BR')}`);
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Desconectar';
    b.addEventListener('click', () => { if (confirm(`Desconectar "${a.nome}"?`)) window.deck.revogarAparelho(a.id).then(mostrar); });
    td.append(b); tr.append(td);
    return tr;
  }));
  const seg = e.seguranca;
  $('resumoSeg').textContent = `${seg.aparelhos} aparelho(s) pareado(s), ${seg.conectados} conectado(s) em tempo real` + (seg.bloqueados.length ? `, ${seg.bloqueados.length} origem(ns) bloqueada(s) por tentativas demais.` : '.');
  $('atividade').replaceChildren(...(e.atividade.length ? e.atividade : [null]).map((l) => {
    const tr = document.createElement('tr');
    if (!l) { celula(tr, 'Nada ainda'); return tr; }
    celula(tr, new Date(l.ts).toLocaleString('pt-BR'));
    celula(tr, (NOME_EVENTO[l.evento] ?? l.evento) + (l.detalhe ? `: ${l.detalhe}` : ''));
    celula(tr, l.ip ?? '');
    return tr;
  }));
  if (document.activeElement !== $('listaBackup')) {
    $('listaBackup').replaceChildren(...e.backups.map((b) => { const o = document.createElement('option'); o.value = b.nome; o.textContent = b.nome.replace(/^deck-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2}).*/, '$3/$2/$1 $4:$5:$6'); return o; }));
  }
}

let pedidoMostrado = null;
function desenharPedido(e) {
  const p = e.pendente;
  $('pedido').hidden = !p;
  if (!p) { pedidoMostrado = null; return; }
  $('pedidoTitulo').textContent = `Aceitar o aparelho "${p.nome}"?`;
  $('pedidoInfo').textContent = `Pediu para parear a partir de ${p.ip}. Só aceite se foi você agora. Resta ${p.segundos} s.`;
  if (pedidoMostrado !== p.id) {
    pedidoMostrado = p.id;
    $('pedidoEscopos').replaceChildren(...p.escopos.map((x) => {
      const l = document.createElement('label');
      const c = document.createElement('input');
      c.type = 'checkbox'; c.value = x; c.checked = p.padrao.includes(x);
      l.append(c, ` ${NOME_ESCOPO[x] ?? x}${x === 'espelho' ? ' (mostra tudo da janela escolhida)' : ''}`);
      return l;
    }));
  }
}
const escoposMarcados = () => [...$('pedidoEscopos').querySelectorAll('input:checked')].map((c) => c.value);
$('pedidoAceitar').addEventListener('click', () => window.deck.aprovar(atual.pendente.id, escoposMarcados()).then(mostrar));
$('pedidoRecusar').addEventListener('click', () => window.deck.recusar(atual.pendente.id).then(mostrar));
$('fazerBackup').addEventListener('click', () => window.deck.backupFazer().then((e) => { mostrar(e); $('msgBackup').textContent = 'Cópia feita.'; }));
$('restaurarBackup').addEventListener('click', async () => {
  const nome = $('listaBackup').value;
  if (!nome || !confirm('Voltar para esta cópia? Aparelhos e registro de agora serão substituídos e os celulares talvez precisem parear de novo.')) return;
  const r = await window.deck.backupRestaurar(nome);
  mostrar(r.estado);
  $('msgBackup').textContent = r.ok ? 'Cópia restaurada.' : 'Não consegui restaurar essa cópia.';
});
// o tempo do pedido e a atividade se atualizam sozinhos
setInterval(() => { if (atual?.pendente || !$('aparelhos').hidden) window.deck.estado().then(mostrar); }, 3000);

function mostrar(e) {
  atual = e;
  marcadas = e.emailsFontes ?? [];
  $('versao').textContent = `versão ${e.versao}`;
  $('qr').hidden = !e.qr;
  if (e.qr) $('qr').src = e.qr;
  $('codigo').textContent = e.codigo ? `${e.codigo.slice(0, 4)} ${e.codigo.slice(4)}` : '';
  $('gerar').textContent = e.codigo ? 'Gerar outro' : 'Gerar QR code';
  $('endereco').textContent = e.ips.length
    ? `Pelo navegador: ${e.ips.map((ip) => `https://${ip}:${e.porta}`).join('  ou  ')}`
    : 'Este PC não está em uma rede local.';
  $('autostart').checked = e.autostart;
  $('cidade').textContent = e.local.nome;
  desenharAparelhos(e);
  desenharPedido(e);
  $('avisoAdmin').hidden = !e.admin;
  mostrarEmails(e.emails);
  desenharPainel(e);
  $('faixaEspelho').hidden = !e.espelho.ativo;
  $('nomeEspelho').textContent = e.espelho.nome ?? '';
  $('avisoEspelho').textContent = '';
  mostrarInfoEspelho(e);
  mostrarSunshine(e);
  contar();
}

function mostrarInfoEspelho(e) {
  const m = e.espelho;
  $('infoEspelho').textContent = m.ativo
    ? `Vídeo ao vivo · aparelhos assistindo agora: ${m.assistindo ?? 0}${m.erro ? ` · ${m.erro}` : ''}`
    : '';
}

function contar() {
  if (!atual?.expira) { $('validade').textContent = ''; return; }
  const s = Math.max(0, Math.round((atual.expira - Date.now()) / 1000));
  $('validade').textContent = `Vale por mais ${s} s. Não compartilhe.`;
  if (s === 0) window.deck.estado().then(mostrar);
}

function desenharAtalhos(lista) {
  $('editor').replaceChildren(...lista.map((a) => {
    const linha = document.createElement('div');
    linha.className = 'atalho';
    linha.dataset.id = a.id;
    const nome = document.createElement('input');
    nome.type = 'text';
    nome.value = a.nome;
    nome.maxLength = 24;
    nome.setAttribute('aria-label', 'Nome do botão');
    linha.append(nome);
    if (a.passos) {
      const t = document.createElement('textarea');
      t.value = a.passos.filter((p) => p.tipo === 'abrir').map((p) => p.alvo).join('\n');
      t.setAttribute('aria-label', `O que ${a.nome} abre`);
      linha.append(t);
    } else if (a.tipo === 'abrir') {
      const i = document.createElement('input');
      i.type = 'text';
      i.value = a.alvo;
      i.setAttribute('aria-label', `O que ${a.nome} abre`);
      linha.append(i);
    } else {
      const s = document.createElement('div');
      s.className = 'fraco';
      s.textContent = a.tipo === 'pasta' ? `Pasta com ${a.itens.length} botão(ões)` : a.tipo === 'texto' ? 'Texto pronto' : a.meu && a.passos ? `Sequência de ${a.passos.length} passo(s)` : 'Função fixa';
      linha.append(s);
    }
    if (a.meu) {
      const x = document.createElement('button');
      x.type = 'button'; x.textContent = 'Apagar';
      x.addEventListener('click', () => { if (confirm(`Apagar o botão "${a.nome}"?`)) window.deck.apagarAtalho(a.id).then((l) => { desenharAtalhos(l); desenharItensPasta(l); }); });
      linha.append(x);
    }
    return linha;
  }));
}

const AJUDA_MODO = {
  abrir: ['Endereço ou programa', 'Exemplo: https://exemplo.com ou notepad.exe'],
  texto: ['Escreva o texto que será colado', 'O botão copia o texto e aperta Ctrl+V. O que estava copiado antes é substituído.'],
  sequencia: ['abrir https://exemplo.com\nesperar 2\ntecla ctrl+shift+s', 'Um passo por linha: abrir, esperar (segundos, até 10), tecla (ex.: ctrl+c), texto, mic mudo / mic ativo / mic alternar, pausar, bloquear. No máximo 20 passos e 60 s de espera no total.'],
  pasta: ['', 'Marque os botões que ficarão dentro da pasta (até 11).'],
};
function desenharItensPasta(lista) {
  $('novoItens').replaceChildren(...lista.filter((a) => a.tipo !== 'pasta').map((a) => {
    const l = document.createElement('label');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.value = a.id;
    l.append(c, ` ${a.nome}`);
    return l;
  }));
}
function ajustarModo() {
  const m = $('novoModo').value;
  $('novoValor').hidden = m === 'pasta';
  $('novoItens').hidden = m !== 'pasta';
  $('novoValor').placeholder = AJUDA_MODO[m][0];
  $('novoAjuda').textContent = AJUDA_MODO[m][1];
}
$('novoModo').addEventListener('change', ajustarModo);
ajustarModo();
$('novoCriar').addEventListener('click', async () => {
  const r = await window.deck.criarAtalho({
    nome: $('novoNome').value, modo: $('novoModo').value, valor: $('novoValor').value,
    itens: [...$('novoItens').querySelectorAll('input:checked')].map((c) => c.value),
  });
  $('novoMsg').textContent = r.ok ? 'Botão criado. Reabra o app no celular para ver.' : r.erro;
  if (r.ok) { $('novoNome').value = ''; $('novoValor').value = ''; desenharAtalhos(r.lista); desenharItensPasta(r.lista); }
});

document.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-aba]').forEach((x) => x.classList.toggle('atual', x === b));
  document.querySelectorAll('main section').forEach((s) => { s.hidden = s.id !== b.dataset.aba; });
}));
$('modo').addEventListener('change', () => window.deck.modoEmails($('modo').value).then(mostrar));
let marcadas = [];
const mesma = (a, b) => a.app === b.app && a.origem === b.origem;
async function listarFontes() {
  const lista = await window.deck.emailsDiagnostico();
  if (lista === null) { $('fontes').textContent = 'Não consegui ler as notificações do Windows.'; return; }
  if (!lista.length) { $('fontes').textContent = 'O Windows ainda não recebeu nenhuma notificação. Ligue as notificações do Outlook no site e do navegador, e peça um e-mail de teste.'; return; }
  $('fontes').replaceChildren(...lista.map((f) => {
    const rotulo = document.createElement('label');
    rotulo.className = 'fonte';
    const marca = document.createElement('input');
    marca.type = 'checkbox';
    marca.checked = marcadas.some((x) => mesma(x, f));
    marca.addEventListener('change', () => {
      const resto = marcadas.filter((x) => !mesma(x, f));
      marcadas = marca.checked ? [...resto, { app: f.app, origem: f.origem }] : resto;
      window.deck.emailsFontes(marcadas).then(mostrar);
    });
    const texto = document.createElement('span');
    texto.textContent = `${f.app}${f.origem ? ` · ${f.origem}` : ''} (${f.qtd} aviso${f.qtd > 1 ? 's' : ''}, último às ${new Date(f.ultima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`;
    rotulo.append(marca, texto);
    return rotulo;
  }));
}
async function verBluetooth() {
  $('listaBt').textContent = 'Lendo (pode levar alguns segundos)...';
  const lista = await window.deck.bluetoothDiagnostico();
  if (lista === null) { $('listaBt').textContent = 'Não consegui ler os aparelhos Bluetooth.'; return; }
  if (!lista.length) { $('listaBt').textContent = 'O Windows não encontrou aparelhos Bluetooth pareados. Mouse ou fone com receptor USB próprio não contam como Bluetooth.'; return; }
  $('listaBt').replaceChildren(...lista.map((a) => {
    const p = document.createElement('p');
    p.className = 'fonte';
    const estado = a.conectado === null ? 'estado desconhecido' : a.conectado ? 'conectado' : 'desconectado';
    p.textContent = `${a.nome} · ${a.tipo === 'le' ? 'Bluetooth LE' : 'Bluetooth clássico'} · ${estado} · ${a.bateria === null ? `não informa bateria (${a.nos} itens do Windows)` : `${a.bateria}%`}`;
    if (!a.candidatos?.length) return p;
    const det = document.createElement('div');
    det.className = 'fraco';
    det.style.cssText = 'white-space: pre-wrap; font-size: 11px; margin: 2px 0 8px 12px; user-select: text';
    det.textContent = `Valores de 0 a 100 que o Windows guarda deste aparelho:\n${a.candidatos.join('\n')}`;
    const caixa = document.createElement('div');
    caixa.append(p, det);
    return caixa;
  }));
}
$('verBt').addEventListener('click', verBluetooth);
$('verFontes').addEventListener('click', listarFontes);
$('diagnostico').addEventListener('toggle', () => { if ($('diagnostico').open) listarFontes(); });
$('privacidade').addEventListener('click', () => window.deck.privacidade());
$('testar').addEventListener('click', async () => {
  const botao = $('testar');
  botao.disabled = true;
  $('situacao').textContent = 'Enviando o aviso de teste para o Windows…';
  const r = await window.deck.testarEmail();
  if (!r.ok) { $('situacao').textContent = `Não deu certo: ${r.erro}`; botao.disabled = false; return; }
  // espera o aviso aparecer na lista que vai para o celular
  const marca = Date.now();
  for (let i = 0; i < 15; i += 1) {
    await new Promise((ok) => setTimeout(ok, 1000));
    const e = await window.deck.estado();
    if (e.emails.modo === 'desligado') { $('situacao').textContent = 'Os e-mails estão desligados no app. Ligue a opção acima e tente de novo.'; botao.disabled = false; return; }
    if (e.emails.lista.some((x) => x.de === 'Deck de Mesa')) {
      $('situacao').textContent = 'Funcionou: o aviso de teste chegou ao painel. Se ele não aparecer no celular, abra a aba Espelho e volte ao Painel.';
      botao.disabled = false;
      return;
    }
  }
  $('situacao').textContent = `O aviso foi enviado, mas não chegou ao painel em ${Math.round((Date.now() - marca) / 1000)} segundos. Quase sempre é o Windows: confira em Configurações → Sistema → Notificações se "Windows PowerShell" e "Não perturbe" estão liberados, e veja se o aviso apareceu no canto da tela. Se apareceu e não chegou aqui, abra "Os e-mails não aparecem?" e me mande a lista.`;
  botao.disabled = false;
});
// a lista de e-mails se atualiza sozinha enquanto a aba está aberta
setInterval(() => { if (!$('emails').hidden) window.deck.estado().then((e) => mostrarEmails(e.emails)); }, 5000);
$('gerar').addEventListener('click', () => window.deck.gerarCodigo().then(mostrar));
$('revogar').addEventListener('click', () => {
  if (confirm('Desconectar todos os celulares?')) window.deck.revogar().then(mostrar);
});
$('formCidade').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const r = await window.deck.buscarCidade($('buscaCidade').value);
  const area = $('opcoesCidade');
  if (!r.ok || !r.lista.length) {
    const p = document.createElement('p');
    p.className = 'fraco';
    p.textContent = r.ok ? 'Nenhuma cidade encontrada.' : 'Não consegui buscar. Confira a internet.';
    area.replaceChildren(p);
    return;
  }
  area.replaceChildren(...r.lista.map((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c.nome;
    b.addEventListener('click', () => window.deck.definirCidade(c).then((e) => { mostrar(e); area.replaceChildren(); $('buscaCidade').value = ''; }));
    return b;
  }));
});
$('autostart').addEventListener('change', () => window.deck.autostart($('autostart').checked).then(mostrar));
$('salvar').addEventListener('click', async () => {
  const edicoes = [...$('editor').children].map((linha) => {
    const [nome, campo] = linha.children;
    const e = { id: linha.dataset.id, nome: nome.value };
    if (campo.tagName === 'TEXTAREA') e.abrir = campo.value.split('\n');
    if (campo.tagName === 'INPUT') e.alvo = campo.value;
    return e;
  });
  desenharAtalhos(await window.deck.salvarAtalhos(edicoes));
  $('salvo').textContent = 'Salvo. Reabra o app no celular para ver os nomes novos.';
});

// ---------- editor do painel ----------
const COLS = 12;
const LIN = 8;
let rascunho = null;
let arrastando = false;
let guardar = null;

const cruza = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const livre = (id, caixa) => !Object.entries(rascunho.blocos).some(([outro, b]) => outro !== id && b.on && cruza(caixa, b));
const dentro = (c) => c.x >= 0 && c.y >= 0 && c.w >= 1 && c.h >= 1 && c.x + c.w <= COLS && c.y + c.h <= LIN;

function salvarPainel() {
  clearTimeout(guardar);
  guardar = setTimeout(() => window.deck.painelSalvar(rascunho).then(() => { $('avisoPainel').textContent = 'Salvo.'; }), 250);
}

function mexer(id, mudanca) {
  const b = rascunho.blocos[id];
  const novo = { ...b, ...mudanca };
  if (!dentro(novo) || !livre(id, novo)) return false;
  Object.assign(b, mudanca);
  return true;
}

const PERS_PADRAO = { cores: { fundo: '#101820', bloco: '#1A2632', texto: '#F2F5F7', destaque: '#FFB84D' }, fundo2: null, fonte: 'inter', raio: 100 };
let fontesTema = [];

// Mostra os controles do tema próprio e a prévia ao vivo.
function desenharPersonalizar(e) {
  const ativo = rascunho.tema === 'personalizado';
  $('personalizar').hidden = !ativo;
  const mesa = $('mesa');
  for (const k of ['font-family', '--raioBloco', '--noite']) mesa.style.removeProperty(k);
  if (!ativo) return;
  const p = rascunho.personalizado;
  const vars = window.TemaDeck.derivar(p, e.fontes);
  mesa.style.setProperty('--fundo', vars['--fundo']);
  mesa.style.setProperty('--blocoCor', p.cores.bloco);
  mesa.style.setProperty('--destaque', p.cores.destaque);
  mesa.style.setProperty('--noite', p.cores.fundo);
  mesa.style.fontFamily = vars['--placa'];
  mesa.style.setProperty('--raioBloco', `${10 * (p.raio / 100)}px`);
  const am = $('amostra');
  am.style.setProperty('--blocoCor', p.cores.bloco);
  am.style.setProperty('--textoPrev', p.cores.texto);
  am.style.fontFamily = vars['--placa'];
  am.style.borderRadius = `${10 * (p.raio / 100)}px`;
  if (!$('personalizar').contains(document.activeElement)) {
    $('corFundo').value = p.cores.fundo.toLowerCase();
    $('corBloco').value = p.cores.bloco.toLowerCase();
    $('corTexto').value = p.cores.texto.toLowerCase();
    $('corDestaque').value = p.cores.destaque.toLowerCase();
    $('usarDegrade').checked = Boolean(p.fundo2);
    $('corFundo2').value = (p.fundo2 ?? p.cores.bloco).toLowerCase();
    $('raioPers').value = p.raio;
  }
  $('corFundo2').disabled = !p.fundo2;
  $('raioValor').textContent = `${p.raio}%`;
  if (!$('fontePers').options.length) {
    $('fontePers').replaceChildren(...e.fontes.map((f) => { const o = document.createElement('option'); o.value = f.id; o.textContent = f.nome; return o; }));
  }
  $('fontePers').value = p.fonte;
  const c = window.TemaDeck.avaliar(p);
  $('contraste').textContent = c.texto < 4.5 || c.destaque < 3
    ? 'Atenção: com essas cores o texto pode ficar difícil de ler no celular. Aumente a diferença entre texto e blocos, ou entre destaque e fundo.'
    : 'Leitura boa: as cores têm contraste suficiente.';
}

function mudarPersonalizado(fn) {
  rascunho.personalizado ??= structuredClone(PERS_PADRAO);
  fn(rascunho.personalizado);
  salvarPainel();
  desenharPersonalizar({ fontes: fontesTema });
  desenharPrevias();
}
// atualiza as bolinhas do botão "Personalizado" sem refazer o editor inteiro
function desenharPrevias() {
  const b = [...$('temas').children].at(-1);
  const pts = b?.querySelectorAll('i');
  const p = rascunho.personalizado;
  if (pts?.length === 3 && p) { pts[0].style.background = p.cores.fundo; pts[1].style.background = p.cores.bloco; pts[2].style.background = p.cores.destaque; }
}
for (const [id, chave] of [['corFundo', 'fundo'], ['corBloco', 'bloco'], ['corTexto', 'texto'], ['corDestaque', 'destaque']]) {
  $(id).addEventListener('input', () => mudarPersonalizado((p) => { p.cores[chave] = $(id).value.toUpperCase(); }));
}
$('usarDegrade').addEventListener('change', () => mudarPersonalizado((p) => { p.fundo2 = $('usarDegrade').checked ? $('corFundo2').value.toUpperCase() : null; }));
$('corFundo2').addEventListener('input', () => mudarPersonalizado((p) => { if (p.fundo2) p.fundo2 = $('corFundo2').value.toUpperCase(); }));
$('fontePers').addEventListener('change', () => mudarPersonalizado((p) => { p.fonte = $('fontePers').value; }));
$('raioPers').addEventListener('input', () => mudarPersonalizado((p) => { p.raio = Number($('raioPers').value); }));
$('restaurarPers').addEventListener('click', () => { rascunho.personalizado = structuredClone(PERS_PADRAO); salvarPainel(); desenharPersonalizar({ fontes: fontesTema }); desenharPrevias(); });

function desenharPainel(e) {
  if (arrastando) return;
  rascunho = structuredClone(e.painel);
  const pers = rascunho.personalizado ?? PERS_PADRAO;
  const temaLista = [...e.temas, { id: 'personalizado', nome: 'Personalizado', fonte: '', cores: [pers.cores.fundo, pers.cores.bloco, pers.cores.destaque] }];
  const tema = temaLista.find((t) => t.id === rascunho.tema) ?? temaLista[0];
  fontesTema = e.fontes;
  $('temas').replaceChildren(...temaLista.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(t.id === rascunho.tema));
    b.className = t.id === rascunho.tema ? 'tema atual' : 'tema';
    const pontos = document.createElement('span');
    pontos.className = 'pontos';
    for (const cor of t.cores) { const i = document.createElement('i'); i.style.background = cor; pontos.append(i); }
    b.append(pontos, document.createTextNode(t.nome));
    b.addEventListener('click', () => {
      rascunho.tema = t.id;
      if (t.id === 'personalizado' && !rascunho.personalizado) rascunho.personalizado = structuredClone(PERS_PADRAO);
      salvarPainel();
      desenharPainel({ ...e, painel: rascunho });
    });
    return b;
  }));
  const mesa = $('mesa');
  mesa.style.setProperty('--fundo', tema.cores[0]);
  mesa.style.setProperty('--blocoCor', tema.cores[1]);
  mesa.style.setProperty('--destaque', tema.cores[2]);
  desenharPersonalizar(e);
  const blocos = Object.entries(rascunho.blocos).filter(([, b]) => b.on).map(([id, b]) => {
    const el = document.createElement('div');
    el.className = 'blocoEd';
    el.tabIndex = 0;
    el.style.cssText = `left:${(b.x / COLS) * 100}%;top:${(b.y / LIN) * 100}%;width:${(b.w / COLS) * 100}%;height:${(b.h / LIN) * 100}%`;
    const nome = document.createElement('span');
    nome.textContent = e.blocos[id];
    const fechar = document.createElement('button');
    fechar.type = 'button';
    fechar.className = 'esconder';
    fechar.textContent = '×';
    fechar.setAttribute('aria-label', `Esconder ${e.blocos[id]}`);
    fechar.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    fechar.addEventListener('click', () => { b.on = false; salvarPainel(); desenharPainel({ ...e, painel: rascunho }); });
    const alca = document.createElement('i');
    alca.className = 'alca';
    el.append(nome, fechar, alca);
    arrastar(el, id, e, alca);
    return el;
  });
  mesa.replaceChildren(...blocos);
  $('ocultos').replaceChildren(...Object.entries(rascunho.blocos).filter(([, b]) => !b.on).map(([id, b]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `+ ${e.blocos[id]}`;
    btn.addEventListener('click', () => {
      for (let y = 0; y < LIN; y += 1) for (let x = 0; x < COLS; x += 1) {
        for (const [w, h] of [[b.w, b.h], [3, 2], [2, 2], [1, 1]]) {
          const caixa = { x, y, w, h };
          if (dentro(caixa) && livre(id, caixa)) { Object.assign(b, caixa, { on: true }); salvarPainel(); desenharPainel({ ...e, painel: rascunho }); return; }
        }
      }
      $('avisoPainel').textContent = 'Não há espaço livre. Esconda ou diminua outro bloco.';
    });
    return btn;
  }));
}

function arrastar(el, id, e, alca) {
  const comeco = (ev, redimensionar) => {
    ev.preventDefault();
    ev.stopPropagation();
    arrastando = true;
    el.setPointerCapture(ev.pointerId);
    const caixa = $('mesa').getBoundingClientRect();
    const inicio = { ...rascunho.blocos[id] };
    const [px, py] = [ev.clientX, ev.clientY];
    const mover = (m) => {
      const dx = Math.round(((m.clientX - px) / caixa.width) * COLS);
      const dy = Math.round(((m.clientY - py) / caixa.height) * LIN);
      const alvo = redimensionar ? { w: inicio.w + dx, h: inicio.h + dy } : { x: inicio.x + dx, y: inicio.y + dy };
      if (mexer(id, alvo)) {
        const b = rascunho.blocos[id];
        el.style.cssText = `left:${(b.x / COLS) * 100}%;top:${(b.y / LIN) * 100}%;width:${(b.w / COLS) * 100}%;height:${(b.h / LIN) * 100}%`;
      }
    };
    const soltar = () => {
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', soltar);
      arrastando = false;
      salvarPainel();
    };
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
  };
  el.addEventListener('pointerdown', (ev) => comeco(ev, ev.target === alca));
  el.addEventListener('keydown', (ev) => {
    const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (ev.key === 'Delete') { rascunho.blocos[id].on = false; salvarPainel(); desenharPainel({ ...e, painel: rascunho }); return; }
    if (!passo) return;
    ev.preventDefault();
    const b = rascunho.blocos[id];
    if (mexer(id, ev.shiftKey ? { w: b.w + passo[0], h: b.h + passo[1] } : { x: b.x + passo[0], y: b.y + passo[1] })) {
      salvarPainel();
      desenharPainel({ ...e, painel: rascunho });
      $('mesa').children[[...Object.keys(rascunho.blocos)].filter((k) => rascunho.blocos[k].on).indexOf(id)]?.focus();
    }
  });
}

$('padraoPainel').addEventListener('click', () => window.deck.painelPadrao().then((e) => { mostrar(e); $('avisoPainel').textContent = 'Painel padrão restaurado.'; }));

async function listarJanelas() {
  const lista = await window.deck.espelhoJanelas();
  $('janelasAbertas').replaceChildren(...lista.map((j) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'janelaItem';
    const img = document.createElement('img');
    img.src = j.miniatura;
    img.alt = '';
    const nome = document.createElement('span');
    nome.textContent = j.nome;
    b.append(img, nome);
    b.addEventListener('click', () => window.deck.espelhoIniciar(j.id).then(mostrar));
    return b;
  }));
}
$('atualizarJanelas').addEventListener('click', listarJanelas);
function mostrarSunshine(e) {
  const s = e.sunshine ?? {};
  $('cartaoSunshine').hidden = !s.disponivel;
  $('textoSunshine').textContent = s.erro || (s.rodando
    ? 'Ligado. No celular, abra a tela Espelho: o pareamento é automático e você só aprova o aparelho aqui.'
    : 'Desligado. Vídeo de tela cheia com muito menos atraso, feito para ser rápido.');
  $('botaoSunshine').textContent = s.rodando ? 'Desligar espelho rápido' : 'Ligar espelho rápido';
  $('botaoSunshine').dataset.ligado = s.rodando ? '1' : '';
}
$('botaoSunshine').addEventListener('click', () => {
  const b = $('botaoSunshine');
  b.disabled = true;
  (b.dataset.ligado ? window.deck.sunshineDesligar() : window.deck.sunshineLigar()).then(mostrar).finally(() => { b.disabled = false; });
});
$('pararEspelho').addEventListener('click', () => window.deck.espelhoParar().then(mostrar));
document.querySelector('[data-aba=espelho]').addEventListener('click', listarJanelas);

window.deck.estado().then(mostrar);
window.deck.atalhos().then((l) => { desenharAtalhos(l); desenharItensPasta(l); });
window.deck.aoMudar(() => window.deck.estado().then(mostrar));
setInterval(contar, 1000);
setInterval(() => { if (!$('espelho').hidden && !$('faixaEspelho').hidden) window.deck.estado().then((e) => { mostrarInfoEspelho(e); $('faixaEspelho').hidden = !e.espelho.ativo; }); }, 1000);
