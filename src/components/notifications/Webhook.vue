<template>
    <div class="ui-notif__field">
        <AppInput
            id="webhook-url"
            v-model="notificationForm.notification.webhookURL"
            type="url"
            :label="$t('Post URL')"
            pattern="https?://.+"
            required
        />
    </div>

    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.httpMethod"
            :label="$t('HTTP Method')"
            :options="[
                { value: 'post', label: 'POST' },
                { value: 'get', label: 'GET' },
            ]"
        />
        <p class="ui-notif__help">
            {{ notificationForm.notification.httpMethod === "get" ? $t("webhookGetMethodDesc") : $t("webhookPostMethodDesc") }}
        </p>
    </div>

    <div v-if="notificationForm.notification.httpMethod === 'post'" class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.webhookContentType"
            :label="$t('Request Body')"
            :options="[
                { value: 'json', label: $t('webhookBodyPresetOption', ['application/json']) },
                { value: 'form-data', label: $t('webhookBodyPresetOption', ['multipart/form-data']) },
                { value: 'custom', label: $t('webhookBodyCustomOption') },
            ]"
        />

        <p v-if="notificationForm.notification.webhookContentType == 'json'" class="ui-notif__help">
            {{ $t("webhookJsonDesc", ['"application/json"']) }}
        </p>
        <i18n-t
            v-else-if="notificationForm.notification.webhookContentType == 'form-data'"
            tag="div"
            keypath="webhookFormDataDesc"
            class="ui-notif__help"
        >
            <template #multipart>multipart/form-data"</template>
            <template #decodeFunction>
                <strong>json_decode($_POST['data'])</strong>
            </template>
        </i18n-t>
        <template v-else-if="notificationForm.notification.webhookContentType == 'custom'">
            <TemplatedTextarea
                id="customBody"
                v-model="notificationForm.notification.webhookCustomBody"
                :required="true"
                :placeholder="customBodyPlaceholder"
            ></TemplatedTextarea>
        </template>
    </div>

    <div class="ui-notif__field">
        <AppSwitch v-model="showAdditionalHeadersField">{{ $t("webhookAdditionalHeadersTitle") }}</AppSwitch>
        <p class="ui-notif__help">{{ $t("webhookAdditionalHeadersDesc") }}</p>
        <AppTextarea
            v-if="showAdditionalHeadersField"
            id="additionalHeaders"
            v-model="notificationForm.notification.webhookAdditionalHeaders"
            :placeholder="headersPlaceholder"
            :rows="6"
            :required="showAdditionalHeadersField"
        />
    </div>
</template>

<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    components: {
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    data() {
        return {
            showAdditionalHeadersField: this.notificationForm.notification.webhookAdditionalHeaders != null,
        };
    },
    computed: {
        headersPlaceholder() {
            return this.$t("Example:", [
                `{
    "Authorization": "Authorization Token"
}`,
            ]);
        },
        customBodyPlaceholder() {
            return this.$t("Example:", [
                `{
    "Title": "Status Board Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}",
    "Body": "{{ msg }}"
}`,
            ]);
        },
    },
    mounted() {
        if (typeof this.notificationForm.notification.httpMethod === "undefined") {
            this.notificationForm.notification.httpMethod = "post";
        }
    },
};
</script>

<style lang="scss" scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
