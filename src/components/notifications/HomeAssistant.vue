<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.homeAssistantUrl"
                type="url"
                :label="$t('Home Assistant URL')"
                required
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.longLivedAccessToken"
                type="text"
                :label="$t('Long-Lived Access Token')"
                required
            />
            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">
                    {{
                        $t(
                            "Long-Lived Access Token can be created by clicking on your profile name (bottom left) and scrolling to the bottom then click Create Token. "
                        )
                    }}
                </p>
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.notificationService"
                type="text"
                :label="$t('Notification Action')"
                :placeholder="$t('default: notify all devices')"
            />

            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">{{ $t("homeAssistantNotificationActionHelptext") }}</p>
                <p class="ui-notif__paragraph">{{ $t("Automations can optionally be triggered in Home Assistant:") }}</p>
                <p class="ui-notif__paragraph">
                    {{ $t("Trigger type:") }}
                    <code class="ui-notif__code">Event</code>
                    <br />
                    {{ $t("Event type:") }}
                    <code class="ui-notif__code">call_service</code>
                    <br />
                    {{ $t("Event data:") }}
                </p>
                <pre class="ui-notif__pre">
domain: notify
service: mobile_app_my_phone # change to your device name
service_data:
  title: Status Board
  data:
    status: 0 # 0=down 1=up
    # name: Optional Status Board Monitor Name to filter by</pre>
                <p class="ui-notif__paragraph">
                    {{ $t("Then choose an action, for example switch the scene to where an RGB light is red.") }}
                </p>
            </div>
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>

<style scoped>
.ui-notif {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-notif__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__paragraph {
    margin: 0.5rem 0;
}

.ui-notif__code {
    font-family: var(--font-mono);
    color: var(--text-primary);
}

.ui-notif__pre {
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    padding: 0.75rem;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    color: var(--text-primary);
    overflow-x: auto;
}
</style>
