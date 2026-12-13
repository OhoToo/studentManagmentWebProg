/** @type {import('./$types').LayoutServerLoad} */
export function load(event) {
    event.depends('auth:user');
    event.setHeaders({ 'Cache-Control': 'no-store' });
    return { user: event.locals.user, authError: event.locals.authError };
}
