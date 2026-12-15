import { mkdir, open, truncate } from 'node:fs/promises';
import { dirname } from 'node:path';

const pageSize = 20;

// ! Restore completed journal records -------------------------------------------
function parseRecord(line, lineNumber) {
    let event;
    try {
        event = JSON.parse(line);
    } catch (error) {
        throw new Error(`Invalid audit journal JSON at line ${lineNumber}`, { cause: error });
    }

    const fields = ['eventId', 'type', 'studentId', 'actorId', 'occurredAt'];
    if (event === null || !fields.every(field => typeof event[field] === 'string' && event[field] !== '')) {
        throw new Error(`Invalid audit journal event at line ${lineNumber}`);
    }

    return Object.freeze(event);
}

export async function openAuditJournal(filePath) {
    await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
    const file = await open(filePath, 'a+', 0o600);
    const events = [];
    const eventIds = new Set();
    let completeSize;

    try {
        const contents = await file.readFile();
        completeSize = contents.lastIndexOf(0x0a) + 1;

        if (completeSize > 0) {
            const text = new TextDecoder('utf-8', { fatal: true }).decode(contents.subarray(0, completeSize - 1));
            for (const [index, line] of text.split('\n').entries()) {
                const event = parseRecord(line, index + 1);
                const id = event.eventId.toLowerCase();
                if (!eventIds.has(id)) {
                    events.push(event);
                    eventIds.add(id);
                }
            }
        }

        if (completeSize < contents.length) {
            await truncate(filePath, completeSize);
            await file.sync();
        }
    } catch (error) {
        await file.close();
        throw error;
    }

    let writeQueue = Promise.resolve();
    let writeFailure;
    let closing;

    // ! Serialize writes and acknowledge after syncing -------------------------------------------
    function append(event) {
        if (closing) return Promise.reject(new Error('Audit journal is closed'));

        const record = Object.freeze({ ...event });
        const id = record.eventId.toLowerCase();
        const write = writeQueue.then(async () => {
            if (writeFailure) throw writeFailure;
            if (eventIds.has(id)) return false;

            const line = Buffer.from(`${JSON.stringify(record)}\n`, 'utf8');
            try {
                await file.appendFile(line);
                await file.sync();
            } catch (error) {
                try {
                    await truncate(filePath, completeSize);
                    await file.sync();
                } catch (restoreError) {
                    writeFailure = new AggregateError([error, restoreError], 'Could not restore the audit journal');
                    throw writeFailure;
                }
                throw error;
            }

            completeSize += line.length;
            events.push(record);
            eventIds.add(id);
            return true;
        });

        writeQueue = write.catch(() => {});
        return write;
    }

    // ! Read newest entries first -------------------------------------------
    function list(page) {
        const end = Math.max(0, events.length - (page - 1) * pageSize);
        const start = Math.max(0, end - pageSize);
        return { events: events.slice(start, end).reverse(), page, pageSize, total: events.length };
    }

    function close() {
        closing ??= writeQueue.then(() => file.close());
        return closing;
    }

    return { append, list, close };
}
