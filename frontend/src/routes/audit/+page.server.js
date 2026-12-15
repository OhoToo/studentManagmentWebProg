import { error, redirect } from '@sveltejs/kit';
import { REALTIME_URL } from '$app/env/private';

/**
 * @typedef {object} AuditEvent
 * @property {string} eventId
 * @property {'student.created' | 'student.updated' | 'student.deleted'} type
 * @property {string} studentId
 * @property {string} actorId
 * @property {string} occurredAt
 * @typedef {{ events: AuditEvent[], page: number, pageSize: number, total: number }} AuditPage
 */

const serviceUnavailable = 'Сервис журнала аудита временно недоступен.';

// ! Audit journal request -------------------------------------------

/** @type {import('./$types').PageServerLoad} */
export async function load({ parent, cookies, url }) {
    const { user, authError } = await parent();
    if (authError) error(503, authError);
    if (!user) redirect(303, '/login');
    if (user.role !== 'ADMIN') error(403, 'Недостаточно прав для просмотра журнала аудита.');

    const accessToken = cookies.get('accessToken');
    if (!accessToken) redirect(303, '/login');

    const requestedPage = url.searchParams.get('page') ?? '1';
    const page = Number(requestedPage);
    if (!Number.isSafeInteger(page) || page < 1 || String(page) !== requestedPage) {
        error(400, 'Укажите целый номер страницы от 1.');
    }

    const address = REALTIME_URL.replace(/\/$/, '');
    const response = await fetch(`${address}/internal/audit?page=${page}`, {
        headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
    }).catch(() => error(503, serviceUnavailable));

    if (response.status === 401) redirect(303, '/login');
    if (response.status === 403) error(403, 'Недостаточно прав для просмотра журнала аудита.');
    if (response.status === 400) error(400, 'Укажите целый номер страницы от 1.');
    if (!response.ok) error(503, serviceUnavailable);

    /** @type {AuditPage} */
    const journal = await response.json().catch(() => error(503, serviceUnavailable));
    return { journal };
}
