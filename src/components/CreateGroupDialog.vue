<template>
    <AppDialog v-model="isOpen" size="sm">
        <template #title>
            {{ $t("New Group") }}
        </template>
        <form @submit.prevent="confirm">
            <AppInput id="draftGroupName" v-model="groupName" type="text" :label="$t('Group Name')" />
        </form>
        <template #footer>
            <AppButton variant="secondary" @click="isOpen = false">
                {{ $t("Cancel") }}
            </AppButton>
            <AppButton
                variant="primary"
                :disabled="groupName == '' || groupName == null"
                @click="confirm"
            >
                {{ $t("Confirm") }}
            </AppButton>
        </template>
    </AppDialog>
</template>

<script>
export default {
    props: {},
    emits: ["added"],
    data: () => ({
        isOpen: false,
        groupName: null,
    }),
    beforeUnmount() {
        this.cleanupModal();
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
         * Dialog confirmed
         * @returns {void}
         */
        confirm() {
            this.$emit("added", this.groupName);
            this.isOpen = false;
        },
        /**
         * Clean up modal and restore scroll behavior
         * @returns {void}
         */
        cleanupModal() {
            try {
                this.isOpen = false;
            } catch (e) {
                console.warn("Modal hide failed:", e);
            }
        },
    },
};
</script>
