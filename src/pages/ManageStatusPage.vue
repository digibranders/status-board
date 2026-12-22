<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Status Pages')" :subtitle="$t('statusPagesSubtitle')">
                <template v-if="Object.keys($root.statusPageList).length > 0" #actions>
                    <AppButton variant="primary" to="/add-status-page">
                        <template #icon>
                            <font-awesome-icon icon="plus" />
                        </template>
                        {{ $t("New Status Page") }}
                    </AppButton>
                </template>
            </PageHeader>

            <AppCard>
                <template v-if="$root.statusPageListLoaded">
                    <EmptyState
                        v-if="Object.keys($root.statusPageList).length === 0"
                        icon="stream"
                        :title="$t('Publish your first status page')"
                        :description="$t('statusPagesEmptyText')"
                    >
                        <AppButton variant="primary" to="/add-status-page">
                            <template #icon>
                                <font-awesome-icon icon="plus" />
                            </template>
                            {{ $t("New Status Page") }}
                        </AppButton>
                    </EmptyState>

                    <!-- use <a> instead of <router-link>, because the heartbeat won't load. -->
                    <a
                        v-for="statusPage in $root.statusPageList"
                        :key="statusPage.slug"
                        :href="'/status/' + statusPage.slug"
                        class="ui-status-list__item"
                    >
                        <img :src="icon(statusPage.icon)" alt class="ui-status-list__logo" />
                        <div class="ui-status-list__info">
                            <div class="ui-status-list__item-title">{{ statusPage.title }}</div>
                            <div class="ui-status-list__slug">/status/{{ statusPage.slug }}</div>
                        </div>
                        <div v-if="$root.isAdmin" class="ui-status-list__actions" @click.stop.prevent>
                            <AppDropdownMenu align="end">
                                <template #trigger>
                                    <span>
                                        <AppButton variant="ghost" size="sm" :aria-label="$t('More actions')">
                                            <font-awesome-icon icon="ellipsis-h" />
                                        </AppButton>
                                    </span>
                                </template>
                                <AppMenuItem icon="edit" @select="editStatusPage(statusPage.slug)">
                                    {{ $t("Edit") }}
                                </AppMenuItem>
                                <AppMenuItem icon="trash" danger @select="deleteDialog(statusPage.slug)">
                                    {{ $t("Delete") }}
                                </AppMenuItem>
                            </AppDropdownMenu>
                        </div>
                    </a>
                </template>
                <div v-else class="ui-status-list__loading">
                    <Skeleton v-for="n in 3" :key="n" height="3rem" />
                </div>
            </AppCard>
        </div>
    </transition>
    <Confirm
        ref="confirmDelete"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="deleteStatusPage"
    >
        {{ $t("deleteStatusPageMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import { getResBaseURL } from "../util-frontend";

export default {
    components: {
        Confirm,
    },
    props: {
        calculatedHeight: {
            type: Number,
            default: 0,
        },
    },
    data() {
        return {
            selectedStatusSlug: "",
        };
    },
    computed: {},
    mounted() {},
    methods: {
        /**
         * Get the correct URL for the icon
         * @param {string} icon Path for icon
         * @returns {string} Correctly formatted path including port numbers
         */
        icon(icon) {
            if (icon === "/icon.svg") {
                return icon;
            } else {
                return getResBaseURL() + icon;
            }
        },
        /**
         * Open the status page in edit mode
         * @param {string} slug Status page slug
         * @returns {void}
         */
        editStatusPage(slug) {
            window.location.href = `/status/${slug}?edit`;
        },
        deleteDialog(slug) {
            this.$data.selectedStatusSlug = slug;
            this.$refs.confirmDelete.show();
        },
        deleteStatusPage() {
            this.$root.getSocket().emit("deleteStatusPage", this.$data.selectedStatusSlug, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("successDeleted"));
                    window.location.reload();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-status-list__loading {
    display: grid;
    gap: var(--space-3);
}

.ui-status-list__item {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    text-decoration: none;
    border-radius: var(--radius-control);
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    padding: 0.625rem;
}

.ui-status-list__item:hover {
    background-color: var(--surface-hover);
}

.ui-status-list__item:hover .ui-status-list__actions,
.ui-status-list__item:focus-within .ui-status-list__actions {
    opacity: 1;
}

.ui-status-list__logo {
    width: 2.25rem;
    height: 2.25rem;
    min-height: 1px;
    border-radius: var(--radius-control);
    object-fit: contain;
    flex-shrink: 0;
}

.ui-status-list__info {
    flex: 1 1 auto;
    min-width: 0;
}

.ui-status-list__item-title {
    font-weight: 600;
    font-size: 0.9375rem;
    color: var(--text-primary);
}

.ui-status-list__slug {
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-status-list__actions {
    opacity: 0.65;
    display: flex;
    align-items: center;
    transition: opacity 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
</style>
