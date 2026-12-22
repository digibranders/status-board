<template>
    <div class="ui-cond" data-testid="condition">
        <AppButton
            v-if="!isInGroup || !isFirst || !isLast"
            variant="danger"
            icon-only
            class="ui-cond__remove"
            type="button"
            :aria-label="$t('conditionDelete')"
            data-testid="remove-condition"
            @click="remove"
        >
            <template #icon>
                <font-awesome-icon icon="trash" />
            </template>
        </AppButton>

        <AppSelect
            v-if="!isFirst"
            v-model="model.andOr"
            class="ui-cond__and-or"
            data-testid="condition-and-or"
            :options="[
                { value: 'and', label: $t('and') },
                { value: 'or', label: $t('or') },
            ]"
        />

        <AppSelect
            v-model="model.variable"
            data-testid="condition-variable"
            :options="conditionVariables.map((v) => ({ value: v.id, label: $t(v.id) }))"
        />

        <AppInput
            v-if="takesArgument"
            v-model="model.argument"
            type="text"
            :aria-label="$t(`conditionArgument_${model.variable}`)"
            :placeholder="$t(`conditionArgument_${model.variable}`)"
            data-testid="condition-argument"
            required
        />

        <AppSelect
            v-model="model.operator"
            data-testid="condition-operator"
            :options="getVariableOperators(model.variable).map((o) => ({ value: o.id, label: $t(o.caption) }))"
        />

        <AppInput
            v-model="model.value"
            type="text"
            :aria-label="$t('conditionValuePlaceholder')"
            data-testid="condition-value"
            required
        />
    </div>
</template>

<script>
export default {
    name: "EditMonitorCondition",

    props: {
        /**
         * The monitor condition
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
         * Whether this is the last condition
         */
        isLast: {
            type: Boolean,
            required: true,
        },

        /**
         * Whether this condition is in a group
         */
        isInGroup: {
            type: Boolean,
            required: false,
            default: false,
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

        /** @returns {boolean} True for a header or a JSON field, which needs a name */
        takesArgument() {
            return Boolean(this.conditionVariables.find((v) => v.id === this.model.variable)?.argument);
        },
    },

    watch: {
        "model.variable"(variable) {
            if (!this.takesArgument) {
                delete this.model.argument;
            }
            // Text and numbers have different operators
            const operators = this.getVariableOperators(variable);
            if (!operators.some((operator) => operator.id === this.model.operator)) {
                this.model.operator = operators[0]?.id;
            }
        },
    },

    methods: {
        remove() {
            this.$emit("remove", this.model);
        },

        getVariableOperators(variableId) {
            return this.conditionVariables.find((v) => v.id === variableId)?.operators ?? [];
        },
    },
};
</script>

<style scoped>
.ui-cond {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
}

.ui-cond__remove {
    justify-self: flex-end;
    margin-left: auto;
}

@container (min-width: 500px) {
    .ui-cond {
        flex-wrap: nowrap;
    }

    .ui-cond__remove {
        margin-left: 0.5rem;
        order: 100;
    }

    .ui-cond__and-or {
        width: auto;
        flex-shrink: 0;
    }
}
</style>
