import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { openAuditJournal } from './audit.mjs';
import { adminAccessStatus } from './authorization.mjs';
import { attachNotifications } from './notifications.mjs';
import { handleStudentCsv } from './student-csv.mjs';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3001);
const maxEventBytes = 16 * 1024;
const auditFile = process.env.AUDIT_FILE ?? fileURLToPath(new URL('./data/student-events.jsonl', import.meta.url));
const audit = await openAuditJournal(auditFile);

// ! Event validation -------------------------------------------
const eventTypes = new Set(['student.created', 'student.updated', 'student.deleted']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoTimestampPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

function isUuid(value) {
    return typeof value === 'string' && value.length === 36 && uuidPattern.test(value);
}

function isTimestamp(value) {
    if (typeof value !== 'string' || !isoTimestampPattern.test(value) || !Number.isFinite(Date.parse(value))) {
        return false;
    }

    const calendarDate = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return calendarDate.getUTCDate() === Number(value.slice(8, 10));
}

function validatedEvent(value) {
    if (value === null || typeof value !== 'object') return null;

    const { eventId, type, studentId, actorId, occurredAt } = value;
    if (!isUuid(eventId) || !eventTypes.has(type) || !isUuid(studentId) || !isUuid(actorId) || !isTimestamp(occurredAt)) {
        return null;
    }

    return { eventId, type, studentId, actorId, occurredAt };
}

// ! Internal events endpoint -------------------------------------------
function sendJson(response, status, value) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
}

function rejectLargeEvent(response) {
    response.setHeader('Connection', 'close');
    sendJson(response, 413, { error: 'Event body is too large' });
}

async function receiveEvent(request, response) {
    if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        sendJson(response, 405, { error: 'Method not allowed' });
        return;
    }

    const contentType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
        sendJson(response, 415, { error: 'Expected application/json' });
        return;
    }

    if (Number(request.headers['content-length']) > maxEventBytes) {
        rejectLargeEvent(response);
        return;
    }

    const chunks = [];
    let bytes = 0;
    let parsed;
    try {
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
            bytes += chunk.length;
            if (bytes > maxEventBytes) {
                rejectLargeEvent(response);
                return;
            }
            chunks.push(chunk);
        }

        const body = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
        parsed = JSON.parse(body);
    } catch {
        if (!response.destroyed) sendJson(response, 400, { error: 'Expected valid UTF-8 JSON' });
        return;
    }

    const event = validatedEvent(parsed);
    if (!event) {
        sendJson(response, 400, { error: 'Invalid student event' });
        return;
    }

    let inserted;
    try {
        inserted = await audit.append(event);
    } catch (error) {
        console.error('Could not write student event', event.eventId, error);
        sendJson(response, 503, { error: 'Audit journal is unavailable' });
        return;
    }

    if (inserted) {
        console.log(JSON.stringify(event));
        notifications.publish(event);
    }
    response.writeHead(204);
    response.end();
}

// ! Audit journal endpoint -------------------------------------------
async function readAudit(request, response, query) {
    response.setHeader('Cache-Control', 'no-store');

    if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        sendJson(response, 405, { error: 'Method not allowed' });
        return;
    }

    const status = await adminAccessStatus(request.headers.authorization);
    if (status !== 200) {
        const messages = {
            401: 'Authentication required',
            403: 'Administrator role required',
            503: 'Authorization is unavailable',
        };
        sendJson(response, status, { error: messages[status] });
        return;
    }

    const rawPage = query.get('page') ?? '1';
    const page = Number(rawPage);
    if (query.getAll('page').length > 1 || !/^[1-9]\d*$/.test(rawPage) || !Number.isSafeInteger(page)) {
        sendJson(response, 400, { error: 'Page must be a positive integer' });
        return;
    }

    sendJson(response, 200, audit.list(page));
}

// ! Health endpoint -------------------------------------------
const server = createServer({
    // Leave the internal HTTP routes available to clients that also offer an h2c upgrade.
    shouldUpgradeCallback: request => request.headers.upgrade?.toLowerCase() === 'websocket',
}, (request, response) => {
    const [path] = request.url.split('?', 1);
    if (path === '/internal/events') return receiveEvent(request, response);
    if (path === '/internal/csv/import') return handleStudentCsv(request, response, 'import', sendJson);
    if (path === '/internal/csv/export') return handleStudentCsv(request, response, 'export', sendJson);
    if (path === '/internal/audit') {
        const query = new URLSearchParams(request.url.slice(path.length));
        return readAudit(request, response, query);
    }
    if (path === '/ws') {
        response.setHeader('Upgrade', 'websocket');
        sendJson(response, 426, { error: 'WebSocket upgrade required' });
        return;
    }

    if (path !== '/health') {
        sendJson(response, 404, { error: 'Not found' });
        return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD');
        sendJson(response, 405, { error: 'Method not allowed' });
        return;
    }

    sendJson(response, 200, { status: 'ok' });
});

// ! Server startup -------------------------------------------
const notifications = attachNotifications(server);
server.listen(port, host, () => {
    console.log(`Realtime service listening on ${host}:${server.address().port}`);
});

function closeServer() {
    notifications.close();
    server.close(async () => {
        try {
            await audit.close();
        } catch (error) {
            console.error('Could not close the audit journal', error);
            process.exitCode = 1;
        }
    });
}

process.once('SIGINT', closeServer);
process.once('SIGTERM', closeServer);
