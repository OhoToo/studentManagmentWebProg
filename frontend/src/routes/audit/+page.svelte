<script>
    let { data } = $props();

    const eventLabels = {
        'student.created': 'Создание',
        'student.updated': 'Редактирование',
        'student.deleted': 'Удаление'
    };
    const eventTimeFormat = new Intl.DateTimeFormat('ru-RU', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        timeZone: 'UTC'
    });

    let journal = $derived(data.journal);
    let lastPage = $derived(Math.max(1, Math.ceil(journal.total / journal.pageSize)));
</script>

<svelte:head>
    <title>Журнал аудита</title>
</svelte:head>

<main>
    <h1>Журнал аудита</h1>

    <!-- ! Audit events block ------------------------------------------- -->

    {#if journal.events.length}
        <p>Всего записей: {journal.total}</p>
        <div class="events panel">
            <table>
                <thead>
                    <tr>
                        <th scope="col">Время (UTC)</th>
                        <th scope="col">Действие</th>
                        <th scope="col">ID студента</th>
                        <th scope="col">ID пользователя</th>
                        <th scope="col">ID события</th>
                    </tr>
                </thead>
                <tbody>
                    {#each journal.events as event (event.eventId)}
                        <tr>
                            <td><time datetime={event.occurredAt} title={event.occurredAt}>{eventTimeFormat.format(new Date(event.occurredAt))}</time></td>
                            <td>{eventLabels[event.type]}</td>
                            <td><code>{event.studentId}</code></td>
                            <td><code>{event.actorId}</code></td>
                            <td><code>{event.eventId}</code></td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {:else}
        <p class="empty panel">{journal.total ? 'На этой странице нет записей.' : 'В журнале пока нет записей.'}</p>
    {/if}

    <!-- ! Audit pagination block ------------------------------------------- -->

    {#if journal.page > lastPage}
        <div class="page-links"><a href="/audit">На первую страницу журнала</a></div>
    {:else if lastPage > 1}
        <nav class="page-links" aria-label="Страницы журнала">
            {#if journal.page > 1}
                <a href={`/audit?page=${journal.page - 1}`}>Предыдущая</a>
            {/if}
            <span>Страница {journal.page} из {lastPage}</span>
            {#if journal.page < lastPage}
                <a href={`/audit?page=${journal.page + 1}`}>Следующая</a>
            {/if}
        </nav>
    {/if}
</main>

<style>
    .events {
        overflow-x: auto;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
    }

    th, td {
        padding: 10px 12px;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
    }

    th {
        color: var(--muted);
        font-weight: 500;
    }

    tr:last-child td {
        border-bottom: 0;
    }

    code {
        font-size: 12px;
    }

    .empty {
        padding: 20px;
    }
</style>
