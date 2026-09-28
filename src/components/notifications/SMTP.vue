<template>
    <div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.smtpHost" type="text" :label="$t('Hostname')" required />
        </div>

        <i18n-t
            tag="div"
            keypath="Either enter the hostname of the server you want to connect to or localhost if you intend to use a locally configured mail transfer agent"
            class="ui-notif__help ui-notif__field"
        >
            <template #localhost>
                <code>localhost</code>
            </template>
            <template #local_mta>
                <a href="https://wikipedia.org/wiki/Mail_Transfer_Agent" target="_blank">
                    {{ $t("locally configured mail transfer agent") }}
                </a>
            </template>
        </i18n-t>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpPort"
                type="number"
                :label="$t('Port')"
                required
                min="0"
                max="65535"
                step="1"
            />
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.smtpSecure"
                :label="$t('Security')"
                :options="[
                    { value: false, label: $t('secureOptionNone') },
                    { value: true, label: $t('secureOptionTLS') },
                ]"
            />
        </div>

        <div class="ui-notif__field">
            <AppCheckbox v-model="notificationForm.notification.smtpIgnoreTLSError">
                {{ $t("Ignore TLS Error") }}
            </AppCheckbox>
        </div>

        <div v-if="!notificationForm.notification.smtpSecure" class="ui-notif__field">
            <AppCheckbox v-model="notificationForm.notification.smtpIgnoreSTARTTLS">
                {{ $t("Disable STARTTLS") }}
            </AppCheckbox>
            <div class="ui-notif__help">
                {{ $t("disableSTARTTLSDescription") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpUsername"
                type="text"
                :label="$t('Username')"
                autocomplete="false"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpPassword"
                type="password"
                :label="$t('Password')"
                :required="false"
                autocomplete="new-password"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpFrom"
                type="text"
                :label="$t('From Email')"
                required
                autocomplete="false"
                placeholder='"Status Board" &lt;alerts@example.com&gt;'
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpTo"
                type="text"
                :label="$t('To Email')"
                autocomplete="false"
                placeholder="example2@example.com, example3@example.com"
                :required="!hasRecipient"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpCC"
                type="text"
                :label="$t('smtpCC')"
                autocomplete="false"
                :required="!hasRecipient"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smtpBCC"
                type="text"
                :label="$t('smtpBCC')"
                autocomplete="false"
                :required="!hasRecipient"
            />
        </div>

        <div class="ui-notif__field">
            <label for="subject-email" class="ui-notif__label">{{ $t("emailCustomSubject") }}</label>
            <TemplatedInput
                id="subject-email"
                v-model="notificationForm.notification.customSubject"
                :required="false"
                placeholder=""
            ></TemplatedInput>
            <div class="ui-notif__help">{{ $t("leave blank for default subject") }}</div>
        </div>

        <div class="ui-notif__field">
            <label for="body-email" class="ui-notif__label">{{ $t("emailCustomBody") }}</label>
            <TemplatedTextarea
                id="body-email"
                v-model="notificationForm.notification.customBody"
                :required="false"
                placeholder=""
            ></TemplatedTextarea>
            <div class="ui-notif__help">{{ $t("leave blank for default body") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppCheckbox v-model="notificationForm.notification.htmlBody">
                {{ $t("Use HTML for custom E-mail body") }}
            </AppCheckbox>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="showAdditionalHeadersField">
                {{ $t("smtpAdditionalHeadersTitle") }}
            </AppSwitch>
            <i18n-t
                v-if="showAdditionalHeadersField"
                tag="div"
                keypath="smtpAdditionalHeadersDesc"
                class="ui-notif__help"
            >
                <a href="https://nodemailer.com/message/custom-headers" target="_blank">{{ $t("documentation") }}</a>
            </i18n-t>

            <AppTextarea
                v-if="showAdditionalHeadersField"
                id="additional-headers"
                v-model="notificationForm.notification.smtpAdditionalHeaders"
                :rows="5"
                :placeholder="headersPlaceholder"
                :required="showAdditionalHeadersField"
            />
        </div>

        <ToggleSection :heading="$t('smtpDkimSettings')">
            <i18n-t tag="div" keypath="smtpDkimDesc" class="ui-notif__help ui-notif__field">
                <a href="https://nodemailer.com/dkim/" target="_blank">{{ $t("documentation") }}</a>
            </i18n-t>

            <div class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smtpDkimDomain"
                    type="text"
                    :label="$t('smtpDkimDomain')"
                    autocomplete="false"
                    placeholder="example.com"
                />
            </div>
            <div class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smtpDkimKeySelector"
                    type="text"
                    :label="$t('smtpDkimKeySelector')"
                    autocomplete="false"
                    placeholder="2017"
                />
            </div>
            <div class="ui-notif__field">
                <AppTextarea
                    id="dkim-private-key"
                    v-model="notificationForm.notification.smtpDkimPrivateKey"
                    :rows="5"
                    :label="$t('smtpDkimPrivateKey')"
                    placeholder="-----BEGIN PRIVATE KEY-----"
                />
            </div>
            <div class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smtpDkimHashAlgo"
                    type="text"
                    :label="$t('smtpDkimHashAlgo')"
                    autocomplete="false"
                    placeholder="sha256"
                />
            </div>
            <div class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smtpDkimheaderFieldNames"
                    type="text"
                    :label="$t('smtpDkimheaderFieldNames')"
                    autocomplete="false"
                    placeholder="message-id:date:from:to"
                />
            </div>
            <div class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smtpDkimskipFields"
                    type="text"
                    :label="$t('smtpDkimskipFields')"
                    autocomplete="false"
                    placeholder="message-id:date"
                />
            </div>
        </ToggleSection>
    </div>
</template>

<script>
import TemplatedInput from "../TemplatedInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";
import ToggleSection from "../ToggleSection.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        TemplatedInput,
        TemplatedTextarea,
        ToggleSection,
    },
    data() {
        return {
            showAdditionalHeadersField: this.notificationForm.notification.smtpAdditionalHeaders != null,
        };
    },
    computed: {
        hasRecipient() {
            if (
                this.notificationForm.notification.smtpTo ||
                this.notificationForm.notification.smtpCC ||
                this.notificationForm.notification.smtpBCC
            ) {
                return true;
            } else {
                return false;
            }
        },
        headersPlaceholder() {
            return this.$t("Example:", [
                `{
    "X-Custom-Header": "Additional Header"
}`,
            ]);
        },
    },
    mounted() {
        if (typeof this.notificationForm.notification.smtpSecure === "undefined") {
            this.notificationForm.notification.smtpSecure = false;
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
