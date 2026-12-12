<template>
    <div class="ui-templated__help">
        <i18n-t tag="div" keypath="liquidIntroduction">
            <a href="https://liquidjs.com/" target="_blank">{{ $t("documentation") }}</a>
        </i18n-t>

        <code v-pre>{{ msg }}</code>
        : {{ $t("templateMsg") }}
        <br />
        <code v-pre>{{ name }}</code>
        : {{ $t("templateServiceName") }}
        <br />
        <code v-pre>{{ status }}</code>
        : {{ $t("templateStatus") }}
        <br />
        <code v-pre>{{ hostnameOrURL }}</code>
        : {{ $t("templateHostnameOrURL") }}
        <br />
        <code v-pre>{{ heartbeatJSON }}</code>
        : {{ $t("templateHeartbeatJSON") }}
        <b>({{ $t("templateLimitedToUpDownNotifications") }})</b>
        <br />
        <code v-pre>{{ monitorJSON }}</code>
        : {{ $t("templateMonitorJSON") }}
        <b>({{ $t("templateLimitedToUpDownCertNotifications") }})</b>
        <br />
    </div>

    <textarea
        :id="id"
        ref="templatedTextarea"
        v-model="model"
        class="ui-field__control"
        :placeholder="placeholder"
        :required="required"
        autocomplete="false"
    ></textarea>
</template>

<script>
export default {
    props: {
        /**
         * The value of the templated textarea.
         */
        modelValue: {
            type: String,
            default: "",
        },
        /**
         * id for the templated textarea.
         */
        id: {
            type: String,
            required: true,
        },
        /**
         * Whether the templated textarea is required.
         * @example true
         */
        required: {
            type: Boolean,
            required: true,
        },
        /**
         * Placeholder text for the templated textarea.
         */
        placeholder: {
            type: String,
            default: "",
        },
    },
    emits: ["update:modelValue"],
    computed: {
        /**
         * Send value update to parent on change.
         */
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },
};
</script>

<style scoped>
.ui-templated__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    margin-bottom: 0.5rem;
}

.ui-field__control {
    width: 100%;
    min-height: 150px;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    resize: vertical;
    color-scheme: inherit;
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-field__control::placeholder {
    color: var(--text-tertiary);
}

.ui-field__control:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}

.ui-field__control:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}
</style>
