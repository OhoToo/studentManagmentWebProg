import { error } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ parent }) {
    const { authError } = await parent();
    if (authError) error(503, authError);
}
