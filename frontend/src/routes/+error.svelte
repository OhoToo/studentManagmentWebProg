<script>
    import { page } from '$app/state';
</script>

<svelte:head>
    <title>Ошибка {page.status}</title>
</svelte:head>

<!-- ! Error block ------------------------------------------- -->

<main>
    <h1>Ошибка {page.status}</h1>
    {#if page.status === 404}
        <p>Страница или студент не найдены. Проверьте адрес.</p>
    {:else}
        <p>{page.error?.message || 'Не удалось открыть страницу.'}</p>
    {/if}

    <div class="page-links">
        {#if page.status >= 500}
            <a href={page.url.href} data-sveltekit-reload>Повторить</a>
        {/if}
        <a href="/">К списку студентов</a>
    </div>
</main>
