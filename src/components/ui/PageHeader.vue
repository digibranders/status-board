<template>
    <header class="ui-page-header">
        <nav v-if="$slots.breadcrumb" class="ui-page-header__crumbs" aria-label="Breadcrumb">
            <slot name="breadcrumb" />
        </nav>
        <div class="ui-page-header__row">
            <div class="ui-page-header__main">
                <h1 class="ui-page-header__title">
                    <slot name="leading" />
                    <span class="ui-page-header__text"><slot>{{ title }}</slot></span>
                </h1>
                <p v-if="$slots.meta || subtitle" class="ui-page-header__meta">
                    <slot name="meta">{{ subtitle }}</slot>
                </p>
            </div>
            <div v-if="$slots.actions" class="ui-page-header__actions">
                <slot name="actions" />
            </div>
        </div>
    </header>
</template>

<script>
export default {
    name: "PageHeader",
    props: {
        title: {
            type: String,
            default: "",
        },
        subtitle: {
            type: String,
            default: "",
        },
    },
};
</script>

<style scoped>
.ui-page-header {
    margin-bottom: var(--space-5);
}

.ui-page-header__crumbs {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-page-header__crumbs :deep(a) {
    color: var(--text-secondary);
    text-decoration: none;
}

.ui-page-header__crumbs :deep(a:hover) {
    color: var(--text-primary);
}

.ui-page-header__row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
}

.ui-page-header__main {
    min-width: 0;
    flex: 1 1 18rem;
}

.ui-page-header__title {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    margin: 0;
    font-size: var(--text-size-page);
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.25;
    color: var(--text-primary);
}

.ui-page-header__text {
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-page-header__meta {
    margin: var(--space-1) 0 0;
    font-size: var(--text-size-body);
    color: var(--text-secondary);
}

.ui-page-header__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}
</style>
