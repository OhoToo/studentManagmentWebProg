import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { adminAccessStatus } from './authorization.mjs';
import { csvLine, csvRecords, CsvError, studentColumns, studentHeader, studentFromCsv } from './csv.mjs';

const backendUrl = process.env.BACKEND_URL ?? 'http://127.0.0.1:8080';
const exportColumns = ['ID', ...studentColumns];
const pageSize = 100;
const maxReportedErrors = 50;

async function studentsRequest(path, authorization, signal, student) {
    return fetch(new URL(`/api/requests${path}`, backendUrl), {
        method: student ? 'POST' : 'GET',
        headers: student ? { authorization, 'Content-Type': 'application/json' } : { authorization },
        body: student ? JSON.stringify(student) : undefined,
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
}

// ! Import students through the existing Java API -------------------------------------------
async function importStudents(request, response, authorization, signal, sendJson) {
    if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'text/csv') {
        sendJson(response, 415, { error: 'Ожидается файл CSV.' });
        return;
    }

    const result = { imported: 0, conflicts: 0, invalid: 0, errors: [], stopped: null };
    const recordError = (line, message) => {
        if (result.errors.length < maxReportedErrors) result.errors.push({ line, message });
    };
    let header;
    let lastLine = 1;
    let status = 200;

    try {
        for await (const { fields, line } of csvRecords(request.iterator({ destroyOnReturn: false }))) {
            lastLine = line;
            if (!header) {
                header = studentHeader(fields, line);
                continue;
            }
            if (result.imported + result.conflicts + result.invalid >= 1000) {
                throw new CsvError('За одну загрузку можно обработать до 1000 записей.', 413, line);
            }

            let student;
            try { student = studentFromCsv(header, fields, line); }
            catch (error) {
                if (!(error instanceof CsvError)) throw error;
                result.invalid++;
                recordError(line, error.message);
                continue;
            }

            const reply = await studentsRequest('', authorization, signal, student);
            if (reply.status === 201) {
                result.imported++;
                await reply.body?.cancel();
            } else if (reply.status === 409) {
                result.conflicts++;
                recordError(line, 'Студент с этим ИСУ уже существует.');
                await reply.body?.cancel();
            } else if ([400, 422].includes(reply.status)) {
                result.invalid++;
                const details = await reply.json().catch(() => null);
                recordError(line, details?.error ?? 'Некорректные данные студента.');
            } else {
                await reply.body?.cancel();
                const message = reply.status === 401 || reply.status === 403
                    ? 'Для продолжения импорта войдите под администратором.'
                    : 'Сервис Java временно недоступен.';
                throw new CsvError(message, 503, line);
            }
        }
        if (!header) throw new CsvError('В файле отсутствует заголовок CSV.', 400, 1);
    } catch (error) {
        if (signal.aborted) return;
        const csvError = error instanceof CsvError ? error : new CsvError('Сервис Java временно недоступен.', 503, lastLine);
        result.stopped = { line: csvError.line ?? lastLine, message: csvError.message };
        status = csvError.status;
        if (!request.complete) {
            response.setHeader('Connection', 'close');
            request.resume();
        }
    }

    if (!response.destroyed) sendJson(response, status, result);
}

// ! Export rows page by page with stream backpressure -------------------------------------------
async function exportStudents(response, authorization, signal, sendJson) {
    const getPage = async page => {
        const reply = await studentsRequest(`?page=${page}&size=${pageSize}&sort=ID&order=asc`, authorization, signal);
        if (!reply.ok) {
            await reply.body?.cancel();
            throw new Error(`Java status ${reply.status}`);
        }
        const students = await reply.json();
        if (!Array.isArray(students)) throw new Error('Unexpected Java response');
        return students;
    };

    let students;
    try { students = await getPage(0); }
    catch {
        if (!signal.aborted) sendJson(response, 503, { error: 'Не удалось получить студентов.' });
        return;
    }

    async function* lines() {
        yield '\ufeff' + csvLine(exportColumns);
        for (let page = 0; ; page++) {
            for (const student of students) yield csvLine(exportColumns.map(column => student[column]));
            if (students.length < pageSize) return;
            students = await getPage(page + 1);
        }
    }

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="students.csv"');
    try { await pipeline(Readable.from(lines()), response, { signal }); }
    catch (error) { if (!signal.aborted) console.error('CSV export was interrupted:', error.message); }
}

// ! Internal CSV routes require an administrator -------------------------------------------
export async function handleStudentCsv(request, response, operation, sendJson) {
    response.setHeader('Cache-Control', 'no-store');
    const method = operation === 'import' ? 'POST' : 'GET';
    if (request.method !== method) {
        response.setHeader('Allow', method);
        sendJson(response, 405, { error: 'Проверьте метод запроса.' });
        return;
    }
    const authorization = request.headers.authorization;
    const status = await adminAccessStatus(authorization);
    if (response.destroyed) return;
    if (status !== 200) {
        const error = status === 503 ? 'Не удалось проверить права.' : 'Войдите под администратором.';
        sendJson(response, status, { error });
        return;
    }

    const client = new AbortController();
    response.once('close', () => { if (!response.writableFinished) client.abort(); });
    if (operation === 'import') return importStudents(request, response, authorization, client.signal, sendJson);
    return exportStudents(response, authorization, client.signal, sendJson);
}
