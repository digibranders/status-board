<template>
    <div class="ui-field" v-bind="rootAttrs">
        <label v-if="label" :for="inputId" class="ui-field__label">
            {{ label }}
            <span v-if="required" class="ui-field__required">*</span>
        </label>
        <textarea
            v-bind="controlAttrs"
            :id="inputId"
            ref="textarea"
            class="ui-field__control ui-field__control--textarea"
            :class="{ 'ui-field__control--error': !!error }"
            :placeholder="placeholder"
            :disabled="disabled"
            :required="required"
            :rows="rows"
            :maxlength="maxlength"
            :readonly="readonly"
            :value="modelValue"
            @input="$emit('update:modelValue', $event.target.value)"
        />
        <p v-if="error" class="ui-field__error">
            {{ error }}
        </p>
        <p v-else-if="help" class="ui-field__help">
            {{ help }}
        </p>
    </div>
</template>

<script>
import forwardAttrs from "./forward-attrs";
let uid = 0;

export default {
    name: "AppTextarea",
    mixins: [ forwardAttrs ],
    props: {
        modelValue: {
            type: String,
            default: "",
        },
        label: String,
        placeholder: String,
        help: String,
        error: String,
        disabled: Boolean,
        required: Boolean,
        readonly: [ Boolean, String ],
        maxlength: [ String, Number ],
        rows: {
            type: [ String, Number ],
            default: 3,
        },
    },
    emits: [ "update:modelValue" ],
    data() {
        return {
            id: `ui-textarea-${uid++}`,
        };
    },
    computed: {
        inputId() {
            return this.$attrs.id || this.id;
        },
    },
    methods: {
        focus() {
            this.$refs.textarea.focus();
        },
    },
};
</script>

<style scoped>
.ui-field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-field__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-field__required {
    color: var(--color-down);
}

.ui-field__control--textarea {
    width: 100%;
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

.ui-field__control--textarea::placeholder {
    color: var(--text-tertiary);
}

.ui-field__control--textarea:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}

.ui-field__control--error {
    border-color: var(--color-down);
}

.ui-field__control--textarea:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.ui-field__error {
    font-size: 0.75rem;
    color: var(--color-down);
}

.ui-field__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
