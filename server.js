const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const clients = new Set();
const waiting = [];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function send(client, message) {
  if (client && client.ws.readyState === WebSocket.OPEN) {
    client.ws.send(JSON.stringify(message));
  }
}

function removeFromWaiting(client) {
  const index = waiting.indexOf(client);
  if (index !== -1) waiting.splice(index, 1);
}

function enqueue(client) {
  if (!client || client.ws.readyState !== WebSocket.OPEN || client.phase === 'waiting') return;
  client.phase = 'waiting';
  client.peer = null;
  waiting.push(client);
  send(client, { type: 'searching', queueSize: waiting.length });
  tryMatch();
}

function tryMatch() {
  while (waiting.length > 1) {
    const candidatePairs = [];
    for (let i = 0; i < waiting.length - 1; i += 1) {
      for (let j = i + 1; j < waiting.length; j += 1) {
        const firstCandidate = waiting[i];
        const secondCandidate = waiting[j];
        if (firstCandidate.blockedPeer !== secondCandidate && secondCandidate.blockedPeer !== firstCandidate) {
          candidatePairs.push([i, j]);
        }
      }
    }
    if (!candidatePairs.length) break;
    const [firstIndex, secondIndex] = candidatePairs[Math.floor(Math.random() * candidatePairs.length)];

    const second = waiting.splice(secondIndex, 1)[0];
    const first = waiting.splice(firstIndex, 1)[0];

    if (!first || !second || first.ws.readyState !== WebSocket.OPEN || second.ws.readyState !== WebSocket.OPEN) {
      if (first && first.ws.readyState === WebSocket.OPEN) enqueue(first);
      if (second && second.ws.readyState === WebSocket.OPEN) enqueue(second);
      continue;
    }

    const roomId = crypto.randomUUID();
    first.phase = 'matched';
    second.phase = 'matched';
    first.blockedPeer = null;
    second.blockedPeer = null;
    first.roomId = roomId;
    second.roomId = roomId;
    first.peer = second;
    second.peer = first;

    send(first, { type: 'matched', roomId, peerName: second.name, initiator: true });
    send(second, { type: 'matched', roomId, peerName: first.name, initiator: false });
  }
}

function detach(client, notifyPeer = true) {
  removeFromWaiting(client);
  const peer = client.peer;
  client.peer = null;
  client.roomId = null;
  client.phase = 'idle';

  if (peer) {
    peer.peer = null;
    peer.roomId = null;
    peer.phase = 'idle';
    if (notifyPeer) send(peer, { type: 'peer-left', message: 'طرف مقابل از چت خارج شد.' });
    if (peer.ws.readyState === WebSocket.OPEN) enqueue(peer);
  }
}

function parseMessage(raw) {
  try {
    const value = JSON.parse(raw.toString());
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

const server = http.createServer((request, response) => {
  const requestPath = new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname;
  if (requestPath === '/health') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ ok: true, service: 'randchat-signaling', waiting: waiting.length }));
    return;
  }

  const relativePath = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (error, file) => {
    if (error) {
      if (error.code === 'ENOENT') {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Not found');
      } else {
        response.writeHead(500);
        response.end('Server error');
      }
      return;
    }
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      'content-type': MIME_TYPES[extension] || 'application/octet-stream',
      'cache-control': extension === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    response.end(file);
  });
});

const websocketServer = new WebSocket.Server({ server, path: '/ws' });

websocketServer.on('connection', (ws) => {
  const client = { ws, name: 'مهمان', phase: 'idle', roomId: null, peer: null, blockedPeer: null };
  clients.add(client);
  send(client, { type: 'ready' });

  ws.on('message', (raw) => {
    const message = parseMessage(raw);
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'join') {
      const name = String(message.name || '').trim().slice(0, 24);
      if (!name) {
        send(client, { type: 'error', message: 'یک نام نمایشی کوتاه وارد کن.' });
        return;
      }
      detach(client, false);
      client.name = name;
      enqueue(client);
      return;
    }

    if (message.type === 'signal' && client.peer) {
      send(client.peer, { type: 'signal', data: message.data });
      return;
    }

    if (message.type === 'chat' && client.peer) {
      const text = String(message.text || '').trim().slice(0, 500);
      if (text) send(client.peer, { type: 'chat', name: client.name, text });
      return;
    }

    if (message.type === 'next') {
      if (client.peer) {
        client.blockedPeer = client.peer;
        client.peer.blockedPeer = client;
      }
      detach(client);
      enqueue(client);
      return;
    }

    if (message.type === 'leave') {
      detach(client);
      return;
    }

    if (message.type === 'ping') send(client, { type: 'pong' });
  });

  ws.on('close', () => {
    detach(client);
    clients.delete(client);
  });

  ws.on('error', () => {
    detach(client, false);
    clients.delete(client);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`RandChat is listening on http://0.0.0.0:${PORT}`);
});
