<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
                <AppTextarea
                    id="nostr-relays"
                    v-model="notificationForm.notification.relays"
                    :label="`${$t('nostrRelays')} *`"
                    :help="$t('nostrRelaysHelp')"
                    rows="3"
                    required
                    placeholder="wss://127.0.0.1:7777/"
                />
        </div>
        <div class="ui-notif__field">
            <label for="nostr-sender" class="ui-notif__label">
                {{ $t("nostrSender") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="nostr-sender"
                v-model="notificationForm.notification.sender"
                autocomplete="new-password"
                :required="true"
            ></HiddenInput>
        </div>
        <div class="ui-notif__field">
                <AppTextarea
                    id="nostr-recipients"
                    v-model="notificationForm.notification.recipients"
                    :label="`${$t('nostrRecipients')} *`"
                    :help="$t('nostrRecipientsHelp')"
                    rows="3"
                    required
                    placeholder="npub123...&#10;npub789..."
                />
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    components: {
        HiddenInput,
    },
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

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}
</style>
