<template>
    <AppCard v-if="issues.length > 0">
        <template #header>{{ $t("Recent errors") }}</template>
        <ul class="ui-merr">
            <li v-for="issue in issues" :key="issue.id">
                <router-link :to="`/errors/${issue.id}`">{{ issue.title }}</router-link>
                <span :title="$root.datetime(issue.lastSeen)">{{ $root.toDayjs(issue.lastSeen).fromNow() }}</span>
            </li>
        </ul>
    </AppCard>
</template>

<script>
import errors from "../mixins/errors";

const SHOWN = 5;

export default {
    mixins: [errors],
    props: {
        monitorId: {
            type: Number,
            required: true,
        },
    },
    data() {
        return {
            issues: [],
        };
    },
    watch: {
        monitorId() {
            this.load();
        },
    },
    mounted() {
        this.$root.emitter.on("errorsChanged", this.load);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("errorsChanged", this.load);
    },
    methods: {
        load() {
            this.callErrors("getErrorIssues", { monitorId: this.monitorId, hours: 24 }).then(
                (res) => (this.issues = res.issues.slice(0, SHOWN))
            );
        },
    },
};
</script>

<style scoped>
.ui-merr {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-merr li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0.375rem 0;
}

.ui-merr :deep(a) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-merr span {
    flex-shrink: 0;
    color: var(--text-tertiary);
}
</style>
