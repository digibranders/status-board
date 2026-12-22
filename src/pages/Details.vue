<template>
    <transition name="slide-fade" appear>
        <div v-if="monitor" class="ui-detail">
            <PageHeader>
                <template #breadcrumb>
                    <router-link to="/dashboard">{{ $t("Overview") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <template v-if="group !== ''">
                        <router-link :to="monitorURL(monitor.parent)">{{ group }}</router-link>
                        <span aria-hidden="true">/</span>
                    </template>
                    <span>{{ monitor.name }}</span>
                </template>
                <template #leading>
                    <StatusDot :state="dotState" />
                </template>
                {{ monitor.name }}
                <span class="ui-detail__id">#{{ monitor.id }}</span>
                <template #meta>
                    {{ stateLine }}
                </template>
                <template #actions>
                    <AppButton
                        v-if="$root.canRespond && unacknowledgedIncident"
                        variant="secondary"
                        data-testid="acknowledge-incident"
                        @click="acknowledgeIncident"
                    >
                        {{ $t("Acknowledge") }}
                    </AppButton>
                    <AppButton
                        v-if="$root.canRespond && unacknowledgedIncident && !isSnoozed(unacknowledgedIncident)"
                        variant="secondary"
                        data-testid="snooze-incident"
                        @click="snoozeIncident"
                    >
                        {{ $t("Snooze 1 h") }}
                    </AppButton>
                    <AppButton v-if="$root.canEdit && monitor.active" variant="secondary" @click="pauseDialog">
                        <template #icon>
                            <font-awesome-icon icon="pause" />
                        </template>
                        {{ $t("Pause") }}
                    </AppButton>
                    <AppButton
                        v-if="$root.canEdit && !monitor.active"
                        variant="primary"
                        :disabled="monitor.forceInactive"
                        @click="resumeMonitor"
                    >
                        <template #icon>
                            <font-awesome-icon icon="play" />
                        </template>
                        {{ $t("Resume") }}
                    </AppButton>
                    <AppButton variant="secondary" :to="'/edit/' + monitor.id">
                        <template #icon>
                            <font-awesome-icon icon="edit" />
                        </template>
                        {{ $t("Edit") }}
                    </AppButton>
                    <AppDropdownMenu v-if="$root.canEdit" align="end">
                        <template #trigger>
                            <span>
                                <AppButton variant="secondary" :aria-label="$t('More actions')">
                                    <font-awesome-icon icon="ellipsis-h" />
                                </AppButton>
                            </span>
                        </template>
                        <AppMenuItem v-if="$root.isAdmin" icon="bell" @select="testNotification">
                            {{ $t("Send test notification") }}
                        </AppMenuItem>
                        <AppMenuItem icon="clone" @select="$router.push('/clone/' + monitor.id)">
                            {{ $t("Clone") }}
                        </AppMenuItem>
                        <AppMenuItem icon="trash" danger @select="deleteDialog">
                            {{ $t("Delete") }}
                        </AppMenuItem>
                    </AppDropdownMenu>
                </template>
            </PageHeader>
            <!-- eslint-disable-next-line vue/no-v-html-->
            <p v-if="monitor.description" class="ui-detail__description" v-html="descriptionHTML"></p>
            <div v-if="monitor.tags.length > 0" class="ui-detail__tags">
                <Tag
                    v-for="tag in monitor.tags"
                    :key="tag.id"
                    :item="tag"
                    :size="'sm'"
                    :scrollable="true"
                    :constrained="true"
                />
            </div>
            <p class="ui-detail__url">
                <a
                    v-if="
                        monitor.type === 'http' ||
                        monitor.type === 'keyword' ||
                        monitor.type === 'json-query' ||
                        monitor.type === 'real-browser' ||
                        monitor.type === 'websocket-upgrade'
                    "
                    :href="monitor.url"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {{ filterPassword(monitor.url) }}
                </a>
                <span v-if="monitor.type === 'port'">TCP Port {{ monitor.hostname }}:{{ monitor.port }}</span>
                <span v-if="monitor.type === 'ping'">Ping: {{ monitor.hostname }}</span>
                <span v-if="monitor.type === 'globalping'">
                    <a v-if="monitor.subtype === 'http'" :href="monitor.url" target="_blank" rel="noopener noreferrer">
                        {{ filterPassword(monitor.url) }}
                    </a>
                    <span v-if="monitor.hostname">{{ monitor.hostname }}</span>
                    <br />
                    <span>{{ $t("Location") }}:</span>
                    <span class="keyword">{{ monitor.location }}</span>
                    <br />
                    <span v-if="monitor.subtype === 'dns'">
                        [{{ monitor.dns_resolve_type }}]
                        <br />
                        <span>{{ $t("Last Result") }}:</span>
                        <span class="keyword">{{ monitor.dns_last_result }}</span>
                    </span>
                </span>
                <span v-if="monitor.type === 'keyword'">
                    <br />
                    <span>{{ $t("Keyword") }}:</span>
                    <span class="keyword">{{ monitor.keyword }}</span>
                    <span v-if="monitor.invertKeyword" alt="Inverted keyword" class="keyword-inverted">↧</span>
                </span>
                <span v-if="monitor.type === 'json-query'">
                    <br />
                    <span>{{ $t("Json Query") }}:</span>
                    <span class="keyword">{{ monitor.jsonPath }}</span>
                    <br />
                    <span>{{ $t("Expected Value") }}:</span>
                    <span class="keyword">{{ monitor.expectedValue }}</span>
                </span>
                <span v-if="monitor.type === 'dns'">
                    [{{ monitor.dns_resolve_type }}] {{ monitor.hostname }}
                    <br />
                    <span>{{ $t("Last Result") }}:</span>
                    <span class="keyword">{{ monitor.dns_last_result }}</span>
                </span>
                <span v-if="monitor.type === 'docker'">Docker container: {{ monitor.docker_container }}</span>
                <span v-if="monitor.type === 'gamedig'">
                    Gamedig - {{ monitor.game }}: {{ monitor.hostname }}:{{ monitor.port }}
                </span>
                <span v-if="monitor.type === 'grpc-keyword'">
                    gRPC - {{ filterPassword(monitor.grpcUrl) }}
                    <br />
                    <span>{{ $t("Keyword") }}:</span>
                    <span class="keyword">{{ monitor.keyword }}</span>
                </span>
                <span v-if="monitor.type === 'mongodb'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                <span v-if="monitor.type === 'mqtt'">
                    MQTT: {{ monitor.hostname }}:{{ monitor.port }}/{{ monitor.mqttTopic }}
                </span>
                <span v-if="monitor.type === 'mysql'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                <span v-if="monitor.type === 'oracledb'">
                    {{
                        $t("oracledbConnectionString", {
                            connectionString: filterPassword(monitor.databaseConnectionString),
                        })
                    }}
                </span>
                <span v-if="monitor.type === 'postgres'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                <span v-if="monitor.type === 'push'">
                    Push:
                    <a :href="pushURL" target="_blank" rel="noopener noreferrer">{{ pushURL }}</a>
                </span>
                <span v-if="monitor.type === 'radius'">Radius: {{ filterPassword(monitor.hostname) }}</span>
                <span v-if="monitor.type === 'redis'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                <span v-if="monitor.type === 'sqlserver'">
                    SQL Server: {{ filterPassword(monitor.databaseConnectionString) }}
                </span>
                <span v-if="monitor.type === 'steam'">
                    Steam Game Server: {{ monitor.hostname }}:{{ monitor.port }}
                </span>
            </p>

            <div class="ui-detail__range">
                <SegmentedControl v-model="range" :options="rangeOptions" :label="$t('Date range')" />
                <div v-if="range === 'custom'" class="ui-detail__dates">
                    <Datepicker
                        v-model="customRange"
                        range
                        auto-apply
                        :enable-time-picker="false"
                        :dark="$root.isDark"
                        :min-date="minDate"
                        :max-date="now.toDate()"
                        :clearable="false"
                        format="yyyy-MM-dd"
                        :placeholder="$t('Select dates')"
                    />
                </div>
                <p v-if="rangeSummary" class="ui-detail__summary" aria-live="polite">{{ rangeSummary }}</p>
            </div>

            <AppCard class="ui-detail__status-card">
                <div class="ui-detail__status-row">
                    <div class="ui-detail__hb">
                        <HeartbeatBar :monitor-id="monitor.id" />
                    </div>
                    <AppBadge :variant="statusBadgeVariant" class="ui-detail__status-badge" data-testid="monitor-status">
                        {{ status.text }}
                    </AppBadge>
                </div>
            </AppCard>

            <MonitorExtras v-if="hasExtras" :monitor-id="monitor.id" class="ui-detail__section" />

            <!-- Push Examples -->
            <MonitorErrors :monitor-id="monitor.id" class="ui-detail__section" />

            <AppCard v-if="monitor.type === 'push'" class="ui-detail__section">
                <a href="#" class="ui-detail__link" @click.prevent="pushMonitor.showPushExamples = !pushMonitor.showPushExamples">
                    {{ $t("pushViewCode") }}
                </a>

                <transition name="slide-fade" appear>
                    <div v-if="pushMonitor.showPushExamples" class="ui-detail__push-examples">
                        <AppSelect
                            v-model="pushMonitor.currentExample"
                            :options="[
                                { group: $t('programmingLanguages'), options: [
                                    { value: 'csharp', label: 'C#' },
                                    { value: 'go', label: 'Go' },
                                    { value: 'java', label: 'Java' },
                                    { value: 'javascript-fetch', label: 'JavaScript (fetch)' },
                                    { value: 'php', label: 'PHP' },
                                    { value: 'python', label: 'Python' },
                                    { value: 'typescript-fetch', label: 'TypeScript (fetch)' },
                                ] },
                                { group: $t('pushOthers'), options: [
                                    { value: 'bash-curl', label: 'Bash (curl)' },
                                    { value: 'powershell', label: 'PowerShell' },
                                    { value: 'docker', label: 'Docker' },
                                ] },
                            ]"
                        />

                        <prism-editor
                            v-model="pushMonitor.code"
                            class="css-editor ui-detail__code-editor"
                            :highlight="pushExampleHighlighter"
                            line-numbers
                            readonly
                        ></prism-editor>
                    </div>
                </transition>
            </AppCard>

            <!-- Stats -->
            <div class="ui-detail__stats">
                <StatTile
                    :label="$t('Current state')"
                    :tone="stateTone"
                    :value="stateDuration"
                    :hint="monitor.active ? status.text : $t('Paused')"
                />
                <StatTile :label="$t('Last checked')" :value="lastCheckedText" />
                <StatTile v-if="monitor.type !== 'group'" :label="pingTitle()" :hint="'(' + $t('Current') + ')'">
                    <a
                        v-if="typeof ping === 'number'"
                        href="#"
                        class="ui-detail__link"
                        @click.prevent="showPingChartBox = !showPingChartBox"
                    >
                        <CountUp :value="ping" />
                    </a>
                    <span v-else>{{ ping }}</span>
                </StatTile>
                <StatTile v-if="monitor.type !== 'group'" :label="pingTitle(true)" :hint="'(' + $t('hours', 24) + ')'">
                    <CountUp :value="avgPing" />
                </StatTile>
                <StatTile :label="$t('Uptime')" :hint="'(' + $t('hours', 24) + ')'">
                    <Uptime :monitor="monitor" type="24" />
                </StatTile>
                <StatTile :label="$t('Uptime')" :hint="'(' + $t('days', 30) + ')'">
                    <Uptime :monitor="monitor" type="720" />
                </StatTile>
                <StatTile :label="$t('Uptime')" :hint="'(' + $t('years', 1) + ')'">
                    <Uptime :monitor="monitor" type="1y" />
                </StatTile>
                <StatTile v-if="tlsInfo" :label="$t('Cert Exp.')">
                    <a href="#" class="ui-detail__link" @click.prevent="toggleCertInfoBox = !toggleCertInfoBox">
                        {{ $t("days", tlsInfo.certInfo.daysRemaining) }}
                    </a>
                    <font-awesome-icon
                        v-if="tlsInfo.hostnameMatchMonitorUrl === false"
                        class="ui-detail__cert-warn"
                        icon="exclamation-triangle"
                        :title="$t('certHostnameMismatch')"
                    />
                    <template #hint>
                        (<Datetime :value="tlsInfo.certInfo.validTo" date-only />)
                    </template>
                </StatTile>
                <StatTile v-if="domainInfo" :label="$t('labelDomainExpiry')">
                    {{ $t("days", domainInfo.daysRemaining) }}
                    <template #hint>
                        (<Datetime :value="domainInfo.expiresOn" date-only />)
                    </template>
                </StatTile>
            </div>

            <!-- Cert Info Box -->
            <transition name="slide-fade" appear>
                <AppCard v-if="showCertInfoBox" class="ui-detail__section">
                    <certificate-info :certInfo="tlsInfo.certInfo" :valid="tlsInfo.valid" />
                </AppCard>
            </transition>

            <!-- Ping Chart -->
            <AppCard v-if="showPingChartBox" class="ui-detail__section">
                <PingChart
                    :markers="markers"
                    :monitor-id="monitor.id"
                    :points="range === 'recent' ? null : points"
                    :bucket="bucket"
                    :hours="rangeHours"
                    :loading="chartLoading"
                />
                <MarkerList :markers="markers" />
            </AppCard>

            <!-- Screenshot -->
            <AppCard v-if="monitor.type === 'real-browser'" class="ui-detail__section">
                <div class="ui-detail__screenshot-wrap">
                    <img
                        :src="screenshotURL"
                        class="ui-detail__screenshot"
                        alt="screenshot of the website"
                        @click="showScreenshotDialog"
                    />
                    <ScreenshotDialog ref="screenshotDialog" :imageURL="screenshotURL" />
                </div>
            </AppCard>

            <AppCard class="ui-detail__section ui-detail__table-card">
                <div class="ui-detail__table-header">
                    <h2 class="ui-detail__table-title">{{ $t("Events") }}</h2>
                    <AppDropdownMenu align="end">
                        <template #trigger>
                            <span>
                                <AppButton variant="ghost" size="sm" :aria-label="$t('More actions')">
                                    <font-awesome-icon icon="ellipsis-h" />
                                </AppButton>
                            </span>
                        </template>
                        <AppMenuItem icon="trash" danger @select="clearEventsDialog">
                            {{ $t("Events") }}
                        </AppMenuItem>
                        <AppMenuItem icon="trash" danger @select="clearHeartbeatsDialog">
                            {{ $t("Heartbeats") }}
                        </AppMenuItem>
                    </AppDropdownMenu>
                </div>
                <div class="ui-detail__filters">
                    <SegmentedControl v-model="statusFilter" :options="statusOptions" :label="$t('Event status')" />
                    <AppInput
                        v-model="search"
                        class="ui-detail__search"
                        type="search"
                        :placeholder="$t('Search messages')"
                        :aria-label="$t('Search messages')"
                    />
                </div>
                <div class="ui-detail__table-scroll">
                    <table class="ui-detail__table">
                        <thead>
                            <tr>
                                <th>{{ $t("Status") }}</th>
                                <th>{{ $t("When") }}</th>
                                <th>{{ $t("Message") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(beat, index) in displayedRecords" :key="index">
                                <td><Status :status="beat.status" /></td>
                                <td :title="$root.datetime(beat.time)">{{ relativeTime(beat.time) }}</td>
                                <td class="ui-detail__msg">{{ beat.msg }}</td>
                            </tr>

                            <tr v-if="importantHeartBeatListLength === 0">
                                <td colspan="3" class="ui-detail__table-empty">
                                    {{ $t("No important events") }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div class="ui-detail__pagination">
                    <pagination
                        v-model="page"
                        :records="importantHeartBeatListLength"
                        :per-page="perPage"
                        :options="paginationConfig"
                    />
                </div>
            </AppCard>

            <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="pauseMonitor">
                {{ $t("pauseMonitorMsg") }}
            </Confirm>

            <Confirm
                ref="confirmDelete"
                btn-style="btn-danger"
                :yes-text="$t('Yes')"
                :no-text="$t('No')"
                @yes="deleteMonitor"
            >
                <div v-if="monitor && monitor.type === 'group'">
                    <div>{{ $t("deleteGroupMsg") }}</div>
                    <div v-if="hasChildren" class="ui-detail__delete-children">
                        <AppCheckbox v-model="deleteChildrenMonitors">
                            {{ $t("deleteChildrenMonitors", childrenCount) }}
                        </AppCheckbox>
                    </div>
                </div>
                <div v-else>
                    {{ $t("deleteMonitorMsg") }}
                </div>
            </Confirm>

            <Confirm
                ref="confirmClearEvents"
                btn-style="btn-danger"
                :yes-text="$t('Yes')"
                :no-text="$t('No')"
                @yes="clearEvents"
            >
                {{ $t("clearEventsMsg") }}
            </Confirm>

            <Confirm
                ref="confirmClearHeartbeats"
                btn-style="btn-danger"
                :yes-text="$t('Yes')"
                :no-text="$t('No')"
                @yes="clearHeartbeats"
            >
                {{ $t("clearHeartbeatsMsg") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import { defineAsyncComponent } from "vue";
import dayjs from "dayjs";
import { useToast } from "vue-toastification";
const toast = useToast();
import Confirm from "../components/Confirm.vue";
import HeartbeatBar from "../components/HeartbeatBar.vue";
import Status from "../components/Status.vue";
import Datetime from "../components/Datetime.vue";
import CountUp from "../components/CountUp.vue";
import Uptime from "../components/Uptime.vue";
import Pagination from "v-pagination-3";
import MonitorExtras from "../components/monitor/MonitorExtras.vue";
import MonitorErrors from "../components/MonitorErrors.vue";
const PingChart = defineAsyncComponent(() => import("../components/PingChart.vue"));
import Tag from "../components/Tag.vue";
import CertificateInfo from "../components/CertificateInfo.vue";
import { getMonitorRelativeURL } from "../util.ts";
import { URL } from "whatwg-url";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { getResBaseURL, timeDurationFormatter } from "../util-frontend";
import { highlight, languages } from "prismjs/components/prism-core";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-css";
import { PrismEditor } from "vue-prism-editor";
import MarkerList from "../components/MarkerList.vue";
import { loadMarkers } from "../util-chart-markers";
import "vue-prism-editor/dist/prismeditor.min.css";
import ScreenshotDialog from "../components/ScreenshotDialog.vue";
import Datepicker from "@vuepic/vue-datepicker";
import { UP, DOWN, MAINTENANCE } from "../util.ts";

// Hours covered by each preset. "recent" is the live view without a date limit.
const RANGE_HOURS = { "3h": 3, "6h": 6, "24h": 24, "7d": 168, "30d": 720 };

export default {
    components: {
        Uptime,
        CountUp,
        Datetime,
        HeartbeatBar,
        Confirm,
        Status,
        Pagination,
        MarkerList,
        PingChart,
        MonitorErrors,
        MonitorExtras,
        Tag,
        CertificateInfo,
        PrismEditor,
        ScreenshotDialog,
        Datepicker,
    },
    data() {
        return {
            markers: [],
            page: 1,
            perPage: 25,
            heartBeatList: [],
            toggleCertInfoBox: false,
            showPingChartBox: true,
            paginationConfig: {
                hideCount: true,
                chunksNavigation: "scroll",
            },
            cacheTime: Date.now(),
            importantHeartBeatListLength: 0,
            stateSince: null,
            displayedRecords: [],
            pushMonitor: {
                showPushExamples: false,
                currentExample: "javascript-fetch",
                code: "",
            },
            deleteChildrenMonitors: false,
            now: dayjs(),
            nowTimer: null,
            range: "recent",
            customRange: null,
            points: [],
            bucket: 60,
            chartLoading: false,
            rangeTimer: null,
            statusFilter: -1,
            search: "",
            searchTimer: null,
        };
    },
    computed: {
        hasExtras() {
            return ["push", "http", "keyword", "json-query"].includes(this.monitor.type);
        },

        rangeOptions() {
            return [
                { value: "recent", label: this.$t("recent") },
                ...Object.keys(RANGE_HOURS).map((value) => ({ value, label: value })),
                { value: "custom", label: this.$t("Custom") },
            ];
        },

        statusOptions() {
            return [
                { value: -1, label: this.$t("All") },
                { value: UP, label: this.$t("Up") },
                { value: DOWN, label: this.$t("Down") },
                { value: MAINTENANCE, label: this.$t("statusMaintenance") },
            ];
        },

        // Daily stats are kept in memory for one year
        minDate() {
            return this.now.subtract(364, "day").toDate();
        },

        rangeHours() {
            const bounds = this.rangeBounds();
            return bounds ? (bounds.to - bounds.from) / 3600 : 0;
        },

        /**
         * Uptime and average response of the selected range, empty in the live view.
         * @returns {string} Summary line
         */
        rangeSummary() {
            if (this.range === "recent" || this.chartLoading || !this.rangeBounds()) {
                return "";
            }
            let up = 0;
            let down = 0;
            let ping = 0;
            for (const point of this.points) {
                up += point.up;
                down += point.down;
                ping += (point.avgPing || 0) * point.up;
            }
            if (up + down === 0) {
                return this.$t("No data for this range");
            }
            const parts = [ `${this.$t("Uptime")} ${((up / (up + down)) * 100).toFixed(2)}%` ];
            if (up > 0 && this.monitor.type !== "group") {
                parts.push(`${this.pingTitle(true)} ${Math.round(ping / up)} ms`);
            }
            return parts.join(" · ");
        },

        /**
         * The open critical incident of this monitor that nobody has acknowledged yet.
         * @returns {?object} Entry of the alarmState incidents, or null
         */
        unacknowledgedIncident() {
            return this.$root.alarmState.incidents.find((incident) => incident.monitorId === this.monitor.id && !incident.ackedAt) ?? null;
        },

        /**
         * State shown by the dot in the page header.
         * @returns {string} up | down | pending | maintenance | paused | unknown
         */
        dotState() {
            if (!this.monitor.active) {
                return "paused";
            }
            const map = { 0: "down",
                1: "up",
                2: "pending",
                3: "maintenance" };
            return map[this.$root.lastHeartbeatList[this.monitor.id]?.status] ?? "unknown";
        },

        stateTone() {
            return this.dotState === "paused" || this.dotState === "unknown" ? "" : this.dotState;
        },

        stateDuration() {
            if (!this.monitor.active) {
                return this.$t("Paused");
            }
            return this.stateSince ? this.now.from(this.$root.toDayjs(this.stateSince), true) : "-";
        },

        lastCheckedText() {
            const beats = this.$root.heartbeatList[this.monitor.id] || [];
            const last = beats[beats.length - 1];
            return last ? this.$root.toDayjs(last.time).from(this.now) : "-";
        },

        stateLine() {
            const parts = [ this.dotState === "paused" ? this.$t("Paused") : this.status.text ];
            parts.push(this.$t("checkEverySecond", [ this.monitor.interval ]));
            return parts.filter(Boolean).join(" · ");
        },

        monitor() {
            let id = this.$route.params.id;
            return this.$root.monitorList[id];
        },

        /**
         * Get the count of children monitors for this group
         * @returns {number} Number of children monitors
         */
        childrenCount() {
            if (!this.monitor || this.monitor.type !== "group") {
                return 0;
            }
            const children = Object.values(this.$root.monitorList).filter((m) => m.parent === this.monitor.id);
            return children.length;
        },

        /**
         * Check if the monitor is a group and has children
         * @returns {boolean} True if monitor is a group with children
         */
        hasChildren() {
            return this.childrenCount > 0;
        },

        lastHeartBeat() {
            // Also trigger screenshot refresh here
            // eslint-disable-next-line vue/no-side-effects-in-computed-properties
            this.cacheTime = Date.now();

            if (this.monitor.id in this.$root.lastHeartbeatList && this.$root.lastHeartbeatList[this.monitor.id]) {
                return this.$root.lastHeartbeatList[this.monitor.id];
            }

            return {
                status: -1,
            };
        },

        ping() {
            if (this.lastHeartBeat.ping || this.lastHeartBeat.ping === 0) {
                return this.lastHeartBeat.ping;
            }

            return this.$t("notAvailableShort");
        },

        avgPing() {
            if (this.$root.avgPingList[this.monitor.id] || this.$root.avgPingList[this.monitor.id] === 0) {
                return this.$root.avgPingList[this.monitor.id];
            }

            return this.$t("notAvailableShort");
        },

        status() {
            if (this.$root.statusList[this.monitor.id]) {
                return this.$root.statusList[this.monitor.id];
            }

            return {};
        },

        /**
         * Maps the legacy Bootstrap-style status color to an AppBadge variant.
         * @returns {string} AppBadge variant name
         */
        statusBadgeVariant() {
            const map = {
                primary: "up",
                danger: "down",
                warning: "pending",
                maintenance: "maintenance",
                secondary: "neutral",
            };
            return map[this.status.color] || "neutral";
        },

        tlsInfo() {
            // Add: this.$root.tlsInfoList[this.monitor.id].certInfo
            // Fix: TypeError: Cannot read properties of undefined (reading 'validTo')
            // Reason: TLS Info object format is changed in 1.8.0, if for some reason, it cannot connect to the site after update to 1.8.0, the object is still in the old format.
            if (this.$root.tlsInfoList[this.monitor.id] && this.$root.tlsInfoList[this.monitor.id].certInfo) {
                return this.$root.tlsInfoList[this.monitor.id];
            }

            return null;
        },

        domainInfo() {
            return this.$root.domainInfoList[this.monitor.id] || null;
        },

        showCertInfoBox() {
            return this.tlsInfo != null && this.toggleCertInfoBox;
        },

        group() {
            return this.monitor.path.slice(0, -1).join(" / ");
        },

        pushURL() {
            return this.$root.baseURL + "/api/push/" + this.monitor.pushToken + "?status=up&msg=OK&ping=";
        },

        screenshotURL() {
            return getResBaseURL() + this.monitor.screenshot + "?time=" + this.cacheTime;
        },

        descriptionHTML() {
            if (this.monitor.description != null) {
                return DOMPurify.sanitize(marked(this.monitor.description));
            } else {
                return "";
            }
        },
    },

    watch: {
        page() {
            this.getEvents();
        },

        "monitor.id"() {
            this.points = [];
            this.page = 1;
            this.stateSince = null;
            this.getStateSince();
            this.getEvents();
            this.getMarkers();
            this.getRangeStats();
        },

        range(value) {
            if (value !== "custom") {
                this.$root.storage()["detail-range"] = value;
            }
            this.applyRange();
        },
        customRange() {
            this.applyRange();
        },
        statusFilter() {
            this.applyFilters();
        },
        search() {
            clearTimeout(this.searchTimer);
            this.searchTimer = setTimeout(this.applyFilters, 300);
        },
        "monitor.type"() {
            if (this.monitor && this.monitor.type === "push") {
                this.loadPushExample();
            }
        },
        "pushMonitor.currentExample"() {
            this.loadPushExample();
        },
    },

    mounted() {
        this.nowTimer = setInterval(() => {
            this.now = dayjs();
        }, 30000);
        const saved = this.$root.storage()["detail-range"];
        if (saved in RANGE_HOURS) {
            // The watcher fetches the data
            this.range = saved;
        } else {
            this.getEvents();
            this.getMarkers();
        }
        this.rangeTimer = setInterval(() => {
            if (this.range in RANGE_HOURS) {
                this.getRangeStats(true);
            }
        }, 5 * 60 * 1000);

        this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);
        this.getStateSince();

        if (this.monitor && this.monitor.type === "push") {
            if (this.lastHeartBeat.status === -1) {
                this.pushMonitor.showPushExamples = true;
            }
            this.loadPushExample();
        }
    },

    beforeUnmount() {
        clearInterval(this.nowTimer);
        clearInterval(this.rangeTimer);
        clearTimeout(this.searchTimer);
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);
    },

    methods: {
        getResBaseURL,

        /**
         * @param {object} incident Entry of the alarmState incidents
         * @returns {boolean} True while the incident is snoozed
         */
        isSnoozed(incident) {
            return Boolean(incident.snoozedUntil) && this.$root.toDayjs(incident.snoozedUntil).isAfter(this.now);
        },

        /**
         * Snooze the open incident of this monitor for one hour.
         * @returns {void}
         */
        snoozeIncident() {
            this.$root.getSocket().emit("snoozeIncident", this.unacknowledgedIncident.incidentKey, 60, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("Incident snoozed for 1 hour"));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Acknowledge the open incident of this monitor. The server's alarmState event hides the button afterwards.
         * @returns {void}
         */
        acknowledgeIncident() {
            this.$root.getSocket().emit("acknowledgeIncident", this.unacknowledgedIncident.incidentKey, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("Incident acknowledged"));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Human readable age of a heartbeat time ("5 minutes ago").
         * @param {string} time Heartbeat time
         * @returns {string} Relative time
         */
        relativeTime(time) {
            return this.$root.toDayjs(time).from(this.now);
        },

        /**
         * Request a test notification be sent for this monitor
         * @returns {void}
         */
        testNotification() {
            this.$root.getSocket().emit("testNotification", this.monitor.id);
            this.$root.toastSuccess("Test notification is requested.");
        },

        /**
         * Show dialog to confirm pause
         * @returns {void}
         */
        pauseDialog() {
            this.$refs.confirmPause.show();
        },

        /**
         * Resume this monitor
         * @returns {void}
         */
        resumeMonitor() {
            this.$root.getSocket().emit("resumeMonitor", this.monitor.id, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Request that this monitor is paused
         * @returns {void}
         */
        pauseMonitor() {
            this.$root.getSocket().emit("pauseMonitor", this.monitor.id, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Show dialog to confirm deletion
         * @returns {void}
         */
        deleteDialog() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Show Screenshot Dialog
         * @returns {void}
         */
        showScreenshotDialog() {
            this.$refs.screenshotDialog.show();
        },

        /**
         * Show dialog to confirm clearing events
         * @returns {void}
         */
        clearEventsDialog() {
            this.$refs.confirmClearEvents.show();
        },

        /**
         * Show dialog to confirm clearing heartbeats
         * @returns {void}
         */
        clearHeartbeatsDialog() {
            this.$refs.confirmClearHeartbeats.show();
        },

        /**
         * Request that this monitor is deleted
         * @returns {void}
         */
        deleteMonitor() {
            this.$root.deleteMonitor(this.monitor.id, this.deleteChildrenMonitors, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.$router.push("/dashboard");
                }
            });
        },

        /**
         * Request that this monitors events are cleared
         * @returns {void}
         */
        clearEvents() {
            this.$root.clearEvents(this.monitor.id, (res) => {
                if (res.ok) {
                    this.getEvents();
                } else {
                    toast.error(res.msg);
                }
            });
        },

        /**
         * Request that this monitors heartbeats are cleared
         * @returns {void}
         */
        clearHeartbeats() {
            this.$root.clearHeartbeats(this.monitor.id, (res) => {
                if (!res.ok) {
                    toast.error(res.msg);
                }
            });
        },

        /**
         * Return the correct title for the ping stat
         * @param {boolean} average Is the statistic an average?
         * @returns {string} Title formatted dependent on monitor type
         */
        pingTitle(average = false) {
            let translationPrefix = "";
            if (average) {
                translationPrefix = "Avg. ";
            }

            if (this.monitor.type === "http" || this.monitor.type === "keyword" || this.monitor.type === "json-query") {
                return this.$t(translationPrefix + "Response");
            }

            return this.$t(translationPrefix + "Ping");
        },

        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
        },

        /**
         * Filter and hide password in URL for display
         * @param {string} urlString URL to censor
         * @returns {string} Censored URL
         */
        filterPassword(urlString) {
            try {
                let parsedUrl = new URL(urlString);
                if (parsedUrl.password !== "") {
                    parsedUrl.password = "******";
                }
                return parsedUrl.toString();
            } catch (e) {
                // Handle SQL Server
                return urlString.replaceAll(/Password=(.+);/gi, "Password=******;");
            }
        },

        /**
         * Time range of the current selection.
         * @returns {?{from: number, to: number}} Unix seconds, or null for the live view and unfinished custom ranges
         */
        rangeBounds() {
            if (this.range === "custom") {
                const [ start, end ] = this.customRange || [];
                if (!start || !end) {
                    return null;
                }
                const day = (date) => dayjs.tz(dayjs(date).format("YYYY-MM-DD"), this.$root.timezone);
                return { from: day(start).startOf("day").unix(),
                    to: day(end).endOf("day").unix() };
            }
            const hours = RANGE_HOURS[this.range];
            if (!hours) {
                return null;
            }
            const to = dayjs().unix();
            return { from: to - hours * 3600,
                to };
        },

        /**
         * Reload the chart and events for the selected range.
         * @returns {void}
         */
        applyRange() {
            this.points = [];
            this.getMarkers();
            this.getRangeStats();
            this.applyFilters();
        },

        /**
         * Go back to the first page. The page watcher fetches when the page changes.
         * @returns {void}
         */
        applyFilters() {
            if (this.page === 1) {
                this.getEvents();
            } else {
                this.page = 1;
            }
        },

        /** @returns {void} */
        getMarkers() {
            // The live view shows the last beats, which are well within a day
            loadMarkers(this, { monitorId: this.monitor.id }, this.rangeHours || 24);
        },

        /**
         * Load the stat buckets of the selected range.
         * @param {boolean} silent Refresh without the loading blur
         * @returns {void}
         */
        getRangeStats(silent = false) {
            const bounds = this.rangeBounds();
            // Drop answers that arrive after the selection changed
            const request = (this.rangeRequest = (this.rangeRequest || 0) + 1);
            if (!this.monitor || !bounds) {
                this.chartLoading = false;
                return;
            }
            this.chartLoading = !silent;
            this.$root.getMonitorChartData(this.monitor.id, bounds.from, bounds.to, (res) => {
                if (request !== this.rangeRequest) {
                    return;
                }
                this.chartLoading = false;
                if (res.ok) {
                    this.points = res.data;
                    this.bucket = res.bucket;
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Load the current page of events matching the range and filters.
         * @returns {void}
         */
        getEvents() {
            if (!this.monitor) {
                return;
            }
            const request = (this.eventRequest = (this.eventRequest || 0) + 1);
            const filter = {
                ...this.rangeBounds(),
                status: this.statusFilter,
                search: this.search,
                offset: (this.page - 1) * this.perPage,
                limit: this.perPage,
            };
            this.$root.getSocket().emit("getMonitorEvents", this.monitor.id, filter, (res) => {
                if (request !== this.eventRequest) {
                    return;
                }
                if (res.ok) {
                    this.displayedRecords = res.data;
                    this.importantHeartBeatListLength = res.count;
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Load when the current state began: the time of the last state change.
         * @returns {void}
         */
        getStateSince() {
            const id = this.monitor?.id;
            if (!id) {
                return;
            }
            this.$root.getSocket().emit("getMonitorEvents", id, { offset: 0, limit: 1 }, (res) => {
                if (res.ok && id === this.monitor?.id) {
                    this.stateSince = res.data[0]?.time ?? null;
                }
            });
        },

        /**
         * Reloads the events when a new important heartbeat arrives, so filters still apply.
         * @param {object} heartbeat - The heartbeat object received.
         * @returns {void}
         */
        onNewImportantHeartbeat(heartbeat) {
            if (heartbeat.monitorID === this.monitor?.id) {
                this.stateSince = heartbeat.time;
            }
            if (heartbeat.monitorID === this.monitor?.id && this.page === 1) {
                this.getEvents();
            }
        },

        /**
         * Highlight the example code
         * @param {string} code Code
         * @returns {string} Highlighted code
         */
        pushExampleHighlighter(code) {
            return highlight(code, languages.js);
        },

        loadPushExample() {
            this.pushMonitor.code = "";
            this.$root.getSocket().emit("getPushExample", this.pushMonitor.currentExample, (res) => {
                let code = res.code
                    .replace("60", this.monitor.interval)
                    .replace("https://example.com/api/push/key?status=up&msg=OK&ping=", this.pushURL);
                this.pushMonitor.code = code;
            });
        },

        secondsToHumanReadableFormat(seconds) {
            return timeDurationFormatter.secondsToHumanReadableFormat(seconds);
        },
    },
};
</script>

<style scoped>
.ui-detail__id {
    margin-left: 0.5rem;
    font-size: var(--text-size-body-sm);
    font-weight: 400;
    color: var(--text-tertiary);
}

.ui-detail__description {
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-detail__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
}

.ui-detail__url {
    color: var(--color-accent-400);
    font-weight: 500;
    font-size: 0.875rem;
    margin-bottom: 1.25rem;
}

.ui-detail__url a {
    color: var(--color-accent-400);
}

.ui-detail__url .keyword {
    color: var(--text-primary);
    font-weight: 400;
}

.ui-detail__section {
    margin-top: 1rem;
}

.ui-detail__status-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
}

.ui-detail__hb {
    flex: 1;
    min-width: 0;
}

.ui-detail__status-badge {
    font-size: 0.875rem;
    padding: 0.375rem 1rem;
    flex-shrink: 0;
}

.ui-detail__link {
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-detail__link:hover {
    text-decoration: underline;
}

.ui-detail__push-examples {
    margin-top: 0.875rem;
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
}

.ui-detail__code-editor {
    border-radius: var(--radius-control);
    overflow: hidden;
}

.ui-detail__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
    gap: 0.875rem;
    margin-top: var(--space-4);
}

.ui-detail__stats :deep(.ui-stat__value) {
    white-space: nowrap;
}

.ui-detail__cert-warn {
    margin-left: 0.25rem;
    color: var(--color-pending);
}

.ui-detail__screenshot-wrap {
    display: flex;
}

.ui-detail__screenshot {
    width: 100%;
    max-width: 32rem;
    border-radius: var(--radius-control);
    cursor: zoom-in;
}

.ui-detail__range {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1rem;
}

.ui-detail__range :deep(.ui-seg),
.ui-detail__filters :deep(.ui-seg) {
    flex-wrap: wrap;
}

.ui-detail__dates {
    width: 17rem;
    max-width: 100%;
}

.ui-detail__summary {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}

.ui-detail__filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
}

.ui-detail__search {
    width: 16rem;
    max-width: 100%;
}

.ui-detail__table-card {
    padding-top: 0.75rem;
}

.ui-detail__table-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.75rem;
}

.ui-detail__table-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-detail__msg {
    color: var(--text-secondary);
}

.ui-detail__table-scroll {
    margin: 0 -0.75rem;
    overflow-x: auto;
}

.ui-detail__table {
    width: 100%;
    min-width: 28rem;
    border-collapse: collapse;
    font-size: 0.8125rem;
}

.ui-detail__table th {
    text-align: left;
    padding: 0.5rem 0.75rem;
    font-weight: 500;
    color: var(--text-tertiary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-detail__table td {
    padding: 0.625rem 0.75rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-detail__table tbody tr:hover td {
    background-color: var(--surface-hover);
}

.ui-detail__table-empty {
    text-align: center;
    color: var(--text-tertiary);
}

.ui-detail__pagination {
    display: flex;
    justify-content: center;
    margin-top: 0.75rem;
}

</style>
