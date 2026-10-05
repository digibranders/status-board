<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="pageName">
                <template #breadcrumb>
                    <router-link to="/maintenance">{{ $t("Maintenance") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <span>{{ pageName }}</span>
                </template>
            </PageHeader>
            <form @submit.prevent="submit">
                <div class="ui-edit-maintenance__form">
                    <FormSection :title="$t('Details')" :help="$t('maintenanceDetailsHelp')">
                        <!-- Title -->
                        <div class="ui-edit-maintenance__field">
                            <AppInput id="name" v-model="maintenance.title" type="text" :label="$t('Title')" required />
                        </div>

                        <!-- Description -->
                        <div class="ui-edit-maintenance__field">
                            <label for="description" class="ui-edit-maintenance__label">{{ $t("Description") }}</label>
                            <textarea
                                id="description"
                                v-model="maintenance.description"
                                class="ui-edit-maintenance__textarea"
                            ></textarea>
                            <div class="ui-edit-maintenance__help">
                                {{ $t("markdownSupported") }}
                            </div>
                        </div>

                    </FormSection>

                    <FormSection :title="$t('What it affects')" :help="$t('maintenanceAffectsHelp')">
                        <!-- Affected Monitors -->
                        <h2 class="ui-edit-maintenance__subtitle">{{ $t("Affected Monitors") }}</h2>

                        <div class="ui-edit-maintenance__field">
                            <div class="ui-edit-maintenance__help ui-edit-maintenance__help--inline">
                                {{ $t("affectedMonitorsDescription") }}
                            </div>

                            <AppCombobox
                                v-model="affectedMonitors"
                                multiple
                                track-by="id"
                                option-label="pathName"
                                :options="affectedMonitorsOptionsWithSelectAll"
                                :placeholder="$t('Pick Affected Monitors...')"
                                @select="onMonitorSelect"
                                @remove="onMonitorRemove"
                            />
                        </div>

                        <!-- Status pages to display maintenance info on -->
                        <h2 class="ui-edit-maintenance__subtitle">{{ $t("Status Pages") }}</h2>
                        {{ $t("affectedStatusPages") }}

                        <div class="ui-edit-maintenance__field">
                            <!-- Show on all pages -->
                            <div class="ui-edit-maintenance__checkbox-row">
                                <AppCheckbox id="show-on-all-pages" v-model="showOnAllPages">
                                    {{ $t("All Status Pages") }}
                                </AppCheckbox>
                            </div>

                            <div v-if="!showOnAllPages">
                                <AppCombobox
                                    v-model="selectedStatusPages"
                                    multiple
                                    track-by="id"
                                    option-label="name"
                                    :options="selectedStatusPagesOptions"
                                    :placeholder="$t('Select status pages...')"
                                />
                            </div>
                        </div>

                    </FormSection>

                    <FormSection :title="$t('Date and Time')" :help="$t('maintenanceWhenHelp')">

                        <!-- Strategy -->
                        <div class="ui-edit-maintenance__field">
                            <AppSelect
                                id="strategy"
                                v-model="maintenance.strategy"
                                :label="$t('Strategy')"
                                :options="[
                                    { value: 'manual', label: $t('strategyManual') },
                                    { value: 'single', label: $t('Single Maintenance Window') },
                                    { value: 'cron', label: $t('cronExpression') },
                                    { value: 'recurring-interval', label: $t('Recurring') + ' - ' + $t('recurringInterval') },
                                    { value: 'recurring-weekday', label: $t('Recurring') + ' - ' + $t('dayOfWeek') },
                                    { value: 'recurring-day-of-month', label: $t('Recurring') + ' - ' + $t('dayOfMonth') },
                                ]"
                            />
                        </div>

                        <template v-if="maintenance.strategy === 'cron'">
                            <!-- Cron -->
                            <div class="ui-edit-maintenance__field">
                                <AppInput
                                    id="cron"
                                    v-model="maintenance.cron"
                                    type="text"
                                    :label="$t('cronExpression')"
                                    :help="$t('cronScheduleDescription', { description: cronDescription })"
                                    required
                                />
                            </div>

                            <div class="ui-edit-maintenance__field">
                                <!-- Duration -->
                                <AppInput
                                    id="duration"
                                    v-model="maintenance.durationMinutes"
                                    type="number"
                                    :label="$t('Duration (Minutes)')"
                                    required
                                    min="1"
                                    step="1"
                                />
                            </div>
                        </template>

                        <!-- Recurring - Interval -->
                        <template v-if="maintenance.strategy === 'recurring-interval'">
                            <div class="ui-edit-maintenance__field">
                                <AppInput
                                    id="interval-day"
                                    v-model="maintenance.intervalDay"
                                    type="number"
                                    :label="
                                        maintenance.intervalDay >= 1
                                            ? `${$t('recurringInterval')} (${$t('recurringIntervalMessage', maintenance.intervalDay, [maintenance.intervalDay])})`
                                            : $t('recurringInterval')
                                    "
                                    required
                                    min="1"
                                    max="3650"
                                    step="1"
                                />
                            </div>
                        </template>

                        <!-- Recurring - Weekday -->
                        <template v-if="maintenance.strategy === 'recurring-weekday'">
                            <div class="ui-edit-maintenance__field">
                                <label class="ui-edit-maintenance__label">
                                    {{ $t("dayOfWeek") }}
                                </label>

                                <!-- Weekday Picker -->
                                <div class="ui-edit-maintenance__weekday-picker">
                                    <div v-for="(weekday, index) in weekdays" :key="index" class="ui-edit-maintenance__picker-col">
                                        <span class="ui-edit-maintenance__picker-label">{{ $t(weekday.langKey) }}</span>
                                        <AppCheckbox
                                            :model-value="maintenance.weekdays.includes(weekday.value)"
                                            @update:model-value="
                                                $event
                                                    ? maintenance.weekdays.push(weekday.value)
                                                    : maintenance.weekdays.splice(maintenance.weekdays.indexOf(weekday.value), 1)
                                            "
                                        />
                                    </div>
                                </div>
                            </div>
                        </template>

                        <!-- Recurring - Day of month -->
                        <template v-if="maintenance.strategy === 'recurring-day-of-month'">
                            <div class="ui-edit-maintenance__field">
                                <label class="ui-edit-maintenance__label">
                                    {{ $t("dayOfMonth") }}
                                </label>

                                <!-- Day Picker -->
                                <div class="ui-edit-maintenance__day-picker">
                                    <div v-for="index in 31" :key="index" class="ui-edit-maintenance__picker-col">
                                        <span class="ui-edit-maintenance__picker-label">{{ index }}</span>
                                        <AppCheckbox
                                            :model-value="maintenance.daysOfMonth.includes(index)"
                                            @update:model-value="
                                                $event
                                                    ? maintenance.daysOfMonth.push(index)
                                                    : maintenance.daysOfMonth.splice(maintenance.daysOfMonth.indexOf(index), 1)
                                            "
                                        />
                                    </div>
                                </div>

                                <div class="ui-edit-maintenance__last-day-label">{{ $t("lastDay") }}</div>

                                <div v-for="(lastDay, index) in lastDays" :key="index" class="ui-edit-maintenance__checkbox-row">
                                    <AppCheckbox
                                        :model-value="maintenance.daysOfMonth.includes(lastDay.value)"
                                        @update:model-value="
                                            $event
                                                ? maintenance.daysOfMonth.push(lastDay.value)
                                                : maintenance.daysOfMonth.splice(maintenance.daysOfMonth.indexOf(lastDay.value), 1)
                                        "
                                    >
                                        {{ $t(lastDay.langKey) }}
                                    </AppCheckbox>
                                </div>
                            </div>
                        </template>

                        <template
                            v-if="
                                maintenance.strategy === 'recurring-interval' ||
                                maintenance.strategy === 'recurring-weekday' ||
                                maintenance.strategy === 'recurring-day-of-month'
                            "
                        >
                            <!-- Maintenance Time Window of a Day -->
                            <div class="ui-edit-maintenance__field">
                                <label class="ui-edit-maintenance__label">{{ $t("Maintenance Time Window of a Day") }}</label>
                                <Datepicker
                                    v-model="maintenance.timeRange"
                                    :dark="$root.isDark"
                                    timePicker
                                    disableTimeRangeValidation
                                    range
                                />
                            </div>
                        </template>

                        <template
                            v-if="
                                maintenance.strategy === 'recurring-interval' ||
                                maintenance.strategy === 'recurring-weekday' ||
                                maintenance.strategy === 'recurring-day-of-month' ||
                                maintenance.strategy === 'cron' ||
                                maintenance.strategy === 'single'
                            "
                        >
                            <!-- Timezone -->
                            <div class="ui-edit-maintenance__field">
                                <AppSelect
                                    id="timezone"
                                    v-model="maintenance.timezoneOption"
                                    :label="$t('Timezone')"
                                    :options="[
                                        { value: 'SAME_AS_SERVER', label: $t('sameAsServerTimezone') },
                                        { value: 'UTC', label: 'UTC' },
                                        ...timezoneList.map((timezone) => ({ value: timezone.value, label: timezone.name })),
                                    ]"
                                />
                            </div>

                            <!-- Date Range -->
                            <div class="ui-edit-maintenance__field">
                                <label v-if="maintenance.strategy !== 'single'" class="ui-edit-maintenance__label">
                                    {{ $t("Effective Date Range") }}
                                </label>

                                <div class="ui-edit-maintenance__date-range">
                                    <AppInput
                                        v-model="maintenance.dateRange[0]"
                                        type="datetime-local"
                                        :label="$t('startDateTime')"
                                        max="9999-12-31T23:59"
                                        :required="maintenance.strategy === 'single'"
                                    />

                                    <AppInput
                                        v-model="maintenance.dateRange[1]"
                                        type="datetime-local"
                                        :label="$t('endDateTime')"
                                        max="9999-12-31T23:59"
                                        :required="maintenance.strategy === 'single'"
                                    />
                                </div>
                            </div>
                        </template>

                        <template v-if="maintenance.strategy === 'single'">
                            <div class="ui-edit-maintenance__field">
                                <div class="ui-edit-maintenance__quick-duration">
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 15 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 15"
                                        @click="setQuickDuration(15)"
                                    >
                                        {{ $t("minuteShort", 15) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 30 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 30"
                                        @click="setQuickDuration(30)"
                                    >
                                        {{ $t("minuteShort", 30) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 60 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 60"
                                        @click="setQuickDuration(60)"
                                    >
                                        {{ $t("hours", 1) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 120 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 120"
                                        @click="setQuickDuration(120)"
                                    >
                                        {{ $t("hours", 2) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 240 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 240"
                                        @click="setQuickDuration(240)"
                                    >
                                        {{ $t("hours", 4) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 480 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 480"
                                        @click="setQuickDuration(480)"
                                    >
                                        {{ $t("hours", 8) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 720 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 720"
                                        @click="setQuickDuration(720)"
                                    >
                                        {{ $t("hours", 12) }}
                                    </AppButton>
                                    <AppButton
                                        type="button"
                                        size="sm"
                                        :variant="currentDurationMinutes === 1440 ? 'primary' : 'secondary'"
                                        :disabled="currentDurationMinutes === 1440"
                                        @click="setQuickDuration(1440)"
                                    >
                                        {{ $t("hours", 24) }}
                                    </AppButton>
                                </div>
                                <div class="ui-edit-maintenance__help">{{ $t("Sets end time based on start time") }}</div>
                            </div>
                        </template>
                    </FormSection>

                    <div class="ui-edit-maintenance__bottom-bar">
                        <AppButton id="monitor-submit-btn" variant="primary" type="submit" :disabled="processing" :loading="processing">
                            {{ $t("Save") }}
                        </AppButton>
                    </div>
                </div>
            </form>

            <Confirm ref="confirmNoMonitors" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="doSubmit">
                {{ $t("noMonitorsSelectedWarning") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import Datepicker from "@vuepic/vue-datepicker";
import { timezoneList } from "../util-frontend";
import cronstrue from "cronstrue/i18n";
import Confirm from "../components/Confirm.vue";

export default {
    components: {
        Datepicker,
        Confirm,
    },

    data() {
        return {
            timezoneList: timezoneList(),
            processing: false,
            maintenance: {},
            affectedMonitors: [],
            affectedMonitorsOptions: [],
            showOnAllPages: false,
            selectedStatusPages: [],
            dark: this.$root.theme === "dark",
            neverEnd: false,
            lastDays: [
                {
                    langKey: "lastDay1",
                    value: "lastDay1",
                },
            ],
            weekdays: [
                {
                    id: "weekday1",
                    langKey: "weekdayShortMon",
                    value: 1,
                },
                {
                    id: "weekday2",
                    langKey: "weekdayShortTue",
                    value: 2,
                },
                {
                    id: "weekday3",
                    langKey: "weekdayShortWed",
                    value: 3,
                },
                {
                    id: "weekday4",
                    langKey: "weekdayShortThu",
                    value: 4,
                },
                {
                    id: "weekday5",
                    langKey: "weekdayShortFri",
                    value: 5,
                },
                {
                    id: "weekday6",
                    langKey: "weekdayShortSat",
                    value: 6,
                },
                {
                    id: "weekday0",
                    langKey: "weekdayShortSun",
                    value: 0,
                },
            ],
        };
    },

    computed: {
        cronDescription() {
            if (!this.maintenance.cron) {
                return "";
            }

            let locale = "";

            if (this.$root.language) {
                locale = this.$root.language.replace("-", "_");
            }

            // Special handling
            // If locale is also not working in your language, you can map it here
            // https://github.com/bradymholt/cRonstrue/tree/master/src/i18n/locales
            if (locale === "zh_HK") {
                locale = "zh_TW";
            }

            try {
                return cronstrue.toString(this.maintenance.cron, {
                    locale,
                });
            } catch (e) {
                return this.$t("invalidCronExpression", e.message);
            }
        },

        selectedStatusPagesOptions() {
            return Object.values(this.$root.statusPageList).map((statusPage) => {
                return {
                    id: statusPage.id,
                    name: statusPage.title,
                };
            });
        },

        affectedMonitorsOptionsWithSelectAll() {
            return [
                {
                    id: "select-all",
                    pathName: this.affectedMonitorsAllSelected ? this.$t("Deselect All") : this.$t("Select All"),
                },
                ...this.affectedMonitorsOptions,
            ];
        },

        affectedMonitorsAllSelected() {
            return (
                this.affectedMonitors.length > 0 && this.affectedMonitors.length === this.affectedMonitorsOptions.length
            );
        },

        pageName() {
            let name = "Schedule Maintenance";

            if (this.isEdit) {
                name = "Edit Maintenance";
            } else if (this.isClone) {
                name = "Clone Maintenance";
            }
            return this.$t(name);
        },

        isAdd() {
            return this.$route.path === "/add-maintenance";
        },

        isEdit() {
            return this.$route.path.startsWith("/maintenance/edit");
        },

        isClone() {
            return this.$route.path.startsWith("/maintenance/clone");
        },

        /**
         * Check if maintenance has monitors
         * @returns {boolean} True if maintenance has monitors
         */
        hasMonitors() {
            return this.affectedMonitors.length > 0;
        },

        /**
         * Check if maintenance status pages assigned
         * @returns {boolean} True if maintenance status pages
         */
        hasStatusPages() {
            return this.showOnAllPages || this.selectedStatusPages.length > 0;
        },

        /**
         * Calculate the current duration in minutes between start and end dates
         * @returns {number|null} Duration in minutes, or null if dates are invalid
         */
        currentDurationMinutes() {
            if (!this.maintenance.dateRange?.[0] || !this.maintenance.dateRange?.[1]) {
                return null;
            }
            const start = new Date(this.maintenance.dateRange[0]);
            const end = new Date(this.maintenance.dateRange[1]);
            if (isNaN(start.getTime()) || isNaN(end.getTime())) {
                return null;
            }
            return Math.round((end.getTime() - start.getTime()) / 60000);
        },
    },
    watch: {
        "$route.fullPath"() {
            this.init();
        },

        neverEnd(value) {
            if (value) {
                this.maintenance.recurringEndDate = "";
            }
        },
    },
    mounted() {
        this.$root.getMonitorList((res) => {
            if (res.ok) {
                Object.values(this.$root.monitorList)
                    .sort((m1, m2) => {
                        if (m1.active !== m2.active) {
                            if (m1.active === 0) {
                                return 1;
                            }

                            if (m2.active === 0) {
                                return -1;
                            }
                        }

                        if (m1.weight !== m2.weight) {
                            if (m1.weight > m2.weight) {
                                return -1;
                            }

                            if (m1.weight < m2.weight) {
                                return 1;
                            }
                        }

                        return m1.pathName.localeCompare(m2.pathName);
                    })
                    .map((monitor) => {
                        this.affectedMonitorsOptions.push({
                            id: monitor.id,
                            pathName: monitor.pathName,
                        });
                    });
            }
            this.init();
        });
    },
    methods: {
        /**
         * Initialise page
         * @returns {void}
         */
        init() {
            this.affectedMonitors = [];
            this.selectedStatusPages = [];

            if (this.isAdd) {
                // Get current date/time in local timezone
                const now = new Date();
                const oneHourLater = new Date(now.getTime() + 60 * 60000);

                const formatDateTime = (date) => {
                    const year = date.getFullYear();
                    const month = String(date.getMonth() + 1).padStart(2, "0");
                    const day = String(date.getDate()).padStart(2, "0");
                    const hours = String(date.getHours()).padStart(2, "0");
                    const minutes = String(date.getMinutes()).padStart(2, "0");
                    return `${year}-${month}-${day}T${hours}:${minutes}`;
                };

                this.maintenance = {
                    title: "",
                    description: "",
                    strategy: "single",
                    active: 1,
                    cron: "30 3 * * *",
                    durationMinutes: 60,
                    intervalDay: 1,
                    dateRange: [formatDateTime(now), formatDateTime(oneHourLater)],
                    timeRange: [
                        {
                            hours: 2,
                            minutes: 0,
                        },
                        {
                            hours: 3,
                            minutes: 0,
                        },
                    ],
                    weekdays: [],
                    daysOfMonth: [],
                    timezoneOption: "SAME_AS_SERVER",
                };
            } else if (this.isEdit || this.isClone) {
                this.$root.getSocket().emit("getMaintenance", this.$route.params.id, (res) => {
                    if (res.ok) {
                        this.maintenance = res.maintenance;

                        if (this.isClone) {
                            this.maintenance.id = undefined; // Remove id when cloning as we want a new id
                            this.maintenance.title = this.$t("cloneOf", [this.maintenance.title]);
                        }

                        this.$root.getSocket().emit("getMonitorMaintenance", this.$route.params.id, (res) => {
                            if (res.ok) {
                                Object.values(res.monitors).map((monitor) => {
                                    this.affectedMonitors.push(
                                        this.affectedMonitorsOptions.find((item) => item.id === monitor.id)
                                    );
                                });
                            } else {
                                this.$root.toastError(res.msg);
                            }
                        });

                        this.$root.getSocket().emit("getMaintenanceStatusPage", this.$route.params.id, (res) => {
                            if (res.ok) {
                                Object.values(res.statusPages).map((statusPage) => {
                                    this.selectedStatusPages.push({
                                        id: statusPage.id,
                                        name: statusPage.title,
                                    });
                                });

                                this.showOnAllPages =
                                    Object.values(res.statusPages).length === this.selectedStatusPagesOptions.length;
                            } else {
                                this.$root.toastError(res.msg);
                            }
                        });
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
            }
        },

        onMonitorSelect(selectedOption) {
            if (selectedOption.id === "select-all") {
                this.affectedMonitors = this.affectedMonitors.filter((m) => m.id !== "select-all");

                if (this.affectedMonitorsAllSelected) {
                    this.affectedMonitors = [];
                } else {
                    this.affectedMonitors = this.affectedMonitorsOptions.slice();
                }
            }
        },

        onMonitorRemove(removedOption) {
            if (removedOption.id === "select-all") {
                this.affectedMonitors = this.affectedMonitors.filter((m) => m.id !== "select-all");
            }
        },

        /**
         * Set quick duration for single maintenance
         * Calculates end time based on start time + duration in minutes
         * @param {number} minutes Duration in minutes
         * @returns {void}
         */
        setQuickDuration(minutes) {
            if (!this.maintenance.dateRange[0]) {
                this.$root.toastError(this.$t("Please set start time first"));
                return;
            }

            const startDate = new Date(this.maintenance.dateRange[0]);
            const endDate = new Date(startDate.getTime() + minutes * 60000);

            const year = endDate.getFullYear();
            const month = String(endDate.getMonth() + 1).padStart(2, "0");
            const day = String(endDate.getDate()).padStart(2, "0");
            const hours = String(endDate.getHours()).padStart(2, "0");
            const mins = String(endDate.getMinutes()).padStart(2, "0");

            this.maintenance.dateRange[1] = `${year}-${month}-${day}T${hours}:${mins}`;
        },

        /**
         * Handle form submission - show confirmation if no monitors selected
         * @returns {void}
         */
        submit() {
            // While unusual, not requiring monitors can allow showing on status pages if a "currently unmonitored" service goes down
            if (!this.hasMonitors && this.hasStatusPages) {
                this.$refs.confirmNoMonitors.show();
                return;
            }
            this.doSubmit();
        },

        /**
         * Create new maintenance
         * @returns {Promise<void>}
         */
        async doSubmit() {
            this.processing = true;

            if (!this.hasMonitors && !this.hasStatusPages) {
                this.$root.toastError(this.$t("noMonitorsOrStatusPagesSelectedError"));
                this.processing = false;
                return;
            }

            if (this.isAdd || this.isClone) {
                this.$root.addMaintenance(this.maintenance, async (res) => {
                    if (res.ok) {
                        await this.addMonitorMaintenance(res.maintenanceID, async () => {
                            await this.addMaintenanceStatusPage(res.maintenanceID, () => {
                                this.$root.toastRes(res);
                                this.processing = false;
                                this.$root.getMaintenanceList();
                                this.$router.push("/maintenance");
                            });
                        });
                    } else {
                        this.$root.toastRes(res);
                        this.processing = false;
                    }
                });
            } else {
                this.$root.getSocket().emit("editMaintenance", this.maintenance, async (res) => {
                    if (res.ok) {
                        await this.addMonitorMaintenance(res.maintenanceID, async () => {
                            await this.addMaintenanceStatusPage(res.maintenanceID, () => {
                                this.processing = false;
                                this.$root.toastRes(res);
                                this.init();
                                this.$router.push("/maintenance");
                            });
                        });
                    } else {
                        this.processing = false;
                        this.$root.toastError(res.msg);
                    }
                });
            }
        },

        /**
         * Add monitor to maintenance
         * @param {number} maintenanceID ID of maintenance to modify
         * @param {socketCB} callback Callback for socket response
         * @returns {Promise<void>}
         */
        async addMonitorMaintenance(maintenanceID, callback) {
            await this.$root.addMonitorMaintenance(maintenanceID, this.affectedMonitors, async (res) => {
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                } else {
                    this.$root.getMonitorList();
                }

                callback();
            });
        },

        /**
         * Add status page to maintenance
         * @param {number} maintenanceID ID of maintenance to modify
         * @param {socketCB} callback Callback for socket response
         * @returns {void}
         */
        async addMaintenanceStatusPage(maintenanceID, callback) {
            await this.$root.addMaintenanceStatusPage(
                maintenanceID,
                this.showOnAllPages ? this.selectedStatusPagesOptions : this.selectedStatusPages,
                async (res) => {
                    if (!res.ok) {
                        this.$root.toastError(res.msg);
                    } else {
                        this.$root.getMaintenanceList();
                    }

                    callback();
                }
            );
        },
    },
};
</script>

<style scoped>
.ui-edit-maintenance__subtitle {
    margin: 1.5rem 0 0.5rem;
    font-size: var(--text-size-body);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-edit-maintenance__subtitle:first-child {
    margin-top: 0;
}

.ui-edit-maintenance__form {
    max-width: 62rem;
}

.ui-edit-maintenance__field {
    margin: 1rem 0;
}

.ui-edit-maintenance__label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-edit-maintenance__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

.ui-edit-maintenance__help--inline {
    margin-top: 0;
    margin-bottom: 0.5rem;
}

.ui-edit-maintenance__checkbox-row {
    margin-bottom: 0.5rem;
}

.ui-edit-maintenance__textarea {
    width: 100%;
    min-height: 150px;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    resize: vertical;
}

.ui-edit-maintenance__textarea:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}

.ui-edit-maintenance__weekday-picker,
.ui-edit-maintenance__day-picker {
    display: flex;
    gap: 0.625rem;
    flex-wrap: wrap;
}

.ui-edit-maintenance__picker-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    width: 2.5rem;
}

.ui-edit-maintenance__picker-label {
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-edit-maintenance__last-day-label {
    margin: 0.75rem 0 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-edit-maintenance__date-range {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
}

.ui-edit-maintenance__date-range > * {
    flex: 1 1 12rem;
}

.ui-edit-maintenance__quick-duration {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.ui-edit-maintenance__bottom-bar {
    position: sticky;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 10;
    display: flex;
    justify-content: flex-end;
    margin: 0 calc(var(--space-4) * -1);
    padding: var(--space-3) var(--space-4);
    border-top: 1px solid var(--border-subtle);
    background-color: color-mix(in srgb, var(--surface-overlay) 92%, transparent);
    backdrop-filter: blur(4px);
    border-top: 1px solid var(--border-subtle);
    border-radius: 0 0 var(--radius-panel) var(--radius-panel);
}
</style>
