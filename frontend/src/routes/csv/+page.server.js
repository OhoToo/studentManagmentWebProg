import { error, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
    if (locals.authError) error(503, locals.authError);
    if (!locals.user) redirect(303, '/login');
    if (locals.user.role !== 'ADMIN') error(403, 'Недостаточно прав для работы с CSV.');
}
