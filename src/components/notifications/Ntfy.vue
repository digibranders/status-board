<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ntfytopic" type="text" :label="$t('ntfy Topic')" required />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ntfyserverurl" type="text" :label="$t('Server URL')" required />
            <div class="ui-notif__hint">
                {{ $t("Server URL should not contain the nfty topic") }}
            </div>
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.ntfyPriority"
                type="number"
                :label="$t('Priority')"
                required
                :min="1"
                :max="5"
                :step="1"
            />
            <AppInput
                v-model="notificationForm.notification.ntfyPriorityDown"
                type="number"
                :label="$t('ntfyPriorityDown')"
                required
                :min="1"
                :max="5"
                :step="1"
            />
            <div class="ui-notif__hint">
                <p
                    v-if="
                        notificationForm.notification.ntfyPriority == notificationForm.notification.ntfyPriorityDown &&
                        notificationForm.notification.ntfyPriority >= 5
                    "
                    class="ui-notif__paragraph"
                >
                    {{ $t("ntfyPriorityHelptextAllEvents") }}
                </p>
                <i18n-t
                    v-else-if="notificationForm.notification.ntfyPriority > notificationForm.notification.ntfyPriorityDown"
                    tag="p"
                    keypath="ntfyPriorityHelptextPriorityHigherThanDown"
                    class="ui-notif__paragraph"
                >
                    <code class="ui-notif__code">DOWN</code>
                    <code class="ui-notif__code">{{ notificationForm.notification.ntfyPriority }}</code>
                    <code class="ui-notif__code">{{ notificationForm.notification.ntfyPriorityDown }}</code>
                </i18n-t>
                <i18n-t v-else tag="p" keypath="ntfyPriorityHelptextAllExceptDown" class="ui-notif__paragraph">
                    <code class="ui-notif__code">DOWN</code>
                    <code class="ui-notif__code">{{ notificationForm.notification.ntfyPriorityDown }}</code>
                </i18n-t>
            </div>
        </div>
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.ntfyAuthenticationMethod"
                :label="$t('ntfyAuthenticationMethod')"
                :options="Object.entries(authenticationMethods).map(([type, name]) => ({ value: type, label: name }))"
            />
        </div>
        <div v-if="notificationForm.notification.ntfyAuthenticationMethod === 'usernamePassword'" class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ntfyusername" type="text" :label="$t('Username')" />
        </div>
        <div v-if="notificationForm.notification.ntfyAuthenticationMethod === 'usernamePassword'" class="ui-notif__field">
            <label for="ntfy-password" class="ui-notif__label">{{ $t("Password") }}</label>
            <HiddenInput
                id="ntfy-password"
                v-model="notificationForm.notification.ntfypassword"
                autocomplete="new-password"
            ></HiddenInput>
        </div>
        <div v-if="notificationForm.notification.ntfyAuthenticationMethod === 'accessToken'" class="ui-notif__field">
            <label for="ntfy-access-token" class="ui-notif__label">{{ $t("Access Token") }}</label>
            <HiddenInput id="ntfy-access-token" v-model="notificationForm.notification.ntfyaccesstoken"></HiddenInput>
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ntfyIcon" type="text" :label="$t('IconUrl')" />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.ntfyCall"
                type="text"
                :label="$t('ntfyCall')"
                placeholder="yes or +12223334444"
            />
            <div class="ui-notif__hint">
                {{ $t("ntfyCallHelptext") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.ntfyUseTemplate">
                {{ $t("ntfyUseTemplate") }}
            </AppSwitch>
            <div class="ui-notif__hint">
                {{ $t("ntfyUseTemplateDescription") }}
            </div>
        </div>

        <div v-show="notificationForm.notification.ntfyUseTemplate" class="ui-notif__field">
            <div class="ui-notif__field">
                <label for="ntfy-title" class="ui-notif__label">{{ $t("ntfyCustomTitle") }}</label>
                <TemplatedInput
                    id="ntfy-title"
                    v-model="notificationForm.notification.ntfyCustomTitle"
                    :required="false"
                    placeholder=""
                ></TemplatedInput>
                <div class="ui-notif__hint">{{ $t("ntfyNotificationTemplateFallback") }}</div>
            </div>

            <div class="ui-notif__field">
                <label for="ntfy-message" class="ui-notif__label">{{ $t("ntfyCustomMessage") }}</label>
                <TemplatedTextarea
                    id="ntfy-message"
                    v-model="notificationForm.notification.ntfyCustomMessage"
                    :required="false"
                    placeholder=""
                ></TemplatedTextarea>
                <div class="ui-notif__hint">{{ $t("ntfyNotificationTemplateFallback") }}</div>
            </div>
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";
import TemplatedInput from "../TemplatedInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
        TemplatedInput,
        TemplatedTextarea,
    },
    computed: {
        authenticationMethods() {
            return {
                none: this.$t("None"),
                usernamePassword: this.$t("ntfyUsernameAndPassword"),
                accessToken: this.$t("Access Token"),
            };
        },
    },
    mounted() {
        if (typeof this.notificationForm.notification.ntfyPriority === "undefined") {
            this.notificationForm.notification.ntfyserverurl = "https://ntfy.sh";
            this.notificationForm.notification.ntfyPriority = 5;
        }

        // Setting down priority if it's undefined
        if (typeof this.notificationForm.notification.ntfyPriorityDown === "undefined") {
            this.notificationForm.notification.ntfyPriorityDown = 5;
        }

        // Handling notifications that added before 1.22.0
        if (typeof this.notificationForm.notification.ntfyAuthenticationMethod === "undefined") {
            if (!this.notificationForm.notification.ntfyusername) {
                this.notificationForm.notification.ntfyAuthenticationMethod = "none";
            } else {
                this.notificationForm.notification.ntfyAuthenticationMethod = "usernamePassword";
            }
        }

        // Auto-enable template checkbox if either field has content
        if (typeof this.notificationForm.notification.ntfyUseTemplate === "undefined") {
            const hasTitle = !!this.notificationForm.notification.ntfyCustomTitle?.trim();
            const hasMessage = !!this.notificationForm.notification.ntfyCustomMessage?.trim();
            this.notificationForm.notification.ntfyUseTemplate = hasTitle || hasMessage;
        }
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

.ui-notif__paragraph {
    margin: 0;
}

.ui-notif__code {
    font-family: var(--font-mono);
    color: var(--text-primary);
}
</style>
