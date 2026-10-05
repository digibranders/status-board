<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Maintenance')" :subtitle="$t('maintenanceSubtitle')">
                <template #actions>
                    <router-link to="/add-maintenance">
                        <AppButton variant="primary">
                            <template #icon>
                                <font-awesome-icon icon="plus" />
                            </template>
                            {{ $t("Schedule Maintenance") }}
                        </AppButton>
                    </router-link>
                </template>
            </PageHeader>

            <AppCard>
                <EmptyState
                    v-if="Object.keys(sortedMaintenanceList).length === 0"
                    icon="wrench"
                    :title="$t('No Maintenance')"
                    :description="$t('maintenanceEmptyText')"
                >
                    <router-link to="/add-maintenance">
                        <AppButton variant="primary">
                            <template #icon>
                                <font-awesome-icon icon="plus" />
                            </template>
                            {{ $t("Schedule Maintenance") }}
                        </AppButton>
                    </router-link>
                </EmptyState>

                <div v-for="(item, index) in sortedMaintenanceList" :key="index" class="ui-maintenance__item" :class="item.status">
                    <div class="ui-maintenance__left">
                        <div class="ui-maintenance__circle"></div>
                        <div class="ui-maintenance__info">
                            <div class="ui-maintenance__item-title">{{ item.title }}</div>
                            <AppBadge
                                :variant="
                                    {
                                        'under-maintenance': 'maintenance',
                                        scheduled: 'accent',
                                        inactive: 'down',
                                        ended: 'neutral',
                                        unknown: 'neutral',
                                    }[item.status] || 'neutral'
                                "
                                dot
                            >
                                {{ $t("maintenanceStatus-" + item.status) }}
                            </AppBadge>

                            <MaintenanceTime :maintenance="item" />
                        </div>
                    </div>

                    <div class="ui-maintenance__buttons">
                        <AppButton
                            v-if="item.active"
                            variant="secondary"
                            size="sm"
                            :aria-label="$t('ariaPauseMaintenance')"
                            @click="pauseDialog(item.id)"
                        >
                            <template #icon>
                                <font-awesome-icon icon="pause" />
                            </template>
                            {{ $t("Pause") }}
                        </AppButton>

                        <AppButton
                            v-if="!item.active"
                            variant="primary"
                            size="sm"
                            :aria-label="$t('ariaResumeMaintenance')"
                            @click="resumeMaintenance(item.id)"
                        >
                            <template #icon>
                                <font-awesome-icon icon="play" />
                            </template>
                            {{ $t("Resume") }}
                        </AppButton>

                        <router-link :to="'/maintenance/clone/' + item.id" :aria-label="$t('ariaCloneMaintenance')">
                            <AppButton variant="secondary" size="sm">
                                <template #icon>
                                    <font-awesome-icon icon="clone" />
                                </template>
                                {{ $t("Clone") }}
                            </AppButton>
                        </router-link>

                        <router-link :to="'/maintenance/edit/' + item.id" :aria-label="$t('ariaEditMaintenance')">
                            <AppButton variant="secondary" size="sm">
                                <template #icon>
                                    <font-awesome-icon icon="edit" />
                                </template>
                                {{ $t("Edit") }}
                            </AppButton>
                        </router-link>

                        <AppButton
                            variant="danger"
                            size="sm"
                            :aria-label="$t('ariaDeleteMaintenance')"
                            @click="deleteDialog(item.id)"
                        >
                            <template #icon>
                                <font-awesome-icon icon="trash" />
                            </template>
                            {{ $t("Delete") }}
                        </AppButton>
                    </div>
                </div>
            </AppCard>

            <div class="ui-maintenance__learn-more">
                <a href="https://github.com/digibranders/status-board/blob/main/docs/maintenance.md" target="_blank">
                    {{ $t("Learn More") }}
                </a>
            </div>

            <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="pauseMaintenance">
                {{ $t("pauseMaintenanceMsg") }}
            </Confirm>

            <Confirm
                ref="confirmDelete"
                btn-style="btn-danger"
                :yes-text="$t('Yes')"
                :no-text="$t('No')"
                @yes="deleteMaintenance"
            >
                {{ $t("deleteMaintenanceMsg") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import { getResBaseURL } from "../util-frontend";
import Confirm from "../components/Confirm.vue";
import MaintenanceTime from "../components/MaintenanceTime.vue";

export default {
    components: {
        MaintenanceTime,
        Confirm,
    },
    data() {
        return {
            selectedMaintenanceID: undefined,
            statusOrderList: {
                "under-maintenance": 1000,
                scheduled: 900,
                inactive: 800,
                ended: 700,
                unknown: 0,
            },
        };
    },
    computed: {
        sortedMaintenanceList() {
            let result = Object.values(this.$root.maintenanceList);

            result.sort((m1, m2) => {
                if (this.statusOrderList[m1.status] === this.statusOrderList[m2.status]) {
                    return m1.title.localeCompare(m2.title);
                } else {
                    return this.statusOrderList[m1.status] < this.statusOrderList[m2.status];
                }
            });

            return result;
        },
    },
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
         * Show delete confirmation
         * @param {number} maintenanceID ID of maintenance to show delete
         * confirmation for.
         * @returns {void}
         */
        deleteDialog(maintenanceID) {
            this.selectedMaintenanceID = maintenanceID;
            this.$refs.confirmDelete.show();
        },

        /**
         * Delete maintenance after showing confirmation dialog
         * @returns {void}
         */
        deleteMaintenance() {
            this.$root.deleteMaintenance(this.selectedMaintenanceID, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.$router.push("/maintenance");
                }
            });
        },

        /**
         * Show dialog to confirm pause
         * @param {number} maintenanceID ID of maintenance to confirm
         * pause.
         * @returns {void}
         */
        pauseDialog(maintenanceID) {
            this.selectedMaintenanceID = maintenanceID;
            this.$refs.confirmPause.show();
        },

        /**
         * Pause maintenance
         * @returns {void}
         */
        pauseMaintenance() {
            this.$root.getSocket().emit("pauseMaintenance", this.selectedMaintenanceID, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Resume maintenance
         * @param {number} id ID of maintenance to resume
         * @returns {void}
         */
        resumeMaintenance(id) {
            this.$root.getSocket().emit("resumeMaintenance", id, (res) => {
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style scoped>
.ui-maintenance__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.625rem;
    border-radius: var(--radius-control);
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    padding: 0.625rem;
    min-height: 5.625rem;
    margin-bottom: 0.3125rem;
}

.ui-maintenance__item:hover {
    background-color: var(--surface-hover);
}

.ui-maintenance__item.under-maintenance {
    background-color: color-mix(in srgb, var(--color-maintenance) 16%, transparent);
}

.ui-maintenance__item.under-maintenance:hover {
    background-color: color-mix(in srgb, var(--color-maintenance) 28%, transparent);
}

.ui-maintenance__item.under-maintenance .ui-maintenance__circle {
    background-color: var(--color-maintenance);
}

.ui-maintenance__item.scheduled .ui-maintenance__circle {
    background-color: var(--color-accent-500);
}

.ui-maintenance__item.inactive .ui-maintenance__circle {
    background-color: var(--color-down);
}

.ui-maintenance__item.ended .ui-maintenance__left {
    opacity: 0.5;
}

.ui-maintenance__item.ended .ui-maintenance__circle,
.ui-maintenance__item.unknown .ui-maintenance__circle {
    background-color: var(--text-tertiary);
}

.ui-maintenance__left {
    display: flex;
    gap: 0.75rem;
    align-items: center;
}

.ui-maintenance__circle {
    width: 1.5625rem;
    height: 1.5625rem;
    border-radius: 999px;
    flex-shrink: 0;
}

.ui-maintenance__item-title {
    font-weight: 600;
    font-size: 1.25rem;
    color: var(--text-primary);
    margin-bottom: 0.25rem;
}

.ui-maintenance__buttons {
    display: flex;
    gap: 0.5rem;
    flex-direction: row-reverse;
    flex-wrap: wrap;
}

.ui-maintenance__learn-more {
    text-align: center;
    margin-top: 0.75rem;
    font-size: 0.8125rem;
}

@media (max-width: 550px) {
    .ui-maintenance__item {
        flex-direction: column;
        align-items: flex-start;
        margin-bottom: 1.25rem;
    }

    .ui-maintenance__buttons {
        width: 100%;
        margin-top: 0.75rem;
    }
}
</style>
