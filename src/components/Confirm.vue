<template>
    <AppDialog v-model="isOpen" size="sm">
        <template #title>
            {{ title || $t("Confirm") }}
        </template>
        <slot />
        <template #footer>
            <AppButton variant="secondary" @click="no">
                {{ noText || $t("No") }}
            </AppButton>
            <AppButton :variant="isDanger ? 'danger' : 'primary'" @click="yes">
                {{ yesText || $t("Yes") }}
            </AppButton>
        </template>
    </AppDialog>
</template>

<script>
export default {
    props: {
        /** Style of button. Accepts the legacy Bootstrap-style values (e.g. "btn-danger") for backward compatibility */
        btnStyle: {
            type: String,
            default: "btn-primary",
        },
        /** Text to use as yes */
        yesText: {
            type: String,
            default: null,
        },
        /** Text to use as no */
        noText: {
            type: String,
            default: null,
        },
        /** Title to show on modal. Defaults to translated version of "Config" */
        title: {
            type: String,
            default: null,
        },
    },
    emits: [ "yes", "no" ],
    data: () => ({
        isOpen: false,
    }),
    computed: {
        isDanger() {
            return this.btnStyle?.includes("danger");
        },
    },
    methods: {
        /**
         * Show the confirm dialog
         * @returns {void}
         */
        show() {
            this.isOpen = true;
        },
        /**
         * @fires string "yes" Notify the parent when Yes is pressed
         * @returns {void}
         */
        yes() {
            this.isOpen = false;
            this.$emit("yes");
        },
        /**
         * @fires string "no" Notify the parent when No is pressed
         * @returns {void}
         */
        no() {
            this.isOpen = false;
            this.$emit("no");
        },
    },
};
</script>
