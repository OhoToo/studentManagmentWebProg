const backendUrl = process.env.BACKEND_URL ?? 'http://127.0.0.1:8080';

// ! Confirm the user's role with Java -------------------------------------------
export async function adminAccessStatus(authorization) {
    if (typeof authorization !== 'string' || !/^Bearer [^\s,]+$/i.test(authorization)) return 401;

    try {
        const response = await fetch(new URL('/api/auth/me', backendUrl), {
            headers: { authorization },
            redirect: 'error',
            signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) {
            await response.body?.cancel();
            return response.status === 401 || response.status === 403 ? response.status : 503;
        }

        const user = await response.json();
        if (typeof user?.role !== 'string') return 503;
        return user.role === 'ADMIN' ? 200 : 403;
    } catch {
        return 503;
    }
}
