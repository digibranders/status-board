<template>
    <transition name="slide-fade" appear>
        <div>
            <h1 class="ui-status-list__title">
                {{ $t("Status Pages") }}
            </h1>

            <router-link to="/add-status-page" class="ui-status-list__add-link">
                <AppButton variant="primary">
                    <template #icon>
                        <font-awesome-icon icon="plus" />
                    </template>
                    {{ $t("New Status Page") }}
                </AppButton>
            </router-link>

            <AppCard>
                <template v-if="$root.statusPageListLoaded">
                    <span
                        v-if="Object.keys($root.statusPageList).length === 0"
                        class="ui-status-list__empty"
                    >
                        {{ $t("No status pages") }}
                    </span>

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
                        <div class="ui-status-list__actions">
                            <AppButton
                                variant="danger"
                                size="sm"
                                class="ui-status-list__delete"
                                @click.stop.prevent="deleteDialog(statusPage.slug)"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="trash" />
                                </template>
                                {{ $t("Delete") }}
                            </AppButton>
                        </div>
                    </a>
                </template>
                <div v-else class="ui-status-list__loading">
                    <font-awesome-icon icon="spinner" size="2x" spin />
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
.ui-status-list__title {
    margin: 0 0 1rem;
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-status-list__add-link {
    display: inline-block;
    margin-bottom: 1rem;
    text-decoration: none;
}

.ui-status-list__empty {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem 0;
    color: var(--text-secondary);
}

.ui-status-list__loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem 0;
    color: var(--text-secondary);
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

.ui-status-list__item:hover .ui-status-list__actions {
    visibility: visible;
}

.ui-status-list__logo {
    width: 4.375rem;
    height: 4.375rem;
    min-height: 1px;
    border-radius: var(--radius-control);
}

.ui-status-list__info {
    flex: 1 1 auto;
}

.ui-status-list__item-title {
    font-weight: 600;
    font-size: 1.25rem;
    color: var(--text-primary);
}

.ui-status-list__slug {
    font-size: 0.875rem;
    color: var(--text-secondary);
}

.ui-status-list__actions {
    visibility: hidden;
    display: flex;
    align-items: center;
}

@media (max-width: 770px) {
    .ui-status-list__actions {
        visibility: visible;
    }

    .ui-status-list__delete :deep(.ui-btn__label) {
        display: none;
    }
}
</style>
