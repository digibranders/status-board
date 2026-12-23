<template>
    <div class="ui-lane">
        <span class="ui-lane__label" :style="{ width: `${inset.left}px` }">{{ label }}</span>
        <div
            class="ui-lane__track"
            :class="{ 'ui-lane__track--waits': hasThin }"
            :style="{ marginRight: `${inset.right}px` }"
        >
            <template v-for="(item, index) in placed" :key="index">
                <span
                    v-if="item.thin"
                    class="ui-lane__bar ui-lane__bar--thin"
                    :style="item.style"
                    aria-hidden="true"
                />
                <router-link
                    v-else-if="item.to"
                    :to="item.to"
                    class="ui-lane__bar"
                    :class="[`ui-lane__bar--${item.tone}`, { 'ui-lane__bar--wide': item.wide }]"
                    :style="item.style"
                    :title="item.title"
                    :aria-label="item.title"
                    @mouseenter="$emit('hover', item.id ?? null)"
                    @mouseleave="$emit('hover', null)"
                    @focus="$emit('hover', item.id ?? null)"
                    @blur="$emit('hover', null)"
                >
                    <font-awesome-icon v-if="item.icon" :icon="item.icon" class="ui-lane__icon" aria-hidden="true" />
                    <span class="ui-lane__text">{{ item.text }}</span>
                </router-link>
                <span
                    v-else
                    class="ui-lane__bar"
                    :class="[`ui-lane__bar--${item.tone}`, { 'ui-lane__bar--wide': item.wide }]"
                    :style="item.style"
                    :title="item.title"
                    :aria-label="item.title"
                    role="img"
                    tabindex="0"
                    @mouseenter="$emit('hover', item.id ?? null)"
                    @mouseleave="$emit('hover', null)"
                    @focus="$emit('hover', item.id ?? null)"
                    @blur="$emit('hover', null)"
                >
                    <font-awesome-icon v-if="item.icon" :icon="item.icon" class="ui-lane__icon" aria-hidden="true" />
                    <span class="ui-lane__text">{{ item.text }}</span>
                </span>
            </template>
        </div>
    </div>
</template>

<script>
import { lanePosition } from "../../util-runners";

// Below this width in percent a bar is too narrow for its text
const TEXT_MIN_WIDTH = 9;
// Colour never stands alone: a wide bar carries an icon, and the stripes or the dashed edge show on any width
const TONE_ICONS = { down: "times-circle",
    pending: "clock" };

export default {
    name: "LaneRow",
    props: {
        label: {
            type: String,
            required: true,
        },
        /**
         * { start, end, tone (neutral | pending | down | up | accent), title, to?, text?, id?, thin? } in unix seconds.
         * A thin item is a decorative line under the lane, not a stop for the keyboard.
         */
        items: {
            type: Array,
            default: () => [],
        },
        from: {
            type: Number,
            required: true,
        },
        to: {
            type: Number,
            required: true,
        },
        /** Pixels between the edges of the chart canvas and its plot area */
        inset: {
            type: Object,
            default: () => ({ left: 0, right: 0 }),
        },
    },
    emits: [ "hover" ],
    computed: {
        /**
         * @returns {boolean} True when a thin line needs room under the bars
         */
        hasThin() {
            return this.items.some((item) => item.thin);
        },

        /**
         * Items that fall inside the lane, with their position.
         * @returns {object[]} Items with a style and the text that fits
         */
        placed() {
            const placed = [];
            for (const item of this.items) {
                const { left, width } = lanePosition(item.start, item.end, this.from, this.to);
                if (width > 0) {
                    const wide = width >= TEXT_MIN_WIDTH;
                    placed.push({
                        ...item,
                        wide,
                        style: { left: `${left}%`, width: `${width}%` },
                        text: wide ? item.text || "" : "",
                        icon: wide ? TONE_ICONS[item.tone] : undefined,
                    });
                }
            }
            return placed;
        },
    },
};
</script>

<style scoped>
.ui-lane {
    display: flex;
    align-items: center;
    min-width: 0;
}

.ui-lane__label {
    flex: none;
    box-sizing: border-box;
    padding-right: var(--space-2);
    font-size: var(--text-size-caption);
    text-align: right;
    color: var(--text-tertiary);
}

.ui-lane__track {
    position: relative;
    flex: 1;
    height: 1.75rem;
    min-width: 0;
}

.ui-lane__track--waits {
    height: 2.125rem;
}

.ui-lane__track--waits .ui-lane__bar:not(.ui-lane__bar--thin) {
    bottom: 0.375rem;
}

.ui-lane__bar {
    position: absolute;
    top: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    box-sizing: border-box;
    border-radius: var(--radius-control);
    border: 1px solid transparent;
    background-color: var(--surface-hover);
    font-size: var(--text-size-caption);
    color: var(--text-primary);
    text-decoration: none;
    overflow: hidden;
}

/* Only a bar with text has padding: it would keep a short bar wider than its time, past the end of the lane */
.ui-lane__bar--wide {
    padding: 0 var(--space-2);
}

.ui-lane__bar--thin {
    top: auto;
    height: 0.25rem;
    border: 0;
    border-radius: var(--radius-pill);
    background-color: var(--color-pending);
}

.ui-lane__bar--pending {
    background-color: color-mix(in srgb, var(--color-pending) 30%, transparent);
    border: 1px dashed var(--color-pending);
}

.ui-lane__bar--down {
    background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-down) 40%, transparent) 0 3px, color-mix(in srgb, var(--color-down) 16%, transparent) 3px 7px);
    border-color: var(--color-down);
}

.ui-lane__bar--up {
    background-color: color-mix(in srgb, var(--color-up) 22%, transparent);
}

.ui-lane__bar--accent {
    background-color: color-mix(in srgb, var(--color-accent-500) 25%, transparent);
}

.ui-lane__bar:hover {
    border-color: var(--border-default);
}

.ui-lane__bar:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 1px;
    z-index: 1;
}

.ui-lane__icon {
    flex: none;
    margin-right: var(--space-1);
}

.ui-lane__bar--down .ui-lane__icon {
    color: var(--color-down);
}

.ui-lane__bar--pending .ui-lane__icon {
    color: var(--color-pending);
}

.ui-lane__text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
}
</style>
