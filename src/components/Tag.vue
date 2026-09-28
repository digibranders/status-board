<template>
    <div
        class="tag-wrapper"
        :class="{
            'tag-wrapper--normal': size == 'normal',
            'tag-wrapper--sm': size == 'sm',
            'tag-scrollable': scrollable,
            'tag-constrained': constrained,
        }"
        :style="{ backgroundColor: item.color, fontSize: size == 'sm' ? '0.7em' : '1em' }"
    >
        <span class="tag-text">{{ displayText }}</span>
        <span v-if="remove != null" class="btn-remove" @click="remove(item)">
            <font-awesome-icon icon="times" />
        </span>
    </div>
</template>

<script>
/**
 * @typedef {import('./TagsManager.vue').Tag} Tag
 */

export default {
    props: {
        /**
         * Object representing tag
         * @type {Tag}
         */
        item: {
            type: Object,
            required: true,
        },
        /** Function to remove tag */
        remove: {
            type: Function,
            default: null,
        },
        /**
         * Size of tag
         * @type {"normal" | "small"}
         */
        size: {
            type: String,
            default: "normal",
        },
        /**
         * Whether the tag text should be horizontally scrollable
         * instead of truncated with ellipsis.
         */
        scrollable: {
            type: Boolean,
            default: false,
        },
        /**
         * Whether the tag should be constrained to its parent's width.
         */
        constrained: {
            type: Boolean,
            default: false,
        },
    },
    computed: {
        displayText() {
            if (this.item.value === "" || this.item.value === undefined || this.item.value === null) {
                return this.item.name;
            } else {
                return `${this.item.name}: ${this.item.value}`;
            }
        },
    },
};
</script>

<style scoped>
.tag-wrapper {
    display: inline-flex;
    align-items: center;
    color: white;
    border-radius: calc(var(--radius-control) - 2px);
    opacity: 0.92;
}

.tag-wrapper--normal {
    padding: 0.25rem 0.75rem;
    margin: 0.25rem;
}

.tag-wrapper--sm {
    padding: 0.0625rem 0.5rem;
}

.tag-text {
    padding-bottom: 1px;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
}

.tag-constrained {
    max-width: 100%;
}

.tag-constrained .tag-text {
    max-width: 100%;
}

.tag-scrollable .tag-text {
    overflow: auto;
    text-overflow: clip;
    scrollbar-width: none;
    display: inline-block;
    -ms-overflow-style: none;
}

.tag-scrollable .tag-text::-webkit-scrollbar {
    width: 0;
    height: 0;
    display: none;
}

.btn-remove {
    padding-left: 0.25rem;
    font-size: 0.9em;
    line-height: 1.5rem;
    opacity: 0.5;
    cursor: pointer;
}

.btn-remove:hover {
    opacity: 1;
}
</style>
