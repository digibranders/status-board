<template>
    <span
        class="ui-project-icon"
        :class="[`ui-project-icon--${normalizedSize}`, { 'ui-project-icon--image': showImage }]"
        :style="wrapperStyle"
        aria-hidden="true"
    >
        <img
            v-if="showImage"
            class="ui-project-icon__img"
            :src="trimmedUrl"
            alt=""
            referrerpolicy="no-referrer"
            loading="lazy"
            decoding="async"
            draggable="false"
            @error="handleError"
        >
        <span v-else class="ui-project-icon__badge" aria-hidden="true">{{ initial }}</span>
    </span>
</template>

<script>
import { iconColor, iconInitial } from "../../util-servers";

const VALID_SIZES = [ "sm", "md", "lg" ];

export default {
    name: "ProjectIcon",
    props: {
        url: {
            type: String,
            default: null,
        },
        name: {
            type: String,
            default: "",
        },
        color: {
            type: String,
            default: "",
        },
        size: {
            type: String,
            default: "md",
            validator: (value) => VALID_SIZES.includes(value),
        },
    },
    data() {
        return {
            failed: false,
        };
    },
    computed: {
        /**
         * Normalized size token guaranteed to match a CSS modifier.
         * @returns {"sm"|"md"|"lg"} Size name
         */
        normalizedSize() {
            return VALID_SIZES.includes(this.size) ? this.size : "md";
        },

        /**
         * Trimmed icon URL, or empty string when absent.
         * @returns {string} Trimmed URL string
         */
        trimmedUrl() {
            return typeof this.url === "string" ? this.url.trim() : "";
        },

        /**
         * Whether to render the image element instead of the fallback badge.
         * @returns {boolean} True when URL is present and has not errored
         */
        showImage() {
            return Boolean(this.trimmedUrl) && !this.failed;
        },

        /**
         * Single upper-case character displayed in the fallback badge.
         * @returns {string} Badge initial
         */
        initial() {
            return iconInitial(this.name);
        },

        /**
         * Badge tint color, falling back to a stable color derived from the name.
         * @returns {string} CSS color expression
         */
        resolvedColor() {
            return this.color || iconColor(this.name);
        },

        /**
         * Inline CSS custom property supplying the badge tint color.
         * @returns {object} Style binding object
         */
        wrapperStyle() {
            return {
                "--icon-color": this.resolvedColor,
            };
        },
    },
    watch: {
        /**
         * Reset the error state whenever the icon URL changes.
         * @returns {void}
         */
        url() {
            this.failed = false;
        },
    },
    methods: {
        /**
         * Fall back to the letter badge when the image fails to load.
         * @returns {void}
         */
        handleError() {
            this.failed = true;
        },
    },
};
</script>

<style scoped>
.ui-project-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
    box-sizing: border-box;
    border-radius: calc(var(--radius-control) / 2);
}

.ui-project-icon--sm {
    width: 16px;
    height: 16px;
    font-size: 0.625rem;
}

.ui-project-icon--md {
    width: 20px;
    height: 20px;
    font-size: var(--text-size-caption);
}

.ui-project-icon--lg {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-control);
    font-size: var(--text-size-body);
}

.ui-project-icon--image {
    background-color: var(--surface-hover);
}

.ui-project-icon__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
}

.ui-project-icon__badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    border: 1px solid var(--border-subtle);
    border-radius: inherit;
    background-color: color-mix(in srgb, var(--icon-color) 20%, var(--surface-raised));
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-weight: 600;
    line-height: 1;
    user-select: none;
}
</style>
