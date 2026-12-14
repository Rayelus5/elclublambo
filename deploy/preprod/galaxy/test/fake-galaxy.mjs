// A fake color of the game for proxy.test.sh (scaling step 4b). As a server (COLOR=blue|green, port 8080): its health
// says its color, any other path echoes the color and the headers the porter passed on, and an upgrade request becomes
// a raw stream that writes its color and then a byte every 200 ms (like a group run's socket).
// As a client (`node fake-galaxy.mjs stream <port> <path> <marker>`): opens that stream through the porter and, once
// the marker file exists (the test reloaded the porter), checks the stream goes on for 3 s more.
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';

if (process.argv[2] === 'stream') {
  const [port, path, marker] = process.argv.slice(3);
  const socket = net.connect(Number(port), '127.0.0.1', () => {
    socket.write(`GET ${path} HTTP/1.1\r\nHost: galaxysurvivor.es\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
  });
  let head = '';
  let after = 0;
  let since = 0;
  let closed = false;
  socket.on('data', (b) => {
    if (since) after += b.length;
    else head += b.toString();
  });
  socket.on('close', () => (closed = true));
  socket.on('error', () => (closed = true));
  const done = (ok, why) => {
    console.log(JSON.stringify({ ok, why, after, head: head.slice(0, 160) }));
    process.exit(ok ? 0 : 1);
  };
  setInterval(() => {
    if (closed) done(false, 'closed');
    if (!since && existsSync(marker)) since = Date.now();
    if (since && Date.now() - since > 3000) done(head.startsWith('HTTP/1.1 101') && after >= 10, 'window');
  }, 50);
  setTimeout(() => done(false, 'timeout'), 30_000);
} else {
  const color = process.env.COLOR;
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/galaxy/api/health') return res.end(JSON.stringify({ ok: true, db: 'up', color }));
    res.end(JSON.stringify({ color, path: req.url, host: req.headers.host, cfip: req.headers['cf-connecting-ip'] ?? null }));
  });
  server.on('upgrade', (_req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.write(`${color}\n`);
    const beat = setInterval(() => socket.write('.'), 200);
    const stop = () => clearInterval(beat);
    socket.on('close', stop);
    socket.on('error', stop);
  });
  server.listen(8080);
}
