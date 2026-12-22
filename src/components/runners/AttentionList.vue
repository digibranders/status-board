<template>
    <section class="ui-attn" :aria-labelledby="headingId">
        <div class="ui-attn__head">
            <h2 :id="headingId" class="ui-attn__title">{{ $t("Needs attention") }}</h2>
            <span class="ui-attn__meta">{{ $t("Last 7 days") }}</span>
        </div>

        <div v-if="items === null && !error" class="ui-attn__skeleton">
            <Skeleton v-for="n in 3" :key="n" height="2.75rem" />
        </div>

        <div v-else-if="items === null" class="ui-attn__error" role="alert">
            <span class="ui-attn__error-text">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ error }}
            </span>
            <AppButton size="sm" variant="secondary" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <p v-else-if="rows.length === 0" class="ui-attn__none">{{ $t("Nothing needs attention") }}</p>

        <ul v-else class="ui-attn__list">
            <li v-for="row in rows" :key="row.key">
                <router-link :to="row.text.to" class="ui-attn__row">
                    <font-awesome-icon
                        :icon="row.text.icon"
                        class="ui-attn__icon"
                        :class="`ui-attn__icon--${row.text.tone}`"
                        aria-hidden="true"
                    />
                    <span class="ui-attn__body">
                        <span class="ui-attn__line">{{ $t(...row.text.title) }}</span>
                        <span class="ui-attn__detail">{{ $t(...row.text.detail) }}</span>
                    </span>
                    <span class="ui-attn__value" :class="`ui-attn__value--${row.text.tone}`">{{ row.text.value }}</span>
                </router-link>
            </li>
        </ul>
    </section>
</template>

<script>
import { attentionText } from "../../util-runners";

export default {
    name: "AttentionList",
    props: {
        /** Items from the server, or null before the first reply */
        items: {
            type: Array,
            default: null,
        },
        /** Why the first load failed; only shown while there are no items */
        error: {
            type: String,
            default: "",
        },
    },
    emits: [ "retry" ],
    data() {
        return { headingId: "runners-attention-heading" };
    },
    computed: {
        /**
         * Items with their words, number and link.
         * @returns {Array<{key: string, text: object}>} One row per item
         */
        rows() {
            // The queue hours arrive in UTC; the viewer reads them on their own clock
            const offset = -new Date().getTimezoneOffset();
            return (this.items ?? []).map((item, index) => ({
                key: `${item.kind}-${item.repo}-${item.workflowName}-${item.jobName}-${index}`,
                text: attentionText(item, offset),
            }));
        },
    },
};
</script>

<style scoped>
.ui-attn {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-attn__head {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-attn__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-attn__meta {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-attn__skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
}

.ui-attn__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3);
    font-size: var(--text-size-body-sm);
}

.ui-attn__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-attn__none {
    margin: 0;
    padding: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-attn__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-attn__list li + li {
    border-top: 1px solid var(--border-subtle);
}

.ui-attn__row {
    display: grid;
    grid-template-columns: 1.25rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    color: var(--text-primary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-attn__row {
        transition: none;
    }
}

.ui-attn__row:hover {
    background-color: var(--surface-hover);
}

.ui-attn__row:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-attn__body {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.ui-attn__line {
    overflow: hidden;
    font-size: var(--text-size-body-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-attn__detail {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-attn__value {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    white-space: nowrap;
}

.ui-attn__icon--pending,
.ui-attn__value--pending {
    color: var(--color-pending);
}

.ui-attn__icon--down,
.ui-attn__value--down {
    color: var(--color-down);
}
</style>
