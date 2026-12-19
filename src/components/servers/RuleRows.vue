<template>
    <div class="ui-rule-rows">
        <div v-if="label" class="ui-rule-rows__head">
            <span class="ui-rule-rows__label">{{ label }}</span>
            <span class="ui-rule-rows__mono ui-rule-rows__count">
                {{ modelValue.length }}/{{ maxRules }}
            </span>
        </div>

        <p v-if="modelValue.length === 0 && emptyHint" class="ui-rule-rows__hint">
            <font-awesome-icon icon="info-circle" aria-hidden="true" />
            <span>{{ emptyHint }}</span>
        </p>

        <div
            v-for="(rule, index) in modelValue"
            :key="`rule-${rule.uid}`"
            class="ui-rule-rows__row"
            :aria-label="$t('serverRuleRowLabel', { index: index + 1 })"
        >
            <AppSelect
                :model-value="rule.type"
                class="ui-rule-rows__type"
                :options="ruleTypeOptions"
                :aria-label="$t('Rule type')"
                @update:model-value="updateRule(index, 'type', $event)"
            />
            <AppInput
                :model-value="rule.pattern"
                class="ui-rule-rows__pattern"
                :placeholder="$t('serverRulePlaceholder')"
                :help="index === modelValue.length - 1 ? $t('serverRulePatternHelp') : ''"
                :aria-label="$t('Pattern')"
                autocomplete="off"
                @update:model-value="updateRule(index, 'pattern', $event)"
            />
            <AppButton
                class="ui-rule-rows__remove"
                variant="ghost"
                size="sm"
                icon-only
                :aria-label="$t('serverRemoveRuleLabel', { index: index + 1 })"
                @click="removeRule(index)"
            >
                <template #icon>
                    <font-awesome-icon icon="times" aria-hidden="true" />
                </template>
            </AppButton>
        </div>

        <div class="ui-rule-rows__add-row">
            <AppButton
                size="sm"
                variant="secondary"
                :disabled="modelValue.length >= maxRules"
                @click="addRule"
            >
                <template #icon>
                    <font-awesome-icon icon="plus" aria-hidden="true" />
                </template>
                {{ $t("Add rule") }}
            </AppButton>
            <span v-if="modelValue.length >= maxRules" class="ui-rule-rows__max-note">
                {{ $t("serverMaxRulesNote") }}
            </span>
        </div>

        <p v-if="showNoMatchNote" class="ui-rule-rows__note">
            <font-awesome-icon icon="info-circle" aria-hidden="true" />
            <span>{{ $t("serverNoMatchNote") }}</span>
        </p>
    </div>
</template>

<script>
import { describeRule } from "../../util-servers";

const DEFAULT_MAX_RULES = 20;
const RULE_TYPES = [ "unit", "container", "compose", "user", "command" ];

let nextRuleUid = 1;

/**
 * Create a local rule row with a stable key for Vue rendering.
 * @param {string} type Rule type
 * @param {string} pattern Rule pattern
 * @returns {{uid: number, type: string, pattern: string}} Local rule row
 */
export function makeRuleRow(type = "unit", pattern = "") {
    return {
        uid: nextRuleUid++,
        type: RULE_TYPES.includes(type) ? type : "unit",
        pattern: typeof pattern === "string" ? pattern : "",
    };
}

export default {
    name: "RuleRows",
    props: {
        modelValue: {
            type: Array,
            default: () => [],
        },
        maxRules: {
            type: Number,
            default: DEFAULT_MAX_RULES,
        },
        label: {
            type: String,
            default: "",
        },
        emptyHint: {
            type: String,
            default: "",
        },
        showNoMatchNote: {
            type: Boolean,
            default: false,
        },
    },
    emits: [ "update:modelValue" ],
    computed: {
        /**
         * Rule type dropdown options using the plain prefix labels from describeRule.
         * @returns {Array<{value: string, label: string}>} Select options
         */
        ruleTypeOptions() {
            return RULE_TYPES.map((type) => ({
                value: type,
                label: describeRule({ type, pattern: "" }).trim(),
            }));
        },
    },
    methods: {
        /**
         * Emit a new rule list with a single field updated at index.
         * @param {number} index Rule row index
         * @param {"type"|"pattern"} field Field name to update
         * @param {string} value Next field value
         * @returns {void}
         */
        updateRule(index, field, value) {
            const next = this.modelValue.map((rule, idx) => {
                if (idx !== index) {
                    return rule;
                }
                return {
                    ...rule,
                    [field]: value,
                };
            });
            this.$emit("update:modelValue", next);
        },

        /**
         * Emit a new rule list with a blank rule appended up to maxRules.
         * @returns {void}
         */
        addRule() {
            if (this.modelValue.length >= this.maxRules) {
                return;
            }
            this.$emit("update:modelValue", [
                ...this.modelValue,
                makeRuleRow("unit", ""),
            ]);
        },

        /**
         * Emit a new rule list with the row at index removed.
         * @param {number} index Rule row index
         * @returns {void}
         */
        removeRule(index) {
            const next = this.modelValue.slice();
            next.splice(index, 1);
            this.$emit("update:modelValue", next);
        },
    },
};
</script>

<style scoped>
.ui-rule-rows {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-rule-rows__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-rule-rows__label {
    margin: 0;
    font-size: var(--text-size-caption);
    font-weight: 600;
    color: var(--text-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.ui-rule-rows__count {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rule-rows__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rule-rows__row {
    display: grid;
    grid-template-columns: minmax(9.5rem, 11rem) minmax(0, 1fr) auto;
    gap: var(--space-2);
    align-items: start;
}

.ui-rule-rows__remove {
    margin-top: 0.125rem;
}

.ui-rule-rows__add-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-rule-rows__max-note {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rule-rows__hint,
.ui-rule-rows__note {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-tertiary);
}

@media (max-width: 720px) {
    .ui-rule-rows__row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .ui-rule-rows__type {
        grid-column: 1 / -1;
    }
}
</style>
