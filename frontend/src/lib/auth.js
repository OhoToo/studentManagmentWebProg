import { api } from './api.js';

export const authApi = {
    /** @param {{ username: string, password: string }} data */
    login(data) {
        return api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    /** @param {{ username: string, password: string, email: string }} data */
    register(data) {
        return api('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    logout() {
        return api('/api/auth/logout', { method: 'POST' });
    }
};
