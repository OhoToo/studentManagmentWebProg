<script>
    import { onMount } from 'svelte';
    import { connectStudentNotifications, notificationTitles } from '#lib/studentNotifications.js';

    /** @type {import('#lib/studentNotifications.js').StudentNotice | null} */
    let notice = $state(null);
    /** @type {number | undefined} */
    let hideTimer;

    function dismiss() {
        window.clearTimeout(hideTimer);
        notice = null;
    }

    onMount(() => {
        const disconnect = connectStudentNotifications(event => {
            window.clearTimeout(hideTimer);
            notice = event;
            hideTimer = window.setTimeout(dismiss, 6500);
        });
        return () => {
            disconnect();
            window.clearTimeout(hideTimer);
        };
    });
</script>

<!-- ! Student notification block ------------------------------------------- -->
<div class="notification" class:panel={notice}>
    <div role="status" aria-atomic="true">
        {#if notice}
            <strong>{notificationTitles[notice.type]}</strong>
            <small>{notice.studentId}</small>
        {/if}
    </div>
    {#if notice}
        <button type="button" onclick={dismiss} aria-label="Закрыть уведомление">×</button>
    {/if}
</div>

<style>
    .notification {
        position: fixed;
        right: 16px;
        bottom: 60px;
        z-index: 10;
        display: flex;
        align-items: start;
        gap: 12px;
        max-width: calc(100% - 32px);
    }

    .notification.panel { padding: 12px 14px; }
    small { display: block; color: var(--muted); overflow-wrap: anywhere; }
    button { border: 0; padding: 0 4px; line-height: 1; font-size: 20px; }
</style>
