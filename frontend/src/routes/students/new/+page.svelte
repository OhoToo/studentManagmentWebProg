<script>
    import { goto } from '$app/navigation';
    import { ApiError } from '#lib/api.js';
    import { studentsApi } from '#lib/studentsApi.js';
    import StudentForm from '../../studentForm.svelte';

    /** @param {import('#lib/studentTypes.js').StudentInput} data */
    async function saveStudent(data) {
        let student;
        try {
            student = await studentsApi.create(data);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                await goto('/login', { refreshAll: true });
            }
            throw error;
        }
        await goto(`/students/${student.ID}`, { refreshAll: true });
    }
</script>

<svelte:head>
    <title>Создание студента</title>
</svelte:head>

<main class="details-page">
    <!-- ! Page heading block ------------------------------------------- -->
    <h1>Создание студента</h1>

    <StudentForm onsave={saveStudent} oncancel={() => goto('/')} />
</main>
