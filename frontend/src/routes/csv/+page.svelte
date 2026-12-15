<script>
    import { refreshAll } from '$app/navigation';

    /** @typedef {{ line: number, message: string }} RowIssue */
    /** @typedef {{ imported: number, conflicts: number, invalid: number, errors: RowIssue[], stopped: RowIssue | null }} ImportResult */

    /** @type {FileList | undefined} */
    let files = $state();
    /** @type {ImportResult | null} */
    let result = $state(null);
    let sending = $state(false);
    let message = $state('');

    // ! Upload the file as a CSV stream -------------------------------------------
    /** @param {SubmitEvent} event */
    async function upload(event) {
        event.preventDefault();
        if (sending || !files?.[0]) return;
        sending = true;
        message = '';
        result = null;
        try {
            const response = await fetch('/api/student-csv/import', {
                method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: files[0],
            });
            const data = await response.json().catch(() => null);
            if (data && typeof data.imported === 'number') {
                result = data;
                if (data.imported) await refreshAll();
            } else {
                message = data?.error ?? (response.status === 413 ? 'Размер CSV превышает 5 МиБ.' : 'Импорт завершился ошибкой.');
            }
        } catch {
            message = 'Не удалось завершить загрузку. Проверьте список студентов.';
        } finally {
            sending = false;
        }
    }
</script>

<svelte:head><title>Импорт и экспорт CSV</title></svelte:head>

<main>
    <h1>Импорт и экспорт CSV</h1>

    <!-- ! CSV actions block ------------------------------------------- -->
    <form class="panel csv-form" onsubmit={upload}>
        <label for="csv-file">Файл студентов в UTF-8</label>
        <input id="csv-file" type="file" accept=".csv,text/csv" bind:files disabled={sending} required>
        <p>До 5 МиБ и 1000 записей за загрузку. Дубли по ИСУ пропускаются.</p>
        <div class="actions">
            <button disabled={sending || !files?.length}>{sending ? 'Импортируем…' : 'Импортировать'}</button>
            <a href="/api/student-csv/export" download="students.csv">Скачать CSV</a>
        </div>
    </form>

    <!-- ! Import result block ------------------------------------------- -->
    <div role="status">
        {#if message}<p>{message}</p>{/if}
        {#if result}
            <section class="panel csv-form">
                <h2>Результат импорта</h2>
                <p>Добавлено: {result.imported}. Конфликты: {result.conflicts}. Ошибки данных: {result.invalid}.</p>
                {#if result.stopped}<p>Импорт остановлен на строке {result.stopped.line}. {result.stopped.message}</p>{/if}
                {#if result.errors.length}
                    <ul>
                        {#each result.errors as issue}
                            <li>Строка {issue.line}. {issue.message}</li>
                        {/each}
                    </ul>
                {/if}
                {#if result.conflicts + result.invalid > result.errors.length}<p>Показаны первые {result.errors.length} проблемных строк.</p>{/if}
            </section>
        {/if}
    </div>
</main>

<style>
    .csv-form { padding: 18px 20px; margin-bottom: 16px; }
    label { display: block; margin-bottom: 8px; font-weight: 600; }
    .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; }
</style>
