<template>
    <div class="ui-vendor">
        <AppSelect
            :model-value="modelValue.vendor || null"
            :label="$t('vendorService')"
            :placeholder="$t('vendorChoose')"
            :options="vendorOptions"
            @update:model-value="pick"
        />
        <AppInput
            v-if="modelValue.vendor === 'custom'"
            :model-value="url"
            type="url"
            :label="$t('vendorUrl')"
            :help="$t('vendorUrlHelp')"
            placeholder="https://status.example.com"
            required
            @update:model-value="$emit('update:url', $event)"
            @change="load"
        />

        <Skeleton v-if="loading" height="6rem" />
        <p v-else-if="error" class="ui-vendor__error" role="alert">
            {{ error }}
            <AppButton variant="secondary" size="sm" @click="load">{{ $t("Try again") }}</AppButton>
        </p>
        <fieldset v-else-if="components.length > 0" class="ui-vendor__parts">
            <legend class="ui-vendor__legend">{{ $t("vendorParts") }}</legend>
            <p class="ui-vendor__help">{{ $t("vendorPartsHelp") }}</p>
            <AppInput v-if="components.length > 12" v-model="search" type="search" :label="$t('Search')" />
            <div class="ui-vendor__list">
                <AppCheckbox
                    v-for="component in shown"
                    :key="component.id"
                    :model-value="chosen.includes(component.id)"
                    @update:model-value="toggle(component.id, $event)"
                >
                    {{ component.name }}
                </AppCheckbox>
            </div>
        </fieldset>

        <AppCheckbox :model-value="Boolean(modelValue.degraded)" @update:model-value="change({ degraded: $event })">
            {{ $t("vendorDegraded") }}
        </AppCheckbox>
    </div>
</template>

<script>
export default {
    props: {
        /** Options of the monitor, see server/monitors/options.js */
        modelValue: { type: Object, required: true },
        /** Address of the status page, for a service that is not in the list */
        url: { type: String, default: "" },
    },
    emits: ["update:modelValue", "update:url", "named"],
    data() {
        return { vendors: [], components: [], loading: false, error: "", search: "" };
    },
    computed: {
        vendorOptions() {
            return [
                ...this.vendors.map(({ id, name }) => ({ value: id, label: name })),
                { value: "custom", label: this.$t("vendorCustom") },
            ];
        },
        chosen() {
            return this.modelValue.components ?? [];
        },
        shown() {
            const needle = this.search.trim().toLowerCase();
            // The chosen ones stay in sight while searching
            return this.components.filter(
                ({ id, name }) => this.chosen.includes(id) || name.toLowerCase().includes(needle)
            );
        },
    },
    mounted() {
        this.$root.getSocket().emit("getVendors", (res) => {
            this.vendors = res.ok ? res.vendors : [];
        });
        this.load();
    },
    methods: {
        change(fields) {
            this.$emit("update:modelValue", { ...this.modelValue, ...fields });
        },
        toggle(id, on) {
            this.change({ components: on ? [...this.chosen, id] : this.chosen.filter((other) => other !== id) });
        },
        async pick(vendor) {
            this.change({ vendor, components: [] });
            this.$emit("update:url", "");
            this.$emit("named", this.vendors.find(({ id }) => id === vendor)?.name ?? "");
            this.components = [];
            await this.$nextTick();
            this.load();
        },
        load() {
            const { vendor } = this.modelValue;
            this.error = "";
            if (!vendor || (vendor === "custom" && !this.url)) {
                return;
            }
            this.loading = true;
            this.$root.getSocket().emit("getVendorComponents", vendor, this.url, (res) => {
                // Another service may have been picked meanwhile
                if (vendor !== this.modelValue.vendor) {
                    return;
                }
                this.loading = false;
                this.components = res.ok ? res.components : [];
                this.error = res.ok ? "" : res.msg;
            });
        },
    },
};
</script>

<style scoped>
.ui-vendor {
    display: grid;
    gap: var(--space-4);
    margin-block: var(--space-4);
}

.ui-vendor__parts {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
}

.ui-vendor__legend {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-vendor__help {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-vendor__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr));
    gap: var(--space-2) var(--space-4);
    max-height: 18rem;
    overflow-y: auto;
}

.ui-vendor__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    color: var(--text-primary);
}
</style>
