<template>
    <AppCard
        class="ui-incident"
        :class="`ui-incident--${modelValue.style}`"
        role="alert"
        data-testid="incident-edit"
    >
        <strong>{{ $t("Title") }}:</strong>
        <Editable
            :model-value="modelValue.title"
            tag="h4"
            :contenteditable="true"
            :noNL="true"
            class="ui-incident__heading"
            data-testid="incident-title"
            @update:model-value="updateField('title', $event)"
        />

        <strong>{{ $t("Content") }}:</strong>
        <Editable
            :model-value="modelValue.content"
            tag="div"
            :contenteditable="true"
            class="ui-incident__content"
            data-testid="incident-content-editable"
            @update:model-value="updateField('content', $event)"
        />
        <div class="ui-incident__help">
            {{ $t("markdownSupported") }}
        </div>

        <div class="ui-incident__actions">
            <AppButton variant="secondary" data-testid="post-incident-button" @click="$emit('post')">
                <template #icon>
                    <font-awesome-icon icon="bullhorn" />
                </template>
                {{ $t("Post") }}
            </AppButton>

            <AppButton variant="secondary" @click="$emit('cancel')">
                <template #icon>
                    <font-awesome-icon icon="times" />
                </template>
                {{ $t("Cancel") }}
            </AppButton>

            <AppDropdownMenu align="start">
                <template #trigger>
                    <span>
                        <AppButton variant="secondary">
                            {{ $t("Style") }}: {{ $t(modelValue.style) }}
                        </AppButton>
                    </span>
                </template>
                <AppMenuItem @select="updateField('style', 'info')">
                    {{ $t("info") }}
                </AppMenuItem>
                <AppMenuItem @select="updateField('style', 'warning')">
                    {{ $t("warning") }}
                </AppMenuItem>
                <AppMenuItem @select="updateField('style', 'danger')">
                    {{ $t("danger") }}
                </AppMenuItem>
                <AppMenuItem @select="updateField('style', 'primary')">
                    {{ $t("primary") }}
                </AppMenuItem>
                <AppMenuItem @select="updateField('style', 'light')">
                    {{ $t("light") }}
                </AppMenuItem>
                <AppMenuItem @select="updateField('style', 'dark')">
                    {{ $t("dark") }}
                </AppMenuItem>
            </AppDropdownMenu>
        </div>
    </AppCard>
</template>

<script>
export default {
    name: "IncidentEditForm",
    props: {
        modelValue: {
            type: Object,
            required: true,
        },
    },
    emits: ["update:modelValue", "post", "cancel"],
    methods: {
        updateField(field, value) {
            this.$emit("update:modelValue", {
                ...this.modelValue,
                [field]: value,
            });
        },
    },
};
</script>

<style scoped>
.ui-incident {
    margin-bottom: 1.5rem;
    border-left: 3px solid var(--border-strong);
}

.ui-incident--info,
.ui-incident--primary {
    border-left-color: var(--color-accent-500);
}

.ui-incident--warning {
    border-left-color: var(--color-pending);
}

.ui-incident--danger {
    border-left-color: var(--color-down);
}

.ui-incident--light,
.ui-incident--dark {
    border-left-color: var(--border-strong);
}

.ui-incident__heading {
    margin: 0.375rem 0 0.75rem;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-incident__content {
    color: var(--text-secondary);
}

.ui-incident__content[contenteditable="true"] {
    min-height: 60px;
}

.ui-incident__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    margin-top: 0.5rem;
}

.ui-incident__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.75rem;
}
</style>
