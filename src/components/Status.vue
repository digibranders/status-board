<template>
    <AppBadge :variant="variant" class="ui-status">{{ text }}</AppBadge>
</template>

<script>
export default {
    props: {
        /** Current status of monitor */
        status: {
            type: Number,
            default: 0,
        },
    },

    computed: {
        variant() {
            if (this.status === 0) {
                return "down";
            }

            if (this.status === 1) {
                return "up";
            }

            if (this.status === 2) {
                return "pending";
            }

            if (this.status === 3) {
                return "maintenance";
            }

            return "neutral";
        },

        text() {
            if (this.status === 0) {
                return this.$t("Down");
            }

            if (this.status === 1) {
                return this.$t("Up");
            }

            if (this.status === 2) {
                return this.$t("Pending");
            }

            if (this.status === 3) {
                return this.$t("statusMaintenance");
            }

            return this.$t("Unknown");
        },
    },
};
</script>

<style scoped>
.ui-status {
    min-width: 4rem;
    justify-content: center;
}
</style>
