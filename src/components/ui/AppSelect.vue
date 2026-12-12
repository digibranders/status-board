<template>
    <div class="ui-field" v-bind="rootAttrs">
        <label v-if="label" class="ui-field__label">{{ label }}</label>
        <SelectRoot :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
            <SelectTrigger v-bind="controlAttrs" class="ui-select__trigger" :disabled="disabled">
                <SelectValue :placeholder="placeholder" />
                <font-awesome-icon icon="chevron-down" class="ui-select__chevron" />
            </SelectTrigger>
            <SelectPortal>
                <SelectContent class="ui-select__content ui-shadow-panel" :side-offset="6" position="popper">
                    <SelectScrollUpButton class="ui-select__scroll-btn">
                        <font-awesome-icon icon="chevron-up" />
                    </SelectScrollUpButton>
                    <SelectViewport class="ui-select__viewport">
                        <template v-for="(entry, idx) in groupedEntries" :key="entry.key ?? idx">
                            <SelectGroup v-if="entry.group">
                                <SelectLabel class="ui-select__group-label">
                                    {{ entry.group }}
                                </SelectLabel>
                                <SelectItem
                                    v-for="opt in entry.options"
                                    :key="opt.value"
                                    :value="opt.value"
                                    :data-value="opt.value"
                                    class="ui-select__item"
                                    :disabled="opt.disabled"
                                >
                                    <SelectItemText>{{ opt.label }}</SelectItemText>
                                    <SelectItemIndicator class="ui-select__indicator">
                                        <font-awesome-icon icon="check" />
                                    </SelectItemIndicator>
                                </SelectItem>
                            </SelectGroup>
                            <SelectItem
                                v-else
                                :value="entry.value"
                                :data-value="entry.value"
                                class="ui-select__item"
                                :disabled="entry.disabled"
                            >
                                <SelectItemText>{{ entry.label }}</SelectItemText>
                                <SelectItemIndicator class="ui-select__indicator">
                                    <font-awesome-icon icon="check" />
                                </SelectItemIndicator>
                            </SelectItem>
                        </template>
                    </SelectViewport>
                    <SelectScrollDownButton class="ui-select__scroll-btn">
                        <font-awesome-icon icon="chevron-down" />
                    </SelectScrollDownButton>
                </SelectContent>
            </SelectPortal>
        </SelectRoot>
    </div>
</template>

<script>
import forwardAttrs from "./forward-attrs";
import {
    SelectRoot, SelectTrigger, SelectValue, SelectPortal, SelectContent,
    SelectViewport, SelectGroup, SelectLabel, SelectItem, SelectItemText, SelectItemIndicator,
    SelectScrollUpButton, SelectScrollDownButton,
} from "reka-ui";

/**
 * Drop-in replacement for native <select>.
 * `options` accepts either a flat array of { value, label } or plain strings,
 * or a grouped array of { group, options: [...] }.
 */
export default {
    name: "AppSelect",
    components: {
        SelectRoot, SelectTrigger, SelectValue, SelectPortal, SelectContent,
        SelectViewport, SelectGroup, SelectLabel, SelectItem, SelectItemText, SelectItemIndicator,
        SelectScrollUpButton, SelectScrollDownButton,
    },
    mixins: [ forwardAttrs ],
    props: {
        modelValue: {
            type: [ String, Number, Boolean, null ],
            default: null,
        },
        options: {
            type: Array,
            default: () => [],
        },
        label: String,
        placeholder: {
            type: String,
            default: "Select...",
        },
        disabled: Boolean,
    },
    emits: [ "update:modelValue" ],
    computed: {
        groupedEntries() {
            const out = [];
            for (const opt of this.options) {
                if (opt && typeof opt === "object" && "options" in opt) {
                    out.push({
                        key: `__group_${opt.group}`,
                        group: opt.group,
                        options: opt.options.map((sub) => this.normalizeOne(sub)),
                    });
                } else {
                    const norm = this.normalizeOne(opt);
                    out.push({ key: norm.value, ...norm });
                }
            }
            return out;
        },
    },
    methods: {
        normalizeOne(opt) {
            if (opt && typeof opt === "object") {
                return { value: opt.value, label: opt.label ?? String(opt.value), disabled: !!opt.disabled };
            }
            return { value: opt, label: String(opt), disabled: false };
        },
    },
};
</script>

<style>
.ui-select__trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    cursor: pointer;
    transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-select__trigger:hover { border-color: var(--text-tertiary); }
.ui-select__trigger:focus { outline: none; border-color: var(--color-accent-500); box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent); }
.ui-select__trigger[disabled] { opacity: 0.5; cursor: not-allowed; }

.ui-select__chevron {
    font-size: 0.7rem;
    color: var(--text-tertiary);
}

.ui-select__content {
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-panel);
    padding: 0.25rem;
    width: max-content;
    min-width: min(12rem, var(--reka-select-trigger-width));
    max-width: min(22rem, var(--reka-select-content-available-width, 22rem));
    max-height: min(24rem, var(--reka-select-content-available-height));
    z-index: 75;
}

.ui-select__viewport {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.ui-select__group-label {
    padding: 0.375rem 0.625rem 0.25rem;
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-tertiary);
}

.ui-select__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.625rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-radius: calc(var(--radius-control) - 2px);
    cursor: pointer;
    outline: none;
}

.ui-select__item[data-highlighted] {
    background-color: var(--surface-hover);
}

.ui-select__item[data-disabled] {
    opacity: 0.4;
    cursor: not-allowed;
}

.ui-select__indicator {
    color: var(--color-accent-500);
    font-size: 0.75rem;
}

.ui-select__scroll-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.25rem;
    color: var(--text-tertiary);
}
</style>
