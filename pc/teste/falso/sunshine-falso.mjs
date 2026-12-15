// Sunshine de mentira, só para os testes: mesma conversa HTTPS (senha, /api/pin) em outra porta.
import https from 'node:https';
import fs from 'node:fs';
import selfsigned from 'selfsigned';
const [, , conf, porta, registro] = process.argv;
const pems = await selfsigned.generate([{ name: 'commonName', value: 'falso' }], { days: 1, keySize: 2048 });
let cred = null;
const log = (o) => fs.appendFileSync(registro, JSON.stringify(o) + '\n');
log({ conf: fs.readFileSync(conf, 'utf8') });
https.createServer({ key: pems.private, cert: pems.cert }, (req, res) => {
  let t = '';
  req.on('data', (d) => { t += d; });
  req.on('end', () => {
    const fim = (s, o = {}) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    let corpo = {};
    try { corpo = t ? JSON.parse(t) : {}; } catch {}
    if (req.url === '/api/password' && req.method === 'POST' && !cred) {
      cred = `Basic ${Buffer.from(`${corpo.newUsername}:${corpo.newPassword}`).toString('base64')}`;
      return fim(200, { status: true });
    }
    if (!cred || req.headers.authorization !== cred) return fim(401);
    if (req.url === '/api/apps') return fim(200, { apps: [] });
    if (req.url === '/api/pin') { log({ pin: corpo }); return fim(corpo.pin === '1234' ? 200 : 400, { status: corpo.pin === '1234' }); }
    if (req.url === '/api/clients/list') return fim(200, { named_certs: [{ name: 'Celular', uuid: 'abc' }] });
    if (req.url === '/api/clients/unpair-all') return fim(200, {});
    fim(404);
  });
}).listen(Number(porta), '127.0.0.1');
