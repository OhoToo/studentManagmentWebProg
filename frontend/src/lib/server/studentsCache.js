import { javaRequest, JavaError } from './java.js';

const CACHE_TTL = 30_000;
/** @type {import('../studentTypes.js').Student[] | null} */
let cachedStudents = null;
let expiresAt = 0;
let cacheVersion = 0;

/** @param {import('@sveltejs/kit').RequestEvent} event */
export async function getStudents(event) {
    if (cachedStudents && Date.now() < expiresAt) return cachedStudents;

    const version = cacheVersion;
    /** @type {import('../studentTypes.js').Student[]} */
    const students = await javaRequest(event, 'requests');
    if (!Array.isArray(students)) {
        throw new JavaError(502, 'Сервер вернул список студентов в неожиданном формате.');
    }

    if (version === cacheVersion) {
        cachedStudents = students;
        expiresAt = Date.now() + CACHE_TTL;
    }
    return students;
}

export function clearStudentsCache() {
    cachedStudents = null;
    expiresAt = 0;
    cacheVersion += 1;
}
