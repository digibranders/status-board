<template>
    <div class="ui-auth">
        <div class="ui-auth__brand">
            <div class="ui-auth__brand-glow" />
            <div class="ui-auth__brand-content">
                <div class="ui-auth__logo">
                    <img width="34" height="34" src="/icon.svg" alt="" />
                    <span>{{ $t("Status Board") }}</span>
                </div>

                <div class="ui-auth__copy">
                    <h1>{{ headline }}</h1>
                    <p>{{ subheadline }}</p>
                </div>

                <div class="ui-auth__preview">
                    <div class="ui-auth__preview-row">
                        <span class="ui-auth__dot ui-auth__dot--up" />
                        <span class="ui-auth__preview-name">example.com</span>
                        <span class="ui-auth__preview-badge ui-auth__preview-badge--up">Up</span>
                    </div>
                    <div class="ui-auth__preview-row">
                        <span class="ui-auth__dot ui-auth__dot--up" />
                        <span class="ui-auth__preview-name">api.example.com</span>
                        <span class="ui-auth__preview-badge ui-auth__preview-badge--up">Up</span>
                    </div>
                    <div class="ui-auth__preview-row">
                        <span class="ui-auth__dot ui-auth__dot--pending" />
                        <span class="ui-auth__preview-name">checkout-service</span>
                        <span class="ui-auth__preview-badge ui-auth__preview-badge--pending">Pending</span>
                    </div>
                    <div class="ui-auth__preview-bars">
                        <span v-for="n in 24" :key="n" class="ui-auth__bar" :class="{ 'ui-auth__bar--dim': n === 19 }" />
                    </div>
                </div>

                <div class="ui-auth__stats">
                    <div>
                        <strong>20+</strong>
                        <span>{{ $t("Monitor types") }}</span>
                    </div>
                    <div>
                        <strong>100+</strong>
                        <span>{{ $t("Notification services") }}</span>
                    </div>
                    <div>
                        <strong>20 s</strong>
                        <span>{{ $t("Shortest check interval") }}</span>
                    </div>
                </div>
            </div>
        </div>

        <div class="ui-auth__panel">
            <div class="ui-auth__panel-inner" :class="{ 'ui-auth__panel-inner--wide': wide }">
                <slot />
            </div>
        </div>
    </div>
</template>

<script>
export default {
    name: "AuthSplitLayout",
    props: {
        headline: {
            type: String,
            default: "",
        },
        subheadline: {
            type: String,
            default: "",
        },
        wide: {
            type: Boolean,
            default: false,
        },
    },
};
</script>

<style scoped>
.ui-auth {
    display: flex;
    min-height: 100dvh;
    background-color: var(--surface-base);
}

.ui-auth__brand {
    position: relative;
    display: none;
    flex: 1 1 46%;
    max-width: 34rem;
    overflow: hidden;
    background: linear-gradient(160deg, #0b0f1a 0%, #0a0d16 55%, #090b12 100%);
    padding: 3rem;
}

.ui-auth__brand-glow {
    position: absolute;
    top: -12rem;
    right: -10rem;
    width: 28rem;
    height: 28rem;
    border-radius: 999px;
    background: radial-gradient(circle, color-mix(in srgb, var(--color-accent-500) 35%, transparent) 0%, transparent 70%);
    pointer-events: none;
}

.ui-auth__brand-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    height: 100%;
    color: #eceef1;
}

.ui-auth__logo {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    font-weight: 600;
    font-size: 1rem;
}

.ui-auth__copy {
    margin-top: 3rem;
    max-width: 22rem;
}

.ui-auth__copy h1 {
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.01em;
    margin: 0 0 0.75rem;
}

.ui-auth__copy p {
    font-size: 0.9375rem;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.6);
    margin: 0;
}

.ui-auth__preview {
    margin-top: 2.5rem;
    background-color: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: var(--radius-panel);
    padding: 1rem;
    max-width: 22rem;
}

.ui-auth__preview-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0;
}

.ui-auth__dot {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 999px;
    flex-shrink: 0;
}

.ui-auth__dot--up {
    background-color: var(--color-up);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-up) 20%, transparent);
}

.ui-auth__dot--pending {
    background-color: var(--color-pending);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-pending) 20%, transparent);
}

.ui-auth__preview-name {
    flex: 1;
    font-size: 0.8125rem;
    color: rgba(255, 255, 255, 0.85);
    font-family: var(--font-mono);
}

.ui-auth__preview-badge {
    font-size: 0.6875rem;
    font-weight: 500;
    padding: 0.125rem 0.5rem;
    border-radius: var(--radius-pill);
}

.ui-auth__preview-badge--up {
    background-color: color-mix(in srgb, var(--color-up) 18%, transparent);
    color: var(--color-up);
}

.ui-auth__preview-badge--pending {
    background-color: color-mix(in srgb, var(--color-pending) 20%, transparent);
    color: var(--color-pending);
}

.ui-auth__preview-bars {
    display: flex;
    gap: 0.1875rem;
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.ui-auth__bar {
    flex: 1;
    height: 1.25rem;
    border-radius: 2px;
    background-color: var(--color-up);
    opacity: 0.85;
}

.ui-auth__bar--dim {
    background-color: var(--color-down);
}

.ui-auth__stats {
    margin-top: auto;
    padding-top: 2rem;
    display: flex;
    gap: 2rem;
}

.ui-auth__stats div {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.ui-auth__stats strong {
    font-size: 1.25rem;
    font-weight: 600;
    font-family: var(--font-mono);
}

.ui-auth__stats span {
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.5);
}

.ui-auth__panel {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem;
}

.ui-auth__panel-inner {
    width: 100%;
    max-width: 23rem;
}

.ui-auth__panel-inner--wide {
    max-width: 32rem;
}

@media (min-width: 900px) {
    .ui-auth__brand {
        display: flex;
    }
}
</style>
