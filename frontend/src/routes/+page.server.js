import { error, redirect } from '@sveltejs/kit';
import { JavaError } from '#lib/server/java.js';
import { getStudents } from '#lib/server/studentsCache.js';

/** @type {import('./$types').PageServerLoad} */
export async function load(event) {
    const { authError } = await event.parent();
    if (authError) error(503, authError);

    try {
        const students = await getStudents(event);
        return { students };
    } catch (exception) {
        if (exception instanceof JavaError && exception.status === 401) redirect(303, '/login');
        error(exception instanceof JavaError ? exception.status : 500,
            exception instanceof Error ? exception.message : 'Не удалось загрузить студентов.');
    }
}
