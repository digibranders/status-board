<template>
    <div>
        <header class="ui-404__header">
            <router-link :to="$root.isMobile ? '/dashboard' : '/'" class="ui-404__brand">
                <object class="ui-404__brand-icon" width="40" height="40" data="/icon.svg" />
                <span class="ui-404__brand-title">Status Board</span>
            </router-link>
        </header>

        <transition name="ui-404-in" appear>
            <div class="ui-404">
                <div class="ui-404__ekg" aria-hidden="true">
                    <svg class="ui-404__ekg-track" viewBox="0 0 800 90" preserveAspectRatio="none">
                        <path
                            class="ui-404__ekg-path"
                            fill="none"
                            d="M0,45 L54,45 L61,20 L68,68 L75,34 L82,45 L128,45
                               L135,24 L142,63 L149,45 L190,45 L800,45
                               M400,45 L454,45 L461,20 L468,68 L475,34 L482,45 L528,45
                               L535,24 L542,63 L549,45 L590,45 L1200,45"
                        />
                    </svg>
                    <div class="ui-404__ekg-fade ui-404__ekg-fade--left" />
                    <div class="ui-404__ekg-fade ui-404__ekg-fade--right" />
                </div>

                <div class="ui-404__code-row">
                    <div class="ui-404__code">404</div>
                    <p class="ui-404__message">{{ $t("Page Not Found") }}</p>
                    <p class="ui-404__path" :title="attemptedPath">{{ $t("You tried to open") }}: {{ attemptedPath }}</p>
                </div>

                <div class="ui-404__guide">
                    <p class="ui-404__guide-heading">{{ $t("Most likely causes:") }}</p>
                    <ul>
                        <li>{{ $t("The resource is no longer available.") }}</li>
                        <li>{{ $t("There might be a typing error in the address.") }}</li>
                    </ul>
                </div>

                <div class="ui-404__actions">
                    <AppButton variant="secondary" @click="goBack">
                        <template #icon>
                            <font-awesome-icon icon="chevron-left" />
                        </template>
                        {{ $t("Go back") }}
                    </AppButton>
                    <router-link to="/dashboard">
                        <AppButton variant="primary">
                            {{ $t("Go to Dashboard") }}
                        </AppButton>
                    </router-link>
                </div>
            </div>
        </transition>
    </div>
</template>

<script>
export default {
    computed: {
        attemptedPath() {
            return this.$route.fullPath || "/";
        },
    },
    methods: {
        /**
         * Go back 1 in browser history
         * @returns {void}
         */
        goBack() {
            history.back();
        },
    },
};
</script>

<style scoped>
.ui-404__header {
    display: flex;
    justify-content: center;
    padding: 1rem 0;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-404__brand {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    text-decoration: none;
}

.ui-404__brand-icon {
    display: block;
}

.ui-404__brand-title {
    font-weight: 600;
    color: var(--text-primary);
}

.ui-404 {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
    padding: 3rem 1.25rem;
}

.ui-404-in-enter-active {
    transition: opacity 500ms cubic-bezier(0.16, 1, 0.3, 1), transform 500ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-404-in-enter-from {
    opacity: 0;
    transform: translateY(16px);
}

.ui-404__ekg {
    position: relative;
    width: 100%;
    max-width: 26rem;
    height: 4.5rem;
    overflow: hidden;
}

.ui-404__ekg-track {
    width: 200%;
    height: 100%;
    display: block;
    animation: ui-404-ekg-scroll 6s linear infinite;
}

.ui-404__ekg-path {
    stroke: var(--color-down);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--color-down) 55%, transparent));
}

@keyframes ui-404-ekg-scroll {
    from {
        transform: translateX(0);
    }

    to {
        transform: translateX(-50%);
    }
}

.ui-404__ekg-fade {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2.5rem;
    pointer-events: none;
}

.ui-404__ekg-fade--left {
    left: 0;
    background: linear-gradient(to right, var(--surface-base), transparent);
}

.ui-404__ekg-fade--right {
    right: 0;
    background: linear-gradient(to left, var(--surface-base), transparent);
}

.ui-404__code-row {
    text-align: center;
}

.ui-404__code {
    font-size: 3.5rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
}

.ui-404__message {
    margin-top: 0.375rem;
    font-size: 0.9375rem;
    color: var(--text-secondary);
}

.ui-404__path {
    margin-top: 0.625rem;
    font-size: 0.8125rem;
    font-family: var(--font-mono);
    color: var(--text-tertiary);
    max-width: 26rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-404__guide {
    max-width: 26rem;
    width: 100%;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-404__guide-heading {
    margin: 0 0 0.375rem;
    color: var(--text-tertiary);
}

.ui-404__guide ul {
    margin: 0;
    padding-left: 1.125rem;
}

.ui-404__actions {
    display: flex;
    gap: 0.625rem;
}

@media (prefers-reduced-motion: reduce) {
    .ui-404__ekg-track {
        animation: none;
    }
}
</style>
