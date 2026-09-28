<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.onesenderURL"
                type="url"
                placeholder="https://xxxxxxxxxxx.com/api/v1/messages"
                pattern="https?://.+"
                :label="$t('Host Onesender')"
                required
            />
        </div>

        <div class="ui-notif__field">
            <label for="receiver-onesender" class="ui-notif__label">{{ $t("Token Onesender") }}</label>
            <HiddenInput
                id="receiver-onesender"
                v-model="notificationForm.notification.onesenderToken"
                :required="true"
                autocomplete="false"
            ></HiddenInput>
            <i18n-t tag="div" keypath="wayToGetOnesenderUrlandToken" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://onesender.net/" target="_blank">{{ $t("here") }}</a>
            </i18n-t>
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.onesenderTypeReceiver"
                :label="$t('Recipient Type')"
                :options="[
                    { value: 'private', label: $t('Private Number') },
                    { value: 'group', label: $t('Group ID') },
                ]"
            />
        </div>
        <div v-if="notificationForm.notification.onesenderTypeReceiver == 'private'" class="ui-notif__hint">
            {{ $t("privateOnesenderDesc", ['"application/json"']) }}
        </div>
        <div v-else class="ui-notif__hint">{{ $t("groupOnesenderDesc") }}</div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.onesenderReceiver"
                type="text"
                placeholder="628123456789 or 628123456789-34534"
                required
            />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="computedReceiverResult" type="text" disabled />
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
    data() {
        return {};
    },
    computed: {
        computedReceiverResult() {
            let receiver = this.notificationForm.notification.onesenderReceiver;
            return this.notificationForm.notification.onesenderTypeReceiver === "private"
                ? receiver + "@s.whatsapp.net"
                : receiver + "@g.us";
        },
    },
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

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
