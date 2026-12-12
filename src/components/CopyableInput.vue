<template>
    <AppInput
        :id="id"
        ref="input"
        v-model="model"
        :type="type"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :required="required"
        :readonly="readonly"
        :disabled="disabled"
    >
        <template #suffix>
            <!-- A hidden textarea for copying text on non-https -->
            <textarea ref="hiddenTextarea" class="ui-copyable__hidden-textarea"></textarea>

            <button
                type="button"
                class="ui-copyable__copy"
                :aria-label="$t('Copy to Clipboard')"
                @click="copyToClipboard(model)"
            >
                <font-awesome-icon :icon="icon" />
            </button>
        </template>
    </AppInput>
</template>

<script>
let timeout;

export default {
    props: {
        /** ID of this input */
        id: {
            type: String,
            default: "",
        },
        /** Type of input */
        type: {
            type: String,
            default: "text",
        },
        /** The value of the input */
        modelValue: {
            type: String,
            default: "",
        },
        /** A placeholder to use */
        placeholder: {
            type: String,
            default: "",
        },
        /** Should the field auto complete */
        autocomplete: {
            type: String,
            default: undefined,
        },
        /** Is the input required? */
        required: {
            type: Boolean,
        },
        /** Should the input be read only? */
        readonly: {
            type: String,
            default: undefined,
        },
        /** Is the input disabled? */
        disabled: {
            type: String,
            default: undefined,
        },
    },
    emits: ["update:modelValue"],
    data() {
        return {
            visibility: "password",
            icon: "copy",
        };
    },
    computed: {
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },
    created() {},
    methods: {
        /**
         * Show the input
         * @returns {void}
         */
        showInput() {
            this.visibility = "text";
        },

        /**
         * Hide the input
         * @returns {void}
         */
        hideInput() {
            this.visibility = "password";
        },

        /**
         * Copy the provided text to the users clipboard
         * @param {string} textToCopy Text to copy to clipboard
         * @returns {Promise<void>}
         */
        copyToClipboard(textToCopy) {
            this.icon = "check";

            clearTimeout(timeout);
            timeout = setTimeout(() => {
                this.icon = "copy";
            }, 3000);

            // navigator clipboard api needs a secure context (https)
            // For http, use the text area method (else part)
            if (navigator.clipboard && window.isSecureContext) {
                // navigator clipboard api method'
                return navigator.clipboard.writeText(textToCopy);
            } else {
                // text area method
                let textArea = this.$refs.hiddenTextarea;
                textArea.value = textToCopy;
                textArea.focus();
                textArea.select();
                return new Promise((res, rej) => {
                    // here the magic happens
                    document.execCommand("copy") ? res() : rej();
                });
            }
        },
    },
};
</script>

<style scoped>
.ui-copyable__hidden-textarea {
    position: fixed;
    left: -999999px;
    top: -999999px;
}

.ui-copyable__copy {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    background: none;
    border: 0;
    border-radius: var(--radius-control);
    color: var(--text-tertiary);
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-copyable__copy:hover {
    color: var(--text-primary);
}

.ui-copyable__copy:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 1px;
}
</style>
