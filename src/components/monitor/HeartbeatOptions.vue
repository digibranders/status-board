<template>
    <div class="ui-hbopts">
        <SegmentedControl v-model="mode" :label="$t('heartbeatExpect')" :options="modes" />

        <template v-if="mode === 'cron'">
            <div class="ui-hbopts__row">
                <AppInput
                    :model-value="modelValue.schedule"
                    type="text"
                    :label="$t('heartbeatSchedule')"
                    :help="$t('heartbeatScheduleHelp')"
                    :error="scheduleError"
                    placeholder="0 2 * * *"
                    required
                    @update:model-value="change({ schedule: $event })"
                />
                <AppSelect
                    :model-value="modelValue.timezone || localZone"
                    :label="$t('Timezone')"
                    :options="zones"
                    @update:model-value="change({ timezone: $event })"
                />
            </div>
            <p v-if="nextRuns.length > 0" class="ui-hbopts__next">
                {{ $t("heartbeatNextRuns", { times: nextRuns.join(", ") }) }}
            </p>
        </template>

        <AppInput
            :model-value="Math.round((modelValue.grace || 0) / 60)"
            type="number"
            min="0"
            max="10080"
            step="1"
            :label="$t('heartbeatGrace')"
            :help="$t('heartbeatGraceHelp')"
            @update:model-value="change({ grace: Math.max(0, Math.round(Number($event) || 0)) * 60 })"
        />

        <div>
            <p class="ui-hbopts__label">{{ $t("heartbeatRunTime") }}</p>
            <p class="ui-hbopts__help">{{ $t("heartbeatRunTimeHelp") }}</p>
            <pre class="ui-hbopts__code">{{ example }}</pre>
        </div>

        <div v-if="projects.length > 0" class="ui-hbopts__row">
            <AppSelect
                :model-value="modelValue.checkInProjectId || null"
                :label="$t('heartbeatCheckInProject')"
                :options="projectOptions"
                @update:model-value="change({ checkInProjectId: $event, checkInSlug: $event ? modelValue.checkInSlug : '' })"
            />
            <AppInput
                v-if="modelValue.checkInProjectId"
                :model-value="modelValue.checkInSlug"
                type="text"
                :label="$t('heartbeatCheckInName')"
                :help="$t('heartbeatCheckInHelp')"
                pattern="[A-Za-z0-9_\-]+"
                required
                @update:model-value="change({ checkInSlug: $event })"
            />
        </div>
    </div>
</template>

<script>
import { Cron } from "croner";
import { timezoneList } from "../../util-frontend";

const DEFAULT_SCHEDULE = "0 2 * * *";

export default {
    props: {
        /** Options of the monitor, see server/monitors/options.js */
        modelValue: { type: Object, required: true },
        /** Address the job calls */
        pushUrl: { type: String, required: true },
    },
    emits: ["update:modelValue"],
    data() {
        return {
            projects: [],
            localZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        };
    },
    computed: {
        mode: {
            get() {
                return this.modelValue.schedule ? "cron" : "interval";
            },
            set(mode) {
                this.change(
                    mode === "cron"
                        ? { schedule: DEFAULT_SCHEDULE, timezone: this.modelValue.timezone || this.localZone }
                        : { schedule: "" }
                );
            },
        },
        modes() {
            return [
                { value: "interval", label: this.$t("heartbeatModeInterval") },
                { value: "cron", label: this.$t("heartbeatModeCron") },
            ];
        },
        zones() {
            const zones = timezoneList().map(({ name, value }) => ({ value, label: name }));
            const current = this.modelValue.timezone || this.localZone;
            // Browsers still use some old names, such as Asia/Calcutta
            return zones.some(({ value }) => value === current) ? zones : [{ value: current, label: current }, ...zones];
        },
        projectOptions() {
            return [
                { value: null, label: this.$t("heartbeatCheckInNone") },
                ...this.projects.map(({ id, name }) => ({ value: id, label: name })),
            ];
        },
        /** @returns {{runs: Date[], error: string}} What the schedule means */
        parsed() {
            try {
                const cron = new Cron(this.modelValue.schedule, {
                    timezone: this.modelValue.timezone || this.localZone,
                    paused: true,
                });
                return { runs: cron.nextRuns(3), error: "" };
            } catch {
                return { runs: [], error: this.$t("heartbeatScheduleInvalid") };
            }
        },
        scheduleError() {
            return this.mode === "cron" ? this.parsed.error : "";
        },
        nextRuns() {
            return this.parsed.runs.map((run) => this.$root.datetime(run));
        },
        example() {
            const url = this.pushUrl.split("?")[0];
            return `curl "${url}?status=start"\n./backup.sh \\\n  && curl "${url}?status=up" \\\n  || curl "${url}?status=down&msg=failed"`;
        },
    },
    mounted() {
        this.$root.getSocket().emit("getErrorProjects", (res) => {
            this.projects = res.ok ? res.projects : [];
        });
    },
    methods: {
        change(fields) {
            this.$emit("update:modelValue", { ...this.modelValue, ...fields });
        },
    },
};
</script>

<style scoped>
.ui-hbopts {
    display: grid;
    gap: var(--space-4);
    margin-block: var(--space-4);
}

.ui-hbopts__row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
    gap: var(--space-4);
}

.ui-hbopts__label {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-hbopts__help,
.ui-hbopts__next {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-hbopts__code {
    margin: var(--space-2) 0 0;
    padding: var(--space-3);
    overflow-x: auto;
    font-size: var(--text-size-caption);
    color: var(--text-primary);
    background-color: var(--surface-base);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
}
</style>
