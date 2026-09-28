<template>
    <div class="ui-condgroup" data-testid="condition-group">
        <AppSelect
            v-if="!isFirst"
            v-model="model.andOr"
            class="ui-condgroup__and-or"
            data-testid="condition-group-and-or"
            :options="[
                { value: 'and', label: $t('and') },
                { value: 'or', label: $t('or') },
            ]"
        />

        <div class="ui-condgroup__inner">
            <div class="ui-condgroup__conditions">
                <template v-for="(child, childIndex) in model.children" :key="childIndex">
                    <EditMonitorConditionGroup
                        v-if="child.type === 'group'"
                        v-model="model.children[childIndex]"
                        :is-first="childIndex === 0"
                        :get-new-group="getNewGroup"
                        :get-new-condition="getNewCondition"
                        :condition-variables="conditionVariables"
                        @remove="removeChild"
                    />
                    <EditMonitorCondition
                        v-else
                        v-model="model.children[childIndex]"
                        :is-first="childIndex === 0"
                        :is-last="childIndex === model.children.length - 1"
                        :is-in-group="true"
                        :condition-variables="conditionVariables"
                        @remove="removeChild"
                    />
                </template>
            </div>

            <div class="ui-condgroup__actions">
                <AppButton variant="secondary" type="button" data-testid="add-condition-button" @click="addCondition">
                    {{ $t("conditionAdd") }}
                </AppButton>
                <AppButton variant="secondary" type="button" data-testid="add-group-button" @click="addGroup">
                    {{ $t("conditionAddGroup") }}
                </AppButton>
                <AppButton
                    variant="danger"
                    icon-only
                    type="button"
                    :aria-label="$t('conditionDeleteGroup')"
                    data-testid="remove-condition-group"
                    @click="remove"
                >
                    <template #icon>
                        <font-awesome-icon icon="trash" />
                    </template>
                </AppButton>
            </div>
        </div>
    </div>
</template>

<script>
import EditMonitorCondition from "./EditMonitorCondition.vue";

export default {
    name: "EditMonitorConditionGroup",

    components: {
        EditMonitorCondition,
    },

    props: {
        /**
         * The condition group
         */
        modelValue: {
            type: Object,
            required: true,
        },

        /**
         * Whether this is the first condition
         */
        isFirst: {
            type: Boolean,
            required: true,
        },

        /**
         * Function to generate a new group model
         */
        getNewGroup: {
            type: Function,
            required: true,
        },

        /**
         * Function to generate a new condition model
         */
        getNewCondition: {
            type: Function,
            required: true,
        },

        /**
         * Variable choices
         */
        conditionVariables: {
            type: Array,
            required: true,
        },
    },

    emits: ["update:modelValue", "remove"],

    computed: {
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },

    methods: {
        addGroup() {
            const conditions = [...this.model.children];
            conditions.push(this.getNewGroup());
            this.model.children = conditions;
        },

        addCondition() {
            const conditions = [...this.model.children];
            conditions.push(this.getNewCondition());
            this.model.children = conditions;
        },

        remove() {
            this.$emit("remove", this.model);
        },

        removeChild(child) {
            const idx = this.model.children.indexOf(child);
            if (idx !== -1) {
                this.model.children.splice(idx, 1);
            }
        },
    },
};
</script>

<style scoped>
.ui-condgroup {
    margin-bottom: 0.75rem;
}

.ui-condgroup__and-or {
    width: auto;
    margin-bottom: 0.5rem;
}

.ui-condgroup__inner {
    background-color: var(--surface-hover);
    border-radius: var(--radius-control);
    padding: 1rem;
    margin-top: 0.5rem;
}

.ui-condgroup__conditions {
    container-type: inline-size;
}

.ui-condgroup__actions {
    display: grid;
    gap: 0.625rem;
    margin-top: 0.75rem;
}

.ui-condgroup__actions > :last-child {
    margin-left: auto;
    margin-top: 0.875rem;
}

@container (min-width: 400px) {
    .ui-condgroup__actions {
        display: flex;
        align-items: center;
    }

    .ui-condgroup__actions > :last-child {
        margin-left: auto;
        margin-top: 0;
    }
}
</style>
