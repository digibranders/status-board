<template>
    <div class="ui-seg" role="radiogroup" :aria-label="label">
        <button
            v-for="option in normalized"
            :key="option.value"
            type="button"
            role="radio"
            class="ui-seg__item"
            :class="{ 'ui-seg__item--active': option.value === modelValue }"
            :aria-checked="option.value === modelValue"
            :tabindex="option.value === modelValue ? 0 : -1"
            @click="$emit('update:modelValue', option.value)"
            @keydown.right.prevent="move(1)"
            @keydown.left.prevent="move(-1)"
        >
            {{ option.label }}
        </button>
    </div>
</template>

<script>
export default {
    name: "SegmentedControl",
    props: {
        modelValue: {
            type: [String, Number],
            default: "",
        },
        /** Array of strings or { value, label } */
        options: {
            type: Array,
            required: true,
        },
        label: {
            type: String,
            default: "",
        },
    },
    emits: [ "update:modelValue" ],
    computed: {
        normalized() {
            return this.options.map((o) => (typeof o === "object" ? o : { value: o,
                label: o }));
        },
    },
    methods: {
        /**
         * Select the neighbouring option (arrow key support for the radio group).
         * @param {number} step 1 for next, -1 for previous
         * @returns {void}
         */
        move(step) {
            const list = this.normalized;
            const index = list.findIndex((o) => o.value === this.modelValue);
            const next = list[(index + step + list.length) % list.length];
            this.$emit("update:modelValue", next.value);
            this.$nextTick(() => {
                this.$el.querySelector("[aria-checked=true]")?.focus();
            });
        },
    },
};
</script>

<style scoped>
.ui-seg {
    display: inline-flex;
    padding: 0.125rem;
    gap: 0.125rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
}

.ui-seg__item {
    padding: 0.25rem 0.75rem;
    border: 0;
    border-radius: calc(var(--radius-control) - 0.125rem);
    background: transparent;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}

.ui-seg__item:hover {
    color: var(--text-primary);
}

.ui-seg__item:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 1px;
}

.ui-seg__item--active {
    background-color: var(--surface-overlay);
    color: var(--text-primary);
}
</style>
