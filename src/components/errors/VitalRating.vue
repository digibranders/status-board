<template>
    <AppBadge v-if="rating" :variant="look.variant">
        <font-awesome-icon :icon="look.icon" aria-hidden="true" />
        {{ $t(`vitalRating-${rating}`) }}
    </AppBadge>
</template>

<script>
const LOOKS = {
    good: { variant: "up", icon: "check" },
    fair: { variant: "pending", icon: "info-circle" },
    poor: { variant: "down", icon: "exclamation-triangle" },
};

export default {
    props: {
        /** good, fair, poor, or nothing when there is no data */
        rating: { type: String, default: "" },
    },
    computed: {
        look() {
            return LOOKS[this.rating];
        },
    },
};
</script>
