<template>
    <div class="ui-field" v-bind="rootAttrs">
        <label v-if="label" class="ui-field__label">{{ label }}</label>

        <TagsInputRoot v-if="multiple" class="ui-combobox__tags" :model-value="tagDisplayValues" @update:model-value="onTagsModelUpdate">
            <TagsInputItem v-for="(item, idx) in modelValue" :key="trackBy ? item[trackBy] : item" :value="tagDisplayValues[idx]" class="ui-combobox__tag">
                <TagsInputItemText>{{ displayLabel(item) }}</TagsInputItemText>
                <TagsInputItemDelete class="ui-combobox__tag-delete">
                    <font-awesome-icon icon="times" />
                </TagsInputItemDelete>
            </TagsInputItem>

            <div v-if="options.length" ref="inlineWrap" class="ui-combobox__inline-root ui-combobox__inline-wrap">
                <TagsInputInput
                    v-bind="controlAttrs"
                    class="ui-combobox__input"
                    :placeholder="placeholder"
                    @input="onSearchInput"
                    @focus="open = true"
                />
                <div v-if="open" class="ui-combobox__list ui-shadow-panel">
                    <div v-if="filteredOptions.length === 0" class="ui-combobox__empty">
                        No results
                    </div>
                    <div
                        v-for="opt in filteredOptions"
                        :key="opt.value"
                        class="ui-select__item"
                        @mousedown.prevent="onSelect(opt)"
                    >
                        {{ opt.label }}
                    </div>
                </div>
            </div>
            <TagsInputInput v-else v-bind="controlAttrs" class="ui-combobox__input ui-combobox__inline-root" :placeholder="placeholder" />
        </TagsInputRoot>

        <ComboboxRoot v-else :model-value="modelValue" open-on-click open-on-focus @update:model-value="$emit('update:modelValue', $event)">
            <ComboboxAnchor class="ui-select__trigger">
                <ComboboxInput v-bind="controlAttrs" class="ui-combobox__single-input" :placeholder="placeholder" />
                <ComboboxTrigger>
                    <font-awesome-icon icon="chevron-down" class="ui-select__chevron" />
                </ComboboxTrigger>
            </ComboboxAnchor>
            <ComboboxPortal>
                <ComboboxContent class="ui-select__content ui-shadow-panel" position="popper" :side-offset="6">
                    <ComboboxViewport>
                        <ComboboxEmpty class="ui-combobox__empty">
                            No results
                        </ComboboxEmpty>
                        <ComboboxItem v-for="opt in normalizedOptions" :key="opt.value" :value="opt.value" class="ui-select__item">
                            {{ opt.label }}
                        </ComboboxItem>
                    </ComboboxViewport>
                </ComboboxContent>
            </ComboboxPortal>
        </ComboboxRoot>
    </div>
</template>

<script>
import forwardAttrs from "./forward-attrs";
import {
    ComboboxRoot, ComboboxAnchor, ComboboxInput, ComboboxTrigger, ComboboxPortal,
    ComboboxContent, ComboboxViewport, ComboboxEmpty, ComboboxItem,
    TagsInputRoot, TagsInputItem, TagsInputItemText, TagsInputItemDelete, TagsInputInput,
} from "reka-ui";

/**
 * Replacement for vue-multiselect. Set `multiple` for tag-style multi-select
 * (TagEditDialog, TagsManager, EditMaintenance affected monitors), otherwise
 * behaves as a searchable single-select (status page monitor picker, etc).
 *
 * Two data shapes are supported for `multiple` mode:
 * - Primitive arrays (strings/numbers), with or without free-text tag entry
 *   (when `options` is empty, typing + Enter adds the raw text).
 * - Object arrays: pass `track-by` (unique key, e.g. "id") and `option-label`
 *   (display key, e.g. "name"/"pathName") so modelValue/options can be full
 *   objects, matching vue-multiselect's `track-by`/`label` API.
 */
export default {
    name: "AppCombobox",
    components: {
        ComboboxRoot, ComboboxAnchor, ComboboxInput, ComboboxTrigger, ComboboxPortal,
        ComboboxContent, ComboboxViewport, ComboboxEmpty, ComboboxItem,
        TagsInputRoot, TagsInputItem, TagsInputItemText, TagsInputItemDelete, TagsInputInput,
    },
    mixins: [ forwardAttrs ],
    props: {
        modelValue: {
            type: [ String, Number, Array, null ],
            default: null,
        },
        options: {
            type: Array,
            default: () => [],
        },
        label: String,
        placeholder: {
            type: String,
            default: "Search...",
        },
        multiple: Boolean,
        /** Object-array mode: key used to uniquely identify each option/value (e.g. "id"). */
        trackBy: {
            type: String,
            default: null,
        },
        /** Object-array mode: key used to render each option/tag's display text (e.g. "name"). */
        optionLabel: {
            type: String,
            default: null,
        },
    },
    emits: [ "update:modelValue", "select", "remove" ],
    data() {
        return {
            open: false,
            search: "",
        };
    },
    computed: {
        isObjectMode() {
            return !!this.trackBy;
        },
        normalizedOptions() {
            return this.options.map((opt) => this.normalizeOne(opt));
        },
        filteredOptions() {
            const selectedKeys = new Set((this.modelValue || []).map((item) => this.keyOf(item)));
            const q = this.search.trim().toLowerCase();
            return this.normalizedOptions.filter((o) => {
                if (selectedKeys.has(o.value)) {
                    return false;
                }
                if (!q) {
                    return true;
                }
                return String(o.label).toLowerCase().includes(q);
            });
        },
        /**
         * TagsInputRoot needs a flat array of primitive/comparable values to
         * drive its own internal state; in object mode we hand it each
         * item's track-by key instead of the raw object.
         * @returns {Array} display-safe values, one per modelValue entry
         */
        tagDisplayValues() {
            return (this.modelValue || []).map((item) => this.keyOf(item));
        },
    },
    mounted() {
        if (this.options.length) {
            document.addEventListener("mousedown", this.onDocumentMouseDown);
        }
    },
    beforeUnmount() {
        document.removeEventListener("mousedown", this.onDocumentMouseDown);
    },
    methods: {
        onDocumentMouseDown(event) {
            if (this.open && this.$refs.inlineWrap && !this.$refs.inlineWrap.contains(event.target)) {
                this.open = false;
            }
        },
        normalizeOne(opt) {
            if (this.isObjectMode) {
                return { value: opt[this.trackBy], label: this.optionLabel ? opt[this.optionLabel] : String(opt[this.trackBy]), raw: opt };
            }
            return typeof opt === "object"
                ? { value: opt.value, label: opt.label ?? String(opt.value), raw: opt }
                : { value: opt, label: String(opt), raw: opt };
        },
        keyOf(item) {
            if (this.isObjectMode) {
                return item?.[this.trackBy];
            }
            return item;
        },
        displayLabel(item) {
            if (this.isObjectMode) {
                return this.optionLabel ? item?.[this.optionLabel] : String(item?.[this.trackBy]);
            }
            return String(item);
        },
        onSearchInput(event) {
            this.search = event.target.value;
            this.open = true;
        },
        onSelect(opt) {
            const next = [ ...(this.modelValue || []), opt.raw ];
            this.$emit("update:modelValue", next);
            this.$emit("select", opt.raw);
            this.search = "";
        },
        /**
         * TagsInputRoot emits a full replacement array (its own internal
         * add/remove already applied) using the primitive display values
         * from `tagDisplayValues`. Map that back onto real modelValue items
         * (objects or raw strings) by diffing against the current list,
         * since a removal is the only thing TagsInputRoot can do on its own
         * when there are no options to pick from (selection additions go
         * through onSelect instead).
         * @param {Array} newDisplayValues the post-edit array of display keys
         * @returns {void}
         */
        onTagsModelUpdate(newDisplayValues) {
            const current = this.modelValue || [];
            if (newDisplayValues.length < current.length) {
                // Something was removed - keep every current item whose key survived.
                const survivingKeys = new Set(newDisplayValues);
                const kept = [];
                let removed = null;
                for (const item of current) {
                    if (survivingKeys.has(this.keyOf(item))) {
                        kept.push(item);
                    } else {
                        removed = item;
                    }
                }
                this.$emit("update:modelValue", kept);
                if (removed !== null) {
                    this.$emit("remove", removed);
                }
                return;
            }
            // Length grew via free-text entry (Enter on typed text not in the
            // suggestion list). Not applicable in object mode, where growth
            // only happens through onSelect (which has the full raw object).
            if (!this.isObjectMode) {
                this.$emit("update:modelValue", newDisplayValues);
            }
        },
    },
};
</script>

<style>
.ui-field { display: flex; flex-direction: column; gap: 0.375rem; }
.ui-field__label { font-size: 0.8125rem; font-weight: 500; color: var(--text-secondary); }

.ui-combobox__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    padding: 0.375rem;
}

.ui-combobox__tag {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    background-color: var(--surface-hover);
    border-radius: calc(var(--radius-control) - 2px);
    padding: 0.25rem 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-primary);
}

.ui-combobox__tag-delete {
    color: var(--text-tertiary);
    cursor: pointer;
    font-size: 0.6875rem;
}

.ui-combobox__tag-delete:hover { color: var(--color-down); }

.ui-combobox__inline-root { flex: 1; min-width: 6rem; display: inline-flex; }

.ui-combobox__inline-wrap {
    position: relative;
}

.ui-combobox__list {
    position: absolute;
    top: calc(100% + 0.375rem);
    left: 0;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    max-height: 16rem;
    overflow-y: auto;
    width: max-content;
    min-width: 12rem;
    max-width: 20rem;
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-panel);
    padding: 0.25rem;
    z-index: 75;
}

.ui-combobox__input,
.ui-combobox__single-input {
    background: transparent;
    border: none;
    outline: none;
    color: var(--text-primary);
    font-size: 0.875rem;
    font-family: var(--font-sans);
    width: 100%;
    padding: 0.25rem;
}

/* Single mode sits inside .ui-select__trigger, which already provides the padding */
.ui-combobox__single-input {
    padding: 0;
}

.ui-select__trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    padding: 0.5rem 0.75rem;
}

.ui-select__chevron { font-size: 0.7rem; color: var(--text-tertiary); }

.ui-select__content {
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-panel);
    padding: 0.25rem;
    width: max-content;
    min-width: min(12rem, var(--reka-combobox-trigger-width));
    max-width: 20rem;
    max-height: 20rem;
    overflow-y: auto;
    z-index: 75;
}

.ui-select__item {
    padding: 0.5rem 0.625rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-radius: calc(var(--radius-control) - 2px);
    cursor: pointer;
    outline: none;
}

.ui-select__item:hover,
.ui-select__item[data-highlighted] { background-color: var(--surface-hover); }

.ui-combobox__empty {
    padding: 0.625rem;
    font-size: 0.8125rem;
    color: var(--text-tertiary);
    text-align: center;
}
</style>
