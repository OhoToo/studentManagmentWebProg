<script>
    import '../app.css';
    import favicon from '../../../favicon.png';
    import { setContext } from 'svelte';
    import { navigating, page } from '$app/state';
    import Navigation from './blocks/navigation.svelte';
    import StudentNotifications from './blocks/studentNotifications.svelte';
    import { links as baseLinks } from './basePages';


    let { data, children } = $props();
    let user = $derived(data.user);
    setContext('app', { get user() { return user; } });

    let links = $derived(baseLinks.filter(link => {
        if (link.adminOnly) return user?.role === 'ADMIN';
        const accountLink = link.href === '/login' || link.href === '/register';
        if (user) return !accountLink;
        return accountLink;
    }));
</script>

<svelte:head>
    <link rel="icon" type="image/png" href={favicon}>
</svelte:head>


<!-- ! Navigation block ------------------------------------------- -->

{#if page.route.id !== '/login'}
    <Navigation {links} {user}></Navigation>
{/if}


<!-- ! Loading block ------------------------------------------- -->

{#if navigating.to}
    <p class="loading-message panel">Загрузка страницы…</p>
{/if}

<!-- ! Notifications block ------------------------------------------- -->
{#if user?.role === 'ADMIN'}
    <StudentNotifications />
{/if}

<!-- ! Page content block ------------------------------------------- -->

{@render children()}

<style>
    .loading-message {
        position: fixed;
        right: 16px;
        bottom: 16px;
        margin: 0;
        padding: 8px 12px;
    }
</style>
