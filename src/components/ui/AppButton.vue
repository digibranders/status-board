<template>
    <!-- A link to a screen the role cannot use is no link at all -->
    <template v-if="to && !$root.canOpen(to)" />
    <router-link
        v-else-if="to"
        :to="to"
        class="ui-btn"
        :class="[`ui-btn--${variant}`, `ui-btn--${size}`, { 'ui-btn--icon-only': iconOnly, 'is-disabled': disabled || loading }]"
        :aria-disabled="disabled || loading ? 'true' : undefined"
        :tabindex="disabled || loading ? -1 : undefined"
    >
        <font-awesome-icon v-if="loading" icon="spinner" class="ui-btn__spinner" />
        <slot v-else name="icon" />
        <span v-if="$slots.default" class="ui-btn__label"><slot /></span>
    </router-link>
    <a
        v-else-if="href"
        :href="disabled || loading ? undefined : href"
        class="ui-btn"
        :class="[`ui-btn--${variant}`, `ui-btn--${size}`, { 'ui-btn--icon-only': iconOnly, 'is-disabled': disabled || loading }]"
        :aria-disabled="disabled || loading ? 'true' : undefined"
        :tabindex="disabled || loading ? -1 : undefined"
    >
        <font-awesome-icon v-if="loading" icon="spinner" class="ui-btn__spinner" />
        <slot v-else name="icon" />
        <span v-if="$slots.default" class="ui-btn__label"><slot /></span>
    </a>
    <button
        v-else
        :type="type"
        :disabled="disabled || loading"
        class="ui-btn"
        :class="[`ui-btn--${variant}`, `ui-btn--${size}`, { 'ui-btn--icon-only': iconOnly }]"
    >
        <font-awesome-icon v-if="loading" icon="spinner" class="ui-btn__spinner" />
        <slot v-else name="icon" />
        <span v-if="$slots.default" class="ui-btn__label"><slot /></span>
    </button>
</template>

<script>
export default {
    name: "AppButton",
    props: {
        variant: {
            type: String,
            default: "primary", // primary | secondary | ghost | danger
        },
        size: {
            type: String,
            default: "md", // sm | md | lg
        },
        type: {
            type: String,
            default: "button",
        },
        disabled: Boolean,
        loading: Boolean,
        iconOnly: Boolean,
        to: [ String, Object ],
        href: String,
    },
};
</script>

<style scoped>
.ui-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font-family: var(--font-sans);
    font-weight: 500;
    text-decoration: none;
    border-radius: var(--radius-control);
    border: 1px solid transparent;
    cursor: pointer;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1),
        border-color 150ms cubic-bezier(0.16, 1, 0.3, 1),
        color 150ms cubic-bezier(0.16, 1, 0.3, 1),
        transform 100ms cubic-bezier(0.16, 1, 0.3, 1);
    white-space: nowrap;
}

.ui-btn:active:not(:disabled):not(.is-disabled) {
    transform: scale(0.98);
}

.ui-btn:disabled,
.ui-btn.is-disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.ui-btn:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

/* Sizes */
.ui-btn--sm { padding: 0.375rem 0.75rem; font-size: 0.8125rem; }
.ui-btn--md { padding: 0.5rem 1rem; font-size: 0.875rem; }
.ui-btn--lg { padding: 0.625rem 1.25rem; font-size: 0.9375rem; }
.ui-btn--icon-only.ui-btn--sm { padding: 0.375rem; }
.ui-btn--icon-only.ui-btn--md { padding: 0.5rem; }
.ui-btn--icon-only.ui-btn--lg { padding: 0.625rem; }

/* Variants */
.ui-btn--primary {
    background-color: var(--color-accent-600);
    color: white;
}

.ui-btn--primary:hover:not(:disabled):not(.is-disabled) {
    background-color: var(--color-accent-700);
}

.ui-btn--secondary {
    background-color: var(--surface-overlay);
    border-color: var(--border-default);
    color: var(--text-primary);
}

.ui-btn--secondary:hover:not(:disabled):not(.is-disabled) {
    background-color: var(--surface-hover);
    border-color: var(--border-strong);
}

.ui-btn--ghost {
    background-color: transparent;
    color: var(--text-secondary);
}

.ui-btn--ghost:hover:not(:disabled):not(.is-disabled) {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}

.ui-btn--danger {
    background-color: transparent;
    border-color: var(--border-default);
    color: var(--color-down);
}

.ui-btn--danger:hover:not(:disabled):not(.is-disabled) {
    background-color: color-mix(in srgb, var(--color-down) 12%, transparent);
    border-color: var(--color-down);
}

.ui-btn__spinner {
    animation: ui-spin 0.8s linear infinite;
}

@keyframes ui-spin {
    to { transform: rotate(360deg); }
}
</style>
