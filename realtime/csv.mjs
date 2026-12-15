const maxBytes = 5 * 1024 * 1024;

export const studentColumns = ['fullName', 'group', 'ISU', 'dormNumber', 'room', 'dateArrived', 'isForeign', 'notes'];

export class CsvError extends Error {
    constructor(message, status = 400, line) {
        super(message);
        this.status = status;
        this.line = line;
    }
}

// ! Decode UTF-8 without splitting multibyte characters -------------------------------------------
async function* decodeCsv(chunks) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    function decode(chunk, options) {
        try { return decoder.decode(chunk, options); }
        catch { throw new CsvError('Файл должен быть в кодировке UTF-8.'); }
    }

    for await (const chunk of chunks) {
        bytes += chunk.length;
        if (bytes > maxBytes) throw new CsvError('Размер CSV превышает 5 МиБ.', 413);
        yield decode(chunk, { stream: true });
    }
    yield decode();
}

// ! Read records across chunk boundaries -------------------------------------------
export async function* csvRecords(chunks) {
    let fields = [];
    let field = '';
    let state = 'unquoted';
    let line = 1;
    let start = 1;
    let skipLf = false;

    for await (const text of decodeCsv(chunks)) {
        for (const char of text) {
            if (skipLf) {
                skipLf = false;
                if (char === '\n') continue;
            }
            if (state === 'quoted') {
                if (char === '"') state = 'afterQuote';
                else {
                    field += char;
                    if (char === '\n') line++;
                }
                continue;
            }
            if (char === '"') {
                if (state === 'afterQuote') field += '"';
                else if (field) throw new CsvError('Кавычка внутри неэкранированного поля.', 400, line);
                state = 'quoted';
                continue;
            }
            if (char === ',' || char === '\r' || char === '\n') {
                fields.push(field);
                field = '';
                state = 'unquoted';
                if (char === ',') continue;
                if (fields.length !== 1 || fields[0] !== '') yield { fields, line: start };
                fields = [];
                start = ++line;
                skipLf = char === '\r';
                continue;
            }
            if (state === 'afterQuote') throw new CsvError('После закрывающей кавычки ожидается разделитель.', 400, line);
            field += char;
        }
    }

    if (state === 'quoted') throw new CsvError('Незакрытая кавычка.', 400, start);
    if (fields.length || field || state === 'afterQuote') yield { fields: [...fields, field], line: start };
}

// ! Map and escape student columns -------------------------------------------
export function studentHeader(fields, line) {
    const distinct = new Set(fields);
    if (distinct.size !== fields.length || fields.some(field => field !== 'ID' && !studentColumns.includes(field)) ||
        studentColumns.some(field => !distinct.has(field))) {
        throw new CsvError(`Ожидаются столбцы ${studentColumns.join(', ')}. Столбец ID необязателен.`, 400, line);
    }
    return fields;
}

export function studentFromCsv(header, fields, line) {
    if (header.length !== fields.length) throw new CsvError('Число полей отличается от заголовка.', 400, line);
    const row = Object.fromEntries(header.map((name, index) => [name, fields[index]]));
    delete row.ID;
    for (const key of ['dormNumber', 'room']) {
        if (row[key] === '') row[key] = null;
        else {
            if (!/^\d+$/.test(row[key]) || Number(row[key]) > 2147483647) {
                throw new CsvError(`${key} должно быть целым числом.`, 400, line);
            }
            row[key] = Number(row[key]);
        }
    }
    if (!['true', 'false'].includes(row.isForeign)) throw new CsvError('isForeign должно быть true или false.', 400, line);
    row.isForeign = row.isForeign === 'true';
    row.dateArrived ||= null;
    return row;
}

export function csvLine(fields) {
    return fields.map(value => {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    }).join(',') + '\r\n';
}
