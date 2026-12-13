import { json, redirect } from '@sveltejs/kit';
import { javaRequest, JavaError } from '#lib/server/java.js';

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle({ event, resolve }) {
    event.locals.user = null;
    event.locals.authError = '';

    const path = event.url.pathname;
    const isApi = path.startsWith('/api/');
    const publicPage = path === '/login' || path === '/register';
    const publicApi = event.request.method === 'POST' &&
        ['/api/auth/login', '/api/auth/register', '/api/auth/logout'].includes(path);
    if (publicApi) return resolve(event);

    try {
        event.locals.user = await javaRequest(event, 'auth/me');
    } catch (error) {
        if (!(error instanceof JavaError) || error.status !== 401) {
            event.locals.authError = error instanceof Error ? error.message : 'Не удалось проверить вход.';
        }
    }

    if (!event.route.id) return resolve(event);

    if (isApi && event.locals.authError) {
        return json({ error: event.locals.authError }, {
            status: 503, headers: { 'Cache-Control': 'no-store' }
        });
    }
    if (isApi && !event.locals.user) {
        const response = json({ error: 'Войдите в аккаунт.' }, {
            status: 401, headers: { 'Cache-Control': 'no-store' }
        });
        for (const name of ['accessToken', 'refreshToken']) {
            response.headers.append('Set-Cookie', event.cookies.serialize(name, '', { path: '/', maxAge: 0 }));
        }
        return response;
    }
    if (!event.locals.user && !event.locals.authError && !publicPage) redirect(303, '/login');
    if (event.locals.user && publicPage) redirect(303, '/');

    return resolve(event);
}
