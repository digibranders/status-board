<template>
    <span class="ui-share-line">
        <span class="ui-share-line__primary">
            <span v-if="value" class="ui-share-line__value">{{ value }}</span>
            <span v-if="hasServerPct" class="ui-share-line__server">{{ serverPctText }}</span>
        </span>
        <span class="ui-share-line__secondary">
            <span v-if="hasUsedPct">{{ usedPctText }}</span>
        </span>
    </span>
</template>

<script>
import { formatPct } from "../../util-servers";

export default {
    name: "ShareLine",
    props: {
        value: {
            type: String,
            default: "",
        },
        serverPct: {
            type: Number,
            default: null,
        },
        usedPct: {
            type: Number,
            default: null,
        },
    },
    computed: {
        /**
         * Formatted percent of server capacity, or "-" when absent/invalid.
         * @returns {string} Formatted percentage string
         */
        serverPctFormatted() {
            return formatPct(this.serverPct);
        },

        /**
         * Formatted percent of currently used server resources, or "-" when absent/invalid.
         * @returns {string} Formatted percentage string
         */
        usedPctFormatted() {
            return formatPct(this.usedPct);
        },

        /**
         * True when serverPct is a valid percentage to display.
         * @returns {boolean} Whether to show the "% of server" text
         */
        hasServerPct() {
            return this.serverPctFormatted !== "-";
        },

        /**
         * True when usedPct is a valid percentage to display.
         * @returns {boolean} Whether to show the "% of what is in use" line
         */
        hasUsedPct() {
            return this.usedPctFormatted !== "-";
        },

        /**
         * Localized "{pct} of server" label.
         * @returns {string} Translated text
         */
        serverPctText() {
            return this.$t("serverPctOfServer", { pct: this.serverPctFormatted });
        },

        /**
         * Localized "{pct} of what is in use" label.
         * @returns {string} Translated text
         */
        usedPctText() {
            return this.$t("serverPctOfUsed", { pct: this.usedPctFormatted });
        },
    },
};
</script>

<style scoped>
.ui-share-line {
    display: inline-flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.ui-share-line__primary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-2);
    row-gap: 0.0625rem;
    min-height: 1.35em;
    line-height: 1.35;
}

.ui-share-line__value {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-share-line__server {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    font-weight: 400;
    color: var(--text-secondary);
}

.ui-share-line__secondary {
    min-height: 1.35em;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    font-weight: 400;
    line-height: 1.35;
    color: var(--text-tertiary);
}
</style>
