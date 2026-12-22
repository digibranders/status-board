<template>
    <div class="ui-incident-history" data-testid="incident-group">
        <div v-if="loading && incidents.length === 0" class="ui-incident-history__loading">
            <font-awesome-icon icon="spinner" class="ui-incident-history__spinner" />
            <span class="ui-incident-history__sr-only">{{ $t("Loading...") }}</span>
        </div>

        <div v-else-if="incidents.length === 0" class="ui-incident-history__empty">
            {{ $t("No incidents recorded") }}
        </div>

        <div v-else class="ui-incident-history__list">
            <div
                v-for="incident in incidents"
                :key="incident.id"
                class="ui-incident-history__item"
                :class="{ 'ui-incident-history__item--resolved': !incident.active }"
            >
                <div class="ui-incident-history__indicator" :class="`ui-incident-history__indicator--${incident.style}`"></div>
                <div class="ui-incident-history__body">
                    <div class="ui-incident-history__header">
                        <h5 class="ui-incident-history__title">
                            {{ incident.title }}
                        </h5>
                        <div v-if="editMode" class="ui-incident-history__actions">
                            <AppButton
                                v-if="incident.active"
                                variant="primary"
                                size="sm"
                                icon-only
                                :title="$t('Resolve')"
                                @click="$emit('resolve-incident', incident)"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="check" />
                                </template>
                            </AppButton>
                            <AppButton
                                variant="secondary"
                                size="sm"
                                icon-only
                                :title="$t('Edit')"
                                @click="$emit('edit-incident', incident)"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="edit" />
                                </template>
                            </AppButton>
                            <AppButton
                                variant="danger"
                                size="sm"
                                icon-only
                                :title="$t('Delete')"
                                @click="$emit('delete-incident', incident)"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="trash" />
                                </template>
                            </AppButton>
                        </div>
                    </div>
                    <!-- eslint-disable-next-line vue/no-v-html-->
                    <div class="ui-incident-history__content" v-html="getIncidentHTML(incident.content)"></div>
                    <StatusUpdates :updates="incident.updates" />
                    <div class="ui-incident-history__meta">
                        <div>{{ $t("createdAt", { date: datetime(incident.createdDate) }) }}</div>
                        <div v-if="incident.lastUpdatedDate">
                            {{ $t("lastUpdatedAt", { date: datetime(incident.lastUpdatedDate) }) }}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { marked } from "marked";
import DOMPurify from "dompurify";
import datetimeMixin from "../mixins/datetime";
import StatusUpdates from "./StatusUpdates.vue";

export default {
    name: "IncidentHistory",
    components: { StatusUpdates },
    mixins: [datetimeMixin],
    props: {
        incidents: {
            type: Array,
            default: () => [],
        },
        editMode: {
            type: Boolean,
            default: false,
        },
        loading: {
            type: Boolean,
            default: false,
        },
    },
    emits: ["edit-incident", "delete-incident", "resolve-incident"],
    methods: {
        /**
         * Get sanitized HTML for incident content
         * @param {string} content - Markdown content
         * @returns {string} Sanitized HTML
         */
        getIncidentHTML(content) {
            if (content != null) {
                return DOMPurify.sanitize(marked(content));
            }
            return "";
        },
    },
};
</script>

<style scoped>
.ui-incident-history {
    padding: 10px;
}

.ui-incident-history__loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    padding: 1.5rem 0;
    color: var(--color-accent-400);
}

.ui-incident-history__spinner {
    font-size: 1.5rem;
    animation: ui-incident-history-spin 0.8s linear infinite;
}

.ui-incident-history__sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

.ui-incident-history__empty {
    text-align: center;
    padding: 1.5rem 0;
    color: var(--text-tertiary);
}

.ui-incident-history__item {
    display: flex;
    padding: 13px 15px 10px 15px;
    border-radius: 10px;
    transition: background-color 150ms ease-in-out;
}

.ui-incident-history__item:hover {
    background-color: var(--surface-hover);
}

.ui-incident-history__item--resolved {
    opacity: 0.7;
}

.ui-incident-history__indicator {
    width: 6px;
    min-height: 100%;
    border-radius: 3px;
    flex-shrink: 0;
    margin-right: 12px;
    background-color: var(--border-strong);
}

.ui-incident-history__indicator--info,
.ui-incident-history__indicator--primary {
    background-color: var(--color-accent-500);
}

.ui-incident-history__indicator--warning {
    background-color: var(--color-pending);
}

.ui-incident-history__indicator--danger {
    background-color: var(--color-down);
}

.ui-incident-history__body {
    flex: 1;
    min-width: 0;
}

.ui-incident-history__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
}

.ui-incident-history__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-incident-history__actions {
    display: flex;
    gap: 0.25rem;
    flex-shrink: 0;
}

.ui-incident-history__content {
    margin-top: 0.25rem;
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-incident-history__meta {
    font-size: 12px;
    color: var(--text-tertiary);
    margin-top: 0.5rem;
}

@keyframes ui-incident-history-spin {
    to { transform: rotate(360deg); }
}
</style>
