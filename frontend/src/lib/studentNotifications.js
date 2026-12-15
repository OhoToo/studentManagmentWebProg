export const notificationTitles = {
    'student.created': 'Студент добавлен',
    'student.updated': 'Данные студента изменены',
    'student.deleted': 'Студент удалён',
};

/**
 * @typedef {{ eventId: string, type: keyof typeof notificationTitles, studentId: string }} StudentNotice
 */

// ! Subscribe and reconnect after a disconnect -------------------------------------------
/** @param {(notice: StudentNotice) => void} onNotice */
export function connectStudentNotifications(onNotice) {
    const url = new URL('/ws', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const lifecycle = new AbortController();
    let delay = 1000;
    /** @type {WebSocket | undefined} */
    let socket;
    /** @type {number | undefined} */
    let retryTimer;

    function retry() {
        if (lifecycle.signal.aborted) return;
        retryTimer = window.setTimeout(reconnect, delay);
        delay = Math.min(delay * 2, 30_000);
    }

    async function reconnect() {
        try {
            // The usual SvelteKit API refreshes the HttpOnly cookies when needed.
            const response = await fetch('/api/auth/me', {
                cache: 'no-store',
                signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(5000)]),
            });
            if (response.status === 401 || response.status === 403) return;
            if (!response.ok) return retry();

            const user = await response.json();
            if (!lifecycle.signal.aborted && user?.role === 'ADMIN') open();
        } catch {
            retry();
        }
    }

    function open() {
        socket = new WebSocket(url);
        socket.addEventListener('open', () => { delay = 1000; });
        socket.addEventListener('message', ({ data }) => {
            if (lifecycle.signal.aborted || typeof data !== 'string') return;
            let notice;
            try {
                notice = JSON.parse(data);
            } catch {
                return;
            }
            if (notice && typeof notice.type === 'string' && Object.hasOwn(notificationTitles, notice.type) &&
                typeof notice.eventId === 'string' && typeof notice.studentId === 'string') {
                onNotice(notice);
            }
        });
        socket.addEventListener('close', retry);
    }

    open();
    return () => {
        lifecycle.abort();
        window.clearTimeout(retryTimer);
        socket?.close();
    };
}
