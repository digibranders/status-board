<template>
    <transition name="slide-fade" appear>
        <div class="ui-rmachines">
            <PageHeader :title="$t('Runners')">
                <template v-if="$root.canOpen('/runners/new')" #actions>
                    <AppButton variant="primary" to="/runners/new">
                        <template #icon><font-awesome-icon icon="plus" /></template>
                        {{ $t("Add runner") }}
                    </AppButton>
                </template>
            </PageHeader>

            <RunnersNav />

            <div v-if="loading" class="ui-rmachines__grid">
                <Skeleton v-for="n in 2" :key="`card-${n}`" height="15rem" />
            </div>

            <div v-else-if="error" class="ui-rmachines__error" role="alert">
                <span class="ui-rmachines__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <EmptyState
                v-else-if="machines.length === 0"
                icon="play"
                :title="$t('No runner machines yet')"
                :description="$t('noRunnersText')"
            >
                <AppButton v-if="$root.canOpen('/runners/new')" variant="primary" to="/runners/new">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add runner") }}
                </AppButton>
            </EmptyState>

            <div v-else class="ui-rmachines__grid">
                <ServerCard
                    v-for="server in machines"
                    :key="server.id"
                    :server="server"
                    :to="`/runners/machines/${server.id}`"
                />
            </div>
        </div>
    </transition>
</template>

<script>
import RunnersNav from "../components/runners/RunnersNav.vue";
import ServerCard from "../components/servers/ServerCard.vue";
import servers from "../mixins/servers";

const RELOAD_DEBOUNCE_MS = 500;

export default {
    name: "RunnerMachines",
    components: { RunnersNav, ServerCard },
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            loadedOnce: false,
            error: "",
            machines: [],
            reloadTimer: null,
        };
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.scheduleLoad);
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.scheduleLoad);
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        clearTimeout(this.reloadTimer);
    },
    methods: {
        /**
         * Fetch the runner machines.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep existing content visible while refreshing
         * @returns {Promise<void>} Resolves when the request settles
         */
        load({ silent = false } = {}) {
            if (!silent) {
                this.loading = true;
                this.error = "";
            }
            return this.callServers("getFleet", { kind: "runners" })
                .then((res) => {
                    this.machines = Array.isArray(res.servers) ? res.servers : [];
                    this.error = "";
                    this.loadedOnce = true;
                })
                .catch((err) => {
                    if (!silent || !this.loadedOnce) {
                        this.error = err?.message || this.$t("Failed to load runners");
                    }
                })
                .finally(() => {
                    this.loading = false;
                });
        },

        /**
         * Debounce background reloads after a push event.
         * @returns {void}
         */
        scheduleLoad() {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = setTimeout(() => {
                this.reloadTimer = null;
                this.load({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },
    },
};
</script>

<style scoped>
.ui-rmachines {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
}

.ui-rmachines :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-rmachines__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
    gap: var(--space-3);
}

.ui-rmachines__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid color-mix(in srgb, var(--color-down) 35%, transparent);
    border-radius: var(--radius-panel);
    background-color: color-mix(in srgb, var(--color-down) 8%, var(--surface-raised));
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
}

.ui-rmachines__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

@media (max-width: 640px) {
    .ui-rmachines__grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
