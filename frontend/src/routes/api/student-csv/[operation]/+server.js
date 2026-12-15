import { json } from '@sveltejs/kit';
import { REALTIME_URL } from '$app/env/private';
import { clearStudentsCache } from '#lib/server/studentsCache.js';

// ! Stream CSV between the browser and the internal Node.js service -------------------------------------------
/** @type {import('./$types').RequestHandler} */
async function handle({ locals, cookies, request, params }) {
    const responseHeaders = { 'Cache-Control': 'no-store' };
    const fail = (/** @type {number} */ status, /** @type {string} */ error) => json({ error }, { status, headers: responseHeaders });
    if (locals.user?.role !== 'ADMIN') return fail(403, 'Недостаточно прав.');

    const operation = params.operation;
    if (!['import', 'export'].includes(operation)) return fail(404, 'Адрес не найден.');
    const importing = operation === 'import';
    const method = importing ? 'POST' : 'GET';
    if (request.method !== method) return fail(405, 'Проверьте метод запроса.');

    const token = cookies.get('accessToken');
    if (!token) return fail(401, 'Войдите в аккаунт.');
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (importing) headers.set('Content-Type', request.headers.get('Content-Type') ?? 'application/octet-stream');

    /** @type {RequestInit & {duplex?: 'half'}} */
    const options = { method, headers, redirect: 'error', signal: request.signal };
    if (importing) {
        options.body = request.body;
        options.duplex = 'half';
    }

    try {
        const upstream = await fetch(new URL(`/internal/csv/${operation}`, REALTIME_URL), options);
        const headers = new Headers(responseHeaders);
        for (const name of ['Content-Type', 'Content-Disposition']) {
            const value = upstream.headers.get(name);
            if (value !== null) headers.set(name, value);
        }
        return new Response(upstream.body, { status: upstream.status, headers });
    } catch {
        return fail(503, 'Сервис CSV временно недоступен.');
    } finally {
        if (importing) clearStudentsCache();
    }
}

export { handle as GET, handle as POST };
