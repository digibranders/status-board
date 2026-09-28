<template>
    <div class="ui-action-group">
        <AppInput
            ref="input"
            v-model="model"
            class="ui-action-group__control"
            :type="type"
            :placeholder="placeholder"
            :disabled="!enabled"
        />
        <AppButton type="button" variant="secondary" icon-only :aria-label="actionAriaLabel" @click="action()">
            <template #icon>
                <font-awesome-icon :icon="icon" />
            </template>
        </AppButton>
    </div>
</template>

<script>
/**
 * Generic input field with a customizable action on the right.
 * Action is passed in as a function.
 */
export default {
    props: {
        /**
         * The value of the input field.
         */
        modelValue: {
            type: String,
            default: "",
        },
        /**
         * Whether the input field is enabled / disabled.
         */
        enabled: {
            type: Boolean,
            default: true,
        },
        /**
         * Placeholder text for the input field.
         */
        placeholder: {
            type: String,
            default: "",
        },
        /**
         * The icon displayed in the right button of the input field.
         * Accepts a Font Awesome icon string identifier.
         * @example "plus"
         */
        icon: {
            type: String,
            required: true,
        },
        /**
         * The input type of the input field.
         * @example "email"
         */
        type: {
            type: String,
            default: "text",
        },
        /**
         * The action to be performed when the button is clicked.
         * Action is passed in as a function.
         */
        action: {
            type: Function,
            default: () => {},
        },
        /**
         * The aria-label of the action button
         */
        actionAriaLabel: {
            type: String,
            required: true,
        },
    },
    emits: [ "update:modelValue" ],
    computed: {
        /**
         * Send value update to parent on change.
         */
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },
};
</script>

<style scoped>
.ui-action-group {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
}

.ui-action-group__control {
    flex: 1;
}
</style>
