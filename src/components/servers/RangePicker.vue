<template>
    <div class="ui-range-picker">
        <SegmentedControl
            :modelValue="modelValue"
            :options="options"
            :label="$t('Time range')"
            @update:model-value="$emit('update:modelValue', $event)"
        />
    </div>
</template>

<script>
const RANGES = [ "1h", "6h", "24h", "7d", "30d", "1y" ];

export default {
    name: "RangePicker",
    props: {
        modelValue: {
            type: String,
            default: "24h",
            validator: (value) => RANGES.includes(value),
        },
    },
    emits: [ "update:modelValue" ],
    data() {
        return {
            options: RANGES,
        };
    },
};
</script>

<style scoped>
.ui-range-picker {
    display: inline-flex;
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
}

.ui-range-picker :deep(.ui-seg) {
    flex-wrap: nowrap;
}

.ui-range-picker :deep(.ui-seg__item) {
    flex-shrink: 0;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}
</style>
