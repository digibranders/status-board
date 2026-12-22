<template>
    <details v-if="markers.length > 0" class="ui-markers">
        <summary>{{ $t("markersTitle", { count: markers.length }) }}</summary>
        <ul>
            <li v-for="(marker, index) in newestFirst" :key="index">
                <font-awesome-icon :icon="icons[marker.kind]" aria-hidden="true" />
                <span class="ui-markers__kind">{{ $t(`marker-${marker.kind}`) }}</span>
                <span class="ui-markers__text">{{ marker.text }}</span>
                <time>{{ $root.datetime(marker.ts * 1000) }}</time>
            </li>
        </ul>
    </details>
</template>

<script>
export default {
    props: {
        /** Markers of getMarkers, oldest first */
        markers: { type: Array, required: true },
    },
    computed: {
        newestFirst() {
            return this.markers.toReversed();
        },
    },
    created() {
        this.icons = { deploy: "upload", reboot: "redo", upgrade: "arrow-alt-circle-up" };
    },
};
</script>

<style scoped>
.ui-markers {
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-markers summary {
    padding: var(--space-2) 0;
    cursor: pointer;
}

.ui-markers ul {
    display: grid;
    gap: var(--space-2);
    max-height: 18rem;
    margin: var(--space-2) 0 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
}

.ui-markers li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
}

.ui-markers__kind {
    font-weight: 500;
    color: var(--text-primary);
}

.ui-markers__text {
    flex: 1 1 12rem;
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
