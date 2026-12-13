// Banco local (SQLite) do Deck Core: aparelhos pareados e registro de atividade.
// Regras: só consultas parametrizadas (nada de montar SQL com texto de fora) e nenhum segredo
// guardado em claro: do token só existe o hash.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const ESCOPOS = ['ler', 'midia', 'atalhos', 'espelho'];
export const ESCOPOS_PADRAO = ['ler', 'midia', 'atalhos'];
export const VALIDADE_TOKEN = 90 * 24 * 3600 * 1000;
const RETENCAO_LOG = 90 * 24 * 3600 * 1000;
const MAX_LINHAS_LOG = 20_000;
const BACKUPS_MANTIDOS = 7;
const NOME_BACKUP = /^deck-\d{8}-\d{6}(_\d{1,3})?\.db$/;

export const escoposValidos = (lista) => [...new Set((Array.isArray(lista) ? lista : []).filter((e) => ESCOPOS.includes(e)))];
const limpar = (t, max) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export function abrirBanco(pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, 'deck.db');
  const pastaBackup = path.join(pasta, 'backups');
  let db = new DatabaseSync(arquivo);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS aparelhos (
      id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
      escopos TEXT NOT NULL, criado INTEGER NOT NULL, expira INTEGER NOT NULL,
      ultimo_uso INTEGER, ip TEXT, revogado INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS auditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, aparelho TEXT, ip TEXT,
      evento TEXT NOT NULL, detalhe TEXT
    );
    CREATE INDEX IF NOT EXISTS auditoria_ts ON auditoria (ts);
  `);

  // Migração: versões antigas guardavam os aparelhos em aparelhos.json.
  const antigo = path.join(pasta, 'aparelhos.json');
  if (fs.existsSync(antigo)) {
    try {
      const lista = JSON.parse(fs.readFileSync(antigo, 'utf8'));
      const ins = db.prepare('INSERT OR IGNORE INTO aparelhos (id, nome, tipo, hash, escopos, criado, expira, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      let n = 0;
      for (const a of Array.isArray(lista) ? lista : []) {
        if (typeof a?.hash !== 'string' || !/^[a-f0-9]{64}$/.test(a.hash)) continue;
        const criado = Date.parse(a.desde) || Date.now();
        // aparelhos já pareados mantêm tudo o que podiam fazer antes
        ins.run(`mig${(n += 1)}${a.hash.slice(0, 8)}`, 'Celular', 'android', a.hash, ESCOPOS.join(','), criado, Date.now() + VALIDADE_TOKEN, limpar(a.ip, 45));
      }
      fs.renameSync(antigo, `${antigo}.migrado`);
    } catch { /* arquivo ilegível: segue sem migrar */ }
  }

  const agora = () => Date.now();
  const linha = (r) => r && ({
    id: r.id, nome: r.nome, tipo: r.tipo, escopos: String(r.escopos).split(',').filter(Boolean),
    criado: Number(r.criado), expira: Number(r.expira), ultimoUso: r.ultimo_uso == null ? null : Number(r.ultimo_uso),
    ip: r.ip, revogado: Boolean(r.revogado),
  });

  const api = {
    aparelhos: {
      listar: () => db.prepare('SELECT * FROM aparelhos WHERE revogado = 0 ORDER BY criado').all().map(linha),
      porHash: (hash) => linha(db.prepare('SELECT * FROM aparelhos WHERE hash = ? AND revogado = 0').get(hash)),
      // o token existiu alguma vez (mesmo revogado)? Separa um token velho de um chute.
      existiu: (hash) => Boolean(db.prepare('SELECT 1 AS x FROM aparelhos WHERE hash = ?').get(hash)),
      inserir({ id, nome, tipo, hash, escopos, ip }) {
        const t = agora();
        db.prepare('INSERT INTO aparelhos (id, nome, tipo, hash, escopos, criado, expira, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, limpar(nome, 40) || 'Aparelho', limpar(tipo, 12) || 'web', hash, escoposValidos(escopos).join(','), t, t + VALIDADE_TOKEN, limpar(ip, 45));
      },
      tocar(id, ate) { db.prepare('UPDATE aparelhos SET ultimo_uso = ?, expira = ? WHERE id = ? AND revogado = 0').run(agora(), ate, id); },
      revogar: (id) => Number(db.prepare('UPDATE aparelhos SET revogado = 1 WHERE id = ? AND revogado = 0').run(String(id)).changes),
      revogarTodos: () => Number(db.prepare('UPDATE aparelhos SET revogado = 1 WHERE revogado = 0').run().changes),
      definirEscopos: (id, escopos) => Number(db.prepare('UPDATE aparelhos SET escopos = ? WHERE id = ? AND revogado = 0').run(escoposValidos(escopos).join(','), String(id)).changes),
    },
    auditoria: {
      // Nunca passe token, código ou cookie aqui. `detalhe` é só texto curto e sem quebras de linha.
      registrar(evento, { aparelho = null, ip = null, detalhe = null } = {}) {
        db.prepare('INSERT INTO auditoria (ts, aparelho, ip, evento, detalhe) VALUES (?, ?, ?, ?, ?)')
          .run(agora(), aparelho ? limpar(aparelho, 40) : null, ip ? limpar(ip, 45) : null, limpar(evento, 40), detalhe ? limpar(detalhe, 200) : null);
      },
      recentes: (n = 30) => db.prepare('SELECT ts, aparelho, ip, evento, detalhe FROM auditoria ORDER BY id DESC LIMIT ?').all(Math.max(1, Math.min(200, Math.trunc(Number(n)) || 30)))
        .map((r) => ({ ts: Number(r.ts), aparelho: r.aparelho, ip: r.ip, evento: r.evento, detalhe: r.detalhe })),
      contar: (evento, desde) => Number(db.prepare('SELECT COUNT(*) AS n FROM auditoria WHERE evento = ? AND ts >= ?').get(String(evento), Number(desde)).n),
      limpar() {
        db.prepare('DELETE FROM auditoria WHERE ts < ?').run(agora() - RETENCAO_LOG);
        db.prepare('DELETE FROM auditoria WHERE id <= (SELECT COALESCE(MAX(id), 0) - ? FROM auditoria)').run(MAX_LINHAS_LOG);
      },
    },
    backup: {
      fazer() {
        fs.mkdirSync(pastaBackup, { recursive: true });
        const d = new Date();
        const p = (n, l = 2) => String(n).padStart(l, '0');
        const base = `deck-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
        let nome = `${base}.db`;
        for (let i = 1; fs.existsSync(path.join(pastaBackup, nome)) && i < 100; i += 1) nome = `${base}_${i}.db`;
        const destino = path.join(pastaBackup, nome);
        db.prepare('VACUUM INTO ?').run(destino);
        api.backup.listar().slice(BACKUPS_MANTIDOS).forEach((b) => fs.rmSync(path.join(pastaBackup, b.nome), { force: true }));
        return nome;
      },
      listar() {
        try {
          return fs.readdirSync(pastaBackup).filter((n) => NOME_BACKUP.test(n)).sort().reverse()
            .map((nome) => ({ nome, tamanho: fs.statSync(path.join(pastaBackup, nome)).size }));
        } catch { return []; }
      },
      // Só aceita nomes que o próprio app criou (sem caminhos) e confere se o arquivo é um banco válido.
      restaurar(nome) {
        if (!NOME_BACKUP.test(String(nome))) return false;
        const origem = path.join(pastaBackup, nome);
        if (!fs.existsSync(origem)) return false;
        try {
          const teste = new DatabaseSync(origem, { readOnly: true });
          const ok = teste.prepare("SELECT name FROM sqlite_master WHERE name IN ('aparelhos','auditoria')").all().length === 2;
          teste.close();
          if (!ok) return false;
          db.exec('BEGIN');
          db.prepare('ATTACH DATABASE ? AS bk').run(origem);
          db.exec('DELETE FROM aparelhos; DELETE FROM auditoria; INSERT INTO aparelhos SELECT * FROM bk.aparelhos; INSERT INTO auditoria SELECT * FROM bk.auditoria; COMMIT;');
          db.exec('DETACH DATABASE bk');
          return true;
        } catch {
          try { db.exec('ROLLBACK'); } catch {}
          try { db.exec('DETACH DATABASE bk'); } catch {}
          return false;
        }
      },
    },
    fechar() { try { db.close(); } catch {} },
  };

  // Backup automático: um por dia, na hora de abrir o app.
  const ultimo = api.backup.listar()[0];
  if (!ultimo || Date.now() - fs.statSync(path.join(pastaBackup, ultimo.nome)).mtimeMs > 24 * 3600 * 1000) {
    try { api.backup.fazer(); } catch { /* backup é extra: nunca impede o app de abrir */ }
  }
  api.auditoria.limpar();
  return api;
}
