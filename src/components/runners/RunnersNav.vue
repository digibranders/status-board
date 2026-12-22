<template>
    <nav class="ui-runners-nav" :aria-label="$t('Runners')">
        <router-link
            v-for="page in pages"
            :key="page.to"
            v-slot="{ href, navigate }"
            :to="page.to"
            custom
        >
            <a
                :href="href"
                class="ui-runners-nav__link"
                :class="{ 'ui-runners-nav__link--current': isCurrent(page.to) }"
                :aria-current="isCurrent(page.to) ? 'page' : null"
                @click="navigate"
            >{{ $t(page.label) }}</a>
        </router-link>
    </nav>
</template>

<script>
import { RUNNER_PAGES } from "../../util-runners";

export default {
    name: "RunnersNav",
    data() {
        return { pages: RUNNER_PAGES };
    },
    methods: {
        /**
         * Whether a sub-page is the one on screen. The overview matches its own path only.
         * @param {string} to Sub-page path
         * @returns {boolean} True for the current page
         */
        isCurrent(to) {
            const path = this.$route.path;
            return to === "/runners" ? path === to : path === to || path.startsWith(`${to}/`);
        },
    },
};
</script>

<style scoped>
.ui-runners-nav {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-runners-nav__link {
    margin-bottom: -1px;
    padding: var(--space-2) var(--space-3);
    border-bottom: 2px solid transparent;
    font-size: var(--text-size-body);
    font-weight: 500;
    color: var(--text-secondary);
    text-decoration: none;
    transition: color var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-runners-nav__link {
        transition: none;
    }
}

.ui-runners-nav__link:hover {
    color: var(--text-primary);
}

.ui-runners-nav__link--current {
    border-bottom-color: var(--color-accent-500);
    color: var(--text-primary);
}

.ui-runners-nav__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
    border-radius: var(--radius-control);
}
</style>
