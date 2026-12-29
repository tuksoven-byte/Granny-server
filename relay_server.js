// Минимальный WebSocket-ретранслятор для Granny 3D (1 vs 1)
// Установка: npm init -y && npm install ws
// Запуск: node relay_server.js

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

// Обычный HTTP-ответ, чтобы бесплатные хостинги (Render/Glitch) не засыпали на health-check
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Granny 3D Relay Server is running!\n');
});

const wss = new WebSocketServer({ server });

// Комнаты: code -> Set<WebSocket>
const rooms = new Map();

function broadcastToRoom(code, sender, dataStr) {
    const set = rooms.get(code);
    if (!set) return;
    for (const client of set) {
        if (client !== sender && client.readyState === 1) {
            client.send(dataStr);
        }
    }
}

wss.on('connection', (ws) => {
    ws.roomCode = null;
    ws.isHost = false;

    ws.on('message', (raw) => {
        let msg;
        try {
            msg = JSON.parse(raw.toString());
        } catch {
            return;
        }

        // Создание комнаты хостом
        if (msg.type === 'create' && msg.code) {
            const code = String(msg.code).toUpperCase().slice(0, 6);
            ws.roomCode = code;
            ws.isHost = true;
            if (!rooms.has(code)) rooms.set(code, new Set());
            const set = rooms.get(code);
            set.add(ws);
            ws.send(JSON.stringify({ type: 'created', code, count: set.size }));
            return;
        }

        // Подключение второго игрока
        if (msg.type === 'join' && msg.code) {
            const code = String(msg.code).toUpperCase().slice(0, 6);
            const set = rooms.get(code);
            if (!set || set.size === 0) {
                ws.send(JSON.stringify({ type: 'error', message: 'Комната не найдена' }));
                return;
            }
            if (set.size >= 2) {
                ws.send(JSON.stringify({ type: 'error', message: 'Комната уже заполнена (2/2)' }));
                return;
            }
            ws.roomCode = code;
            ws.isHost = false;
            set.add(ws);
            ws.send(JSON.stringify({ type: 'joined', code, count: set.size }));
            broadcastToRoom(code, ws, JSON.stringify({ type: 'peer_joined', count: set.size }));
            return;
        }

        // Пересылка игровых сообщений второму игроку
        if (ws.roomCode && msg.type === 'relay' && msg.payload) {
            broadcastToRoom(ws.roomCode, ws, JSON.stringify({ type: 'relay', payload: msg.payload }));
        }
    });

    ws.on('close', () => {
        if (!ws.roomCode) return;
        const set = rooms.get(ws.roomCode);
        if (!set) return;
        set.delete(ws);
        broadcastToRoom(ws.roomCode, ws, JSON.stringify({ type: 'peer_left' }));
        if (set.size === 0) rooms.delete(ws.roomCode);
    });
});

server.listen(PORT, () => {
    console.log(`Granny 3D Relay listening on port ${PORT}`);
});