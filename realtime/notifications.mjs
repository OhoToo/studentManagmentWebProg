import { createHash } from 'node:crypto';
import { adminAccessStatus } from './authorization.mjs';

const protocolId = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const allowedOrigin = new URL(process.env.WEBSOCKET_ORIGIN ?? 'http://localhost:8088').origin;
const heartbeatInterval = 25_000;
const maxQueuedBytes = 64 * 1024;
const textFrame = 1;
const closeFrame = 8;
const pingFrame = 9;
const pongFrame = 10;

// ! WebSocket handshake -------------------------------------------
function rejectUpgrade(socket, status, message, headers = []) {
    socket.end([
        `HTTP/1.1 ${status} ${message}`, 'Connection: close', 'Content-Length: 0', ...headers, '', '',
    ].join('\r\n'));
    socket.resume();
}

function accessToken(cookieHeader) {
    return cookieHeader?.split(';').map(cookie => cookie.trim())
        .find(cookie => cookie.startsWith('accessToken='))?.slice('accessToken='.length);
}

function expiresAt(token) {
    try {
        // Java has already verified this token. Only read its expiry for the open socket.
        const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
        return Number.isSafeInteger(exp) ? exp * 1000 : 0;
    } catch {
        return 0;
    }
}

// ! Frames sent by the service -------------------------------------------
function frame(opcode, payload = Buffer.alloc(0)) {
    const header = Buffer.alloc(payload.length <= 125 ? 2 : 4);
    header[0] = 0x80 | opcode;
    if (header.length === 2) {
        header[1] = payload.length;
    } else {
        header[1] = 126;
        header.writeUInt16BE(payload.length, 2);
    }
    return Buffer.concat([header, payload]);
}

function encodeClose(code) {
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code);
    return payload;
}

function validClose(payload) {
    if (!payload.length) return true;
    if (payload.length === 1) return false;
    const code = payload.readUInt16BE();
    const protocolCode = code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code);
    if (!protocolCode && (code < 3000 || code >= 5000)) return false;
    try {
        new TextDecoder('utf-8', { fatal: true }).decode(payload.subarray(2));
        return true;
    } catch {
        return false;
    }
}

// ! Control frames received from the browser -------------------------------------------
function controlFrames(client, close) {
    let pending = Buffer.alloc(0);

    return function receive(chunk) {
        let bytes = pending.length ? Buffer.concat([pending, chunk]) : chunk;
        while (bytes.length >= 2) {
            const opcode = bytes[0] & 0x0f;
            const masked = (bytes[1] & 0x80) !== 0;
            const length = bytes[1] & 0x7f;
            if (!masked || (bytes[0] & 0x70) !== 0) return close(encodeClose(1002));
            if (opcode === 1 || opcode === 2) return close(encodeClose(1003));
            if (opcode < closeFrame || opcode > pongFrame || (bytes[0] & 0x80) === 0 || length > 125) {
                return close(encodeClose(1002));
            }
            if (bytes.length < 6 + length) break;

            const mask = bytes.subarray(2, 6);
            const payload = Buffer.alloc(length);
            for (let index = 0; index < length; index++) payload[index] = bytes[6 + index] ^ mask[index % 4];
            bytes = bytes.subarray(6 + length);

            if (opcode === closeFrame) return close(validClose(payload) ? payload : encodeClose(1002));
            if (opcode === pingFrame) client.socket.write(frame(pongFrame, payload));
            if (opcode === pongFrame) client.waitingForPong = false;
        }
        pending = Buffer.from(bytes);
    };
}

export function attachNotifications(server) {
    const clients = new Set();
    let stopping = false;

    function closeClient(client, payload) {
        if (!clients.delete(client)) return;
        client.socket.end(frame(closeFrame, payload));
    }

    server.on('upgrade', async (request, socket, head) => {
        socket.on('error', () => socket.destroy());
        socket.pause();
        if (request.url.split('?', 1)[0] !== '/ws') return rejectUpgrade(socket, 404, 'Not Found');

        const key = request.headers['sec-websocket-key'];
        if (request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket' ||
            typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
            return rejectUpgrade(socket, 400, 'Bad Request');
        }
        if (request.headers['sec-websocket-version'] !== '13') {
            return rejectUpgrade(socket, 426, 'Upgrade Required', ['Sec-WebSocket-Version: 13']);
        }
        if (request.headers.origin !== allowedOrigin) return rejectUpgrade(socket, 403, 'Forbidden');

        const token = accessToken(request.headers.cookie);
        const authorization = token ? `Bearer ${token}` : undefined;
        const status = await adminAccessStatus(authorization);
        if (socket.destroyed || socket.writableEnded) return;
        if (stopping || status === 503) return rejectUpgrade(socket, 503, 'Service Unavailable');
        if (status === 403) return rejectUpgrade(socket, 403, 'Forbidden');
        const deadline = status === 200 ? expiresAt(token) : 0;
        if (deadline <= Date.now()) return rejectUpgrade(socket, 401, 'Unauthorized');

        const accept = createHash('sha1').update(key + protocolId).digest('base64');
        socket.write([
            'HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade',
            `Sec-WebSocket-Accept: ${accept}`, '', '',
        ].join('\r\n'));

        const client = { socket, authorization, deadline, waitingForPong: false };
        const receive = controlFrames(client, payload => closeClient(client, payload));
        clients.add(client);
        socket.once('close', () => clients.delete(client));
        socket.on('data', chunk => { if (clients.has(client)) receive(chunk); });
        if (head.length) receive(head);
        socket.resume();
    });

    // ! Heartbeat and session checks -------------------------------------------
    const heartbeat = setInterval(() => {
        for (const client of clients) {
            if (client.waitingForPong) {
                clients.delete(client);
                client.socket.destroy();
                continue;
            }
            if (client.deadline <= Date.now()) {
                closeClient(client, encodeClose(1008));
                continue;
            }

            client.waitingForPong = true;
            client.socket.write(frame(pingFrame));
            void adminAccessStatus(client.authorization).then(status => {
                if (status !== 200) closeClient(client, encodeClose(status === 503 ? 1013 : 1008));
            });
        }
    }, heartbeatInterval);
    heartbeat.unref();

    // ! Publish only after the audit entry has been saved -------------------------------------------
    function publish(event) {
        const message = frame(textFrame, Buffer.from(JSON.stringify(event)));
        for (const client of clients) {
            if (client.deadline <= Date.now()) {
                closeClient(client, encodeClose(1008));
            } else if (client.socket.writableLength > maxQueuedBytes) {
                clients.delete(client);
                client.socket.destroy();
            } else {
                client.socket.write(message);
            }
        }
    }

    function close() {
        stopping = true;
        clearInterval(heartbeat);
        for (const client of clients) closeClient(client, encodeClose(1001));
    }

    return { publish, close };
}
