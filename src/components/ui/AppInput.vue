<template>
    <div class="ui-field" v-bind="rootAttrs">
        <label v-if="label" :for="inputId" class="ui-field__label">
            {{ label }}
            <span v-if="required" class="ui-field__required">*</span>
        </label>
        <div
            class="ui-field__control-wrap"
            :class="{
                'ui-field__control-wrap--affixed': !!$slots.prefix || hasSuffix(),
                'ui-field__control-wrap--error': !!error,
            }"
        >
            <span v-if="$slots.prefix" class="ui-field__affix ui-field__affix--prefix">
                <slot name="prefix" />
            </span>
            <input
                v-bind="controlAttrs"
                :id="inputId"
                ref="input"
                class="ui-field__control"
                :class="{ 'ui-field__control--error': !!error, 'has-prefix': !!$slots.prefix, 'has-suffix': hasSuffix() }"
                :type="inputType()"
                :placeholder="placeholder"
                :disabled="disabled"
                :required="required"
                :value="modelValue"
                :min="min"
                :max="max"
                :step="step"
                :maxlength="maxlength"
                :minlength="minlength"
                :pattern="pattern"
                :readonly="readonly"
                :autocomplete="autocomplete"
                @input="$emit('update:modelValue', type === 'number' ? (Number.isNaN($event.target.valueAsNumber) ? '' : $event.target.valueAsNumber) : $event.target.value)"
            >
            <span v-if="hasSuffix()" class="ui-field__affix ui-field__affix--suffix">
                <slot name="suffix">
                    <button
                        type="button"
                        class="ui-field__toggle"
                        :aria-label="revealed ? $t('Hide password') : $t('Show password')"
                        :aria-pressed="revealed"
                        :title="revealed ? $t('Hide password') : $t('Show password')"
                        @mousedown.prevent
                        @click="revealed = !revealed"
                    >
                        <font-awesome-icon :icon="revealed ? 'eye-slash' : 'eye'" />
                    </button>
                </slot>
            </span>
        </div>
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
    name: "AppInput",
    mixins: [ forwardAttrs ],
    props: {
        modelValue: {
            type: [ String, Number ],
            default: "",
        },
        label: String,
        type: {
            type: String,
            default: "text",
        },
        placeholder: String,
        help: String,
        error: String,
        disabled: Boolean,
        required: Boolean,
        min: [ String, Number ],
        max: [ String, Number ],
        step: [ String, Number ],
        maxlength: [ String, Number ],
        minlength: [ String, Number ],
        pattern: String,
        readonly: [ Boolean, String ],
        autocomplete: String,
    },
    emits: [ "update:modelValue" ],
    data() {
        return {
            id: `ui-input-${uid++}`,
            /** Whether a password field is currently shown as plain text */
            revealed: false,
        };
    },
    computed: {
        inputId() {
            return this.$attrs.id || this.id;
        },
    },
    methods: {
        /**
         * Password fields get a built-in show/hide toggle, unless the parent supplies its own suffix
         * (HiddenInput does).
         * @returns {boolean} True if the built-in toggle should be rendered
         */
        showToggle() {
            return this.type === "password" && !this.$slots.suffix;
        },
        /**
         * @returns {boolean} True if anything is rendered after the input
         */
        hasSuffix() {
            return !!this.$slots.suffix || this.showToggle();
        },
        /**
         * @returns {string} The type to put on the native input
         */
        inputType() {
            return this.showToggle() && this.revealed ? "text" : this.type;
        },
        focus() {
            this.$refs.input.focus();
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

.ui-field__control-wrap {
    position: relative;
    display: flex;
    align-items: center;
}

.ui-field__control {
    width: 100%;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

/*
 * With a prefix/suffix the wrapper draws the field chrome and the affixes sit in
 * the flex flow, so text affixes of any width never overlap the typed value.
 */
.ui-field__control-wrap--affixed {
    background-color: var(--surface-raised);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-field__control-wrap--affixed:focus-within {
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-accent-500) 25%, transparent);
}

.ui-field__control-wrap--affixed.ui-field__control-wrap--error {
    border-color: var(--color-down);
}

.ui-field__control-wrap--affixed.ui-field__control-wrap--error:focus-within {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-down) 25%, transparent);
}

.ui-field__control-wrap--affixed .ui-field__control {
    flex: 1;
    min-width: 0;
    background-color: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
}

.ui-field__control-wrap--affixed .ui-field__control:focus,
.ui-field__control-wrap--affixed .ui-field__control--error:focus {
    outline: none;
    border-color: transparent;
    box-shadow: none;
}

.ui-field__control::placeholder {
    color: var(--text-tertiary);
}

.ui-field__control:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-accent-500) 25%, transparent);
}

.ui-field__control--error {
    border-color: var(--color-down);
}

.ui-field__control--error:focus {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-down) 25%, transparent);
}

.ui-field__control:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.ui-field__affix {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    color: var(--text-tertiary);
    font-size: 0.8125rem;
}

.ui-field__toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.25rem;
    background: none;
    border: 0;
    border-radius: var(--radius-control);
    color: var(--text-tertiary);
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-field__toggle:hover {
    color: var(--text-primary);
}

.ui-field__toggle:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 1px;
}

.ui-field__affix--prefix { padding-left: 0.75rem; }
.ui-field__affix--suffix { padding-right: 0.75rem; }

.ui-field__error {
    font-size: 0.75rem;
    color: var(--color-down);
}

.ui-field__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
