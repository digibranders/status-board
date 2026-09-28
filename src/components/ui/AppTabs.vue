<template>
    <TabsRoot :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
        <TabsList class="ui-tabs__list">
            <TabsTrigger v-for="tab in tabs" :key="tab.value" :value="tab.value" class="ui-tabs__trigger">
                <font-awesome-icon v-if="tab.icon" :icon="tab.icon" />
                {{ tab.label }}
            </TabsTrigger>
        </TabsList>
        <div class="ui-tabs__panels">
            <slot />
        </div>
    </TabsRoot>
</template>

<script>
import { TabsRoot, TabsList, TabsTrigger } from "reka-ui";

export default {
    name: "AppTabs",
    components: { TabsRoot, TabsList, TabsTrigger },
    props: {
        modelValue: String,
        tabs: {
            type: Array,
            default: () => [],
        },
    },
    emits: [ "update:modelValue" ],
};
</script>

<style scoped>
.ui-tabs__list {
    display: flex;
    gap: 0.25rem;
    border-bottom: 1px solid var(--border-subtle);
    overflow-x: auto;
}

.ui-tabs__trigger {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.625rem 0.875rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-tabs__trigger:hover {
    color: var(--text-primary);
}

.ui-tabs__trigger[data-state="active"] {
    color: var(--color-accent-400);
    border-bottom-color: var(--color-accent-500);
}

.ui-tabs__panels {
    padding-top: 1.25rem;
}
</style>
