<template>
    <div class="ui-proxies">
        <!-- Proxies -->
        <div class="ui-proxies__section">
            <EmptyState
                v-if="$root.proxyList.length === 0"
                icon="cog"
                :title="$t('Not available, please setup.')"
                :description="$t('proxyDescription')"
            >
                <AppButton variant="primary" type="button" @click="$refs.proxyDialog.show()">
                    {{ $t("Setup Proxy") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <p>
                    {{ $t("proxyDescription") }}
                </p>

                <AppCard class="ui-proxies__list">
                    <div v-for="(proxy, index) in $root.proxyList" :key="index" class="ui-proxies__row">
                        <div class="ui-proxies__row-header">
                            {{ proxy.host }}:{{ proxy.port }} ({{ proxy.protocol }})
                            <AppBadge v-if="proxy.default === true" variant="accent" class="ui-proxies__default-badge">{{ $t("Default") }}</AppBadge>
                        </div>
                        <div class="ui-proxies__row-actions">
                            <a href="#" @click.prevent="$refs.proxyDialog.show(proxy.id)">{{ $t("Edit") }}</a>
                            <span class="ui-proxies__divider">|</span>
                            <a href="#" @click.prevent="$refs.proxyDialog.showClone(proxy.id)">{{ $t("Clone") }}</a>
                        </div>
                    </div>
                </AppCard>

                <AppButton variant="primary" type="button" @click="$refs.proxyDialog.show()">
                    {{ $t("Setup Proxy") }}
                </AppButton>
            </template>
        </div>

        <ProxyDialog ref="proxyDialog" />
    </div>
</template>

<script>
import ProxyDialog from "../../components/ProxyDialog.vue";

export default {
    components: {
        ProxyDialog,
    },
};
</script>

<style scoped>
.ui-proxies__list {
    margin-bottom: 1rem;
}

.ui-proxies__list :deep(.ui-card__body) {
    padding: 0;
}

.ui-proxies__row {
    padding: 0.75rem 1.25rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-proxies__row:last-child {
    border-bottom: none;
}

.ui-proxies__row-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.ui-proxies__default-badge {
    margin-left: 0.25rem;
}

.ui-proxies__row-actions {
    margin-top: 0.25rem;
    font-size: 0.8125rem;
}

.ui-proxies__row-actions a {
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-proxies__row-actions a:hover {
    text-decoration: underline;
}

.ui-proxies__divider {
    color: var(--text-tertiary);
    margin: 0 0.375rem;
}
</style>
