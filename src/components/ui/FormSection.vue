<template>
    <div class="ui-fsec-wrap">
        <section class="ui-fsec" :class="{ 'ui-fsec--collapsed': collapsible && !open }">
            <div class="ui-fsec__intro">
                <h2 class="ui-fsec__title">
                    <button
                        v-if="collapsible"
                        type="button"
                        class="ui-fsec__toggle"
                        :aria-expanded="open"
                        @click="$emit('update:open', !open)"
                    >
                        <font-awesome-icon icon="chevron-right" class="ui-fsec__chevron" :class="{ 'ui-fsec__chevron--open': open }" />
                        {{ title }}
                    </button>
                    <template v-else>{{ title }}</template>
                </h2>
                <p v-if="help" class="ui-fsec__help">{{ help }}</p>
            </div>
            <div v-show="!collapsible || open" class="ui-fsec__card">
                <slot />
            </div>
        </section>
    </div>
</template>

<script>
export default {
    name: "FormSection",
    props: {
        title: {
            type: String,
            required: true,
        },
        help: {
            type: String,
            default: "",
        },
        /** When true, the fields are hidden until `open` is true. They stay mounted so form values and validation keep working. */
        collapsible: Boolean,
        open: {
            type: Boolean,
            default: true,
        },
    },
    emits: [ "update:open" ],
};
</script>

<style scoped>
.ui-fsec-wrap {
    container-type: inline-size;
}

.ui-fsec {
    display: grid;
    grid-template-columns: minmax(0, 15rem) minmax(0, 1fr);
    gap: var(--space-5);
    padding: var(--space-5) 0;
    border-top: 1px solid var(--border-subtle);
}

.ui-fsec-wrap:first-child .ui-fsec {
    border-top: 0;
    padding-top: 0;
}

.ui-fsec__title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-fsec__help {
    margin: var(--space-2) 0 0;
    font-size: var(--text-size-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
}

.ui-fsec__toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    color: inherit;
    cursor: pointer;
}

.ui-fsec__toggle:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-fsec__chevron {
    width: 0.625rem;
    color: var(--text-tertiary);
    transition: transform var(--duration-fast) var(--ease-out);
}

.ui-fsec__chevron--open {
    transform: rotate(90deg);
}

.ui-fsec__card {
    min-width: 0;
    padding: var(--space-4) var(--space-5);
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
}

@container (max-width: 44rem) {
    .ui-fsec {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
    }
}
</style>
