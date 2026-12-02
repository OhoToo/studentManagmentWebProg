import { api } from './api.js';

/** @typedef {import('./studentTypes.js').StudentInput} StudentInput */

export const studentsApi = {
    list() {
        return api('/api/requests');
    },

    /** @param {StudentInput} data */
    create(data) {
        return api('/api/requests', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    /** @param {string} id @param {StudentInput} data */
    update(id, data) {
        return api('/api/requests/' + encodeURIComponent(id), {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    },

    /** @param {string} id */
    remove(id) {
        return api('/api/requests/' + encodeURIComponent(id), { method: 'DELETE' });
    }
};
