<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="nostr-relays" class="ui-notif__label">
                {{ $t("nostrRelays") }}
                <span class="ui-notif__required">*</span>
            </label>
            <textarea
                id="nostr-relays"
                v-model="notificationForm.notification.relays"
                class="ui-notif__textarea"
                :required="true"
                placeholder="wss://127.0.0.1:7777/"
            ></textarea>
            <small class="ui-notif__hint">{{ $t("nostrRelaysHelp") }}</small>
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
            <label for="nostr-recipients" class="ui-notif__label">
                {{ $t("nostrRecipients") }}
                <span class="ui-notif__required">*</span>
            </label>
            <textarea
                id="nostr-recipients"
                v-model="notificationForm.notification.recipients"
                class="ui-notif__textarea"
                :required="true"
                placeholder="npub123...&#10;npub789..."
            ></textarea>
            <small class="ui-notif__hint">{{ $t("nostrRecipientsHelp") }}</small>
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

.ui-notif__required {
    color: var(--color-down);
}

.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

/*
 * No AppTextarea component exists yet in ui/ (only AppInput/AppSelect/etc.).
 * These textareas are styled locally to match AppInput's control look until
 * an AppTextarea is added to the design system.
 */
.ui-notif__textarea {
    width: 100%;
    min-height: 5rem;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    resize: vertical;
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-notif__textarea::placeholder {
    color: var(--text-tertiary);
}

.ui-notif__textarea:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}
</style>
