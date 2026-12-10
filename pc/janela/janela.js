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

function mostrar(e) {
  atual = e;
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
  $('lista').replaceChildren(...(e.aparelhos.length ? e.aparelhos : [null]).map((a) => {
    const tr = document.createElement('tr');
    for (const texto of a ? [a.ip, new Date(a.desde).toLocaleString('pt-BR')] : ['Nenhum aparelho pareado', '']) {
      const td = document.createElement('td');
      td.textContent = texto;
      tr.append(td);
    }
    return tr;
  }));
  mostrarEmails(e.emails);
  $('faixaEspelho').hidden = !e.espelho.ativo;
  $('nomeEspelho').textContent = e.espelho.nome ?? '';
  contar();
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
      s.textContent = 'Função fixa';
      linha.append(s);
    }
    return linha;
  }));
}

document.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-aba]').forEach((x) => x.classList.toggle('atual', x === b));
  document.querySelectorAll('main section').forEach((s) => { s.hidden = s.id !== b.dataset.aba; });
}));
$('modo').addEventListener('change', () => window.deck.modoEmails($('modo').value).then(mostrar));
$('privacidade').addEventListener('click', () => window.deck.privacidade());
$('testar').addEventListener('click', async () => {
  const r = await window.deck.testarEmail();
  $('situacao').textContent = r.ok ? 'Teste enviado. Em alguns segundos ele aparece aqui e no celular.' : `Não deu certo: ${r.erro}`;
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
$('pararEspelho').addEventListener('click', () => window.deck.espelhoParar().then(mostrar));
document.querySelector('[data-aba=espelho]').addEventListener('click', listarJanelas);

window.deck.estado().then(mostrar);
window.deck.atalhos().then(desenharAtalhos);
window.deck.aoMudar(() => window.deck.estado().then(mostrar));
setInterval(contar, 1000);
