<template>
    <transition name="slide-fade" appear>
        <div v-if="monitor" class="ui-detail">
            <router-link v-if="group !== ''" class="ui-detail__group-link" :to="monitorURL(monitor.parent)">
                {{ group }}
            </router-link>
            <h1 class="ui-detail__title">
                {{ monitor.name }}
                <span class="ui-detail__id">#{{ monitor.id }}</span>
            </h1>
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

            <div class="ui-detail__actions">
                <AppButton v-if="monitor.active" variant="secondary" @click="pauseDialog">
                    <template #icon>
                        <font-awesome-icon icon="pause" />
                    </template>
                    {{ $t("Pause") }}
                </AppButton>
                <AppButton
                    v-if="!monitor.active"
                    variant="primary"
                    :disabled="monitor.forceInactive"
                    @click="resumeMonitor"
                >
                    <template #icon>
                        <font-awesome-icon icon="play" />
                    </template>
                    {{ $t("Resume") }}
                </AppButton>
                <router-link :to="'/edit/' + monitor.id">
                    <AppButton variant="secondary">
                        <template #icon>
                            <font-awesome-icon icon="edit" />
                        </template>
                        {{ $t("Edit") }}
                    </AppButton>
                </router-link>
                <router-link :to="'/clone/' + monitor.id">
                    <AppButton variant="secondary">
                        <template #icon>
                            <font-awesome-icon icon="clone" />
                        </template>
                        {{ $t("Clone") }}
                    </AppButton>
                </router-link>
                <AppButton variant="danger" @click="deleteDialog">
                    <template #icon>
                        <font-awesome-icon icon="trash" />
                    </template>
                    {{ $t("Delete") }}
                </AppButton>
            </div>

            <AppCard class="ui-detail__status-card">
                <div class="ui-detail__status-row">
                    <div class="ui-detail__hb">
                        <HeartbeatBar :monitor-id="monitor.id" />
                        <span class="ui-detail__interval">
                            {{ $t("checkEverySecond", [monitor.interval]) }} ({{
                                secondsToHumanReadableFormat(monitor.interval)
                            }})
                        </span>
                    </div>
                    <AppBadge :variant="statusBadgeVariant" class="ui-detail__status-badge" data-testid="monitor-status">
                        {{ status.text }}
                    </AppBadge>
                </div>
            </AppCard>

            <!-- Push Examples -->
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
            <AppCard class="ui-detail__section">
                <div class="ui-detail__stats">
                    <div v-if="monitor.type !== 'group'" class="ui-detail__stat">
                        <h4>{{ pingTitle() }}</h4>
                        <p>({{ $t("Current") }})</p>
                        <span class="ui-detail__stat-value">
                            <a href="#" class="ui-detail__link" @click.prevent="showPingChartBox = !showPingChartBox">
                                <CountUp :value="ping" />
                            </a>
                        </span>
                    </div>
                    <div v-if="monitor.type !== 'group'" class="ui-detail__stat">
                        <h4>{{ pingTitle(true) }}</h4>
                        <p>({{ $t("hours", 24) }})</p>
                        <span class="ui-detail__stat-value">
                            <CountUp :value="avgPing" />
                        </span>
                    </div>

                    <!-- Uptime (24-hour) -->
                    <div class="ui-detail__stat">
                        <h4>{{ $t("Uptime") }}</h4>
                        <p>({{ $t("hours", 24) }})</p>
                        <span class="ui-detail__stat-value">
                            <Uptime :monitor="monitor" type="24" />
                        </span>
                    </div>

                    <!-- Uptime (30-day) -->
                    <div class="ui-detail__stat">
                        <h4>{{ $t("Uptime") }}</h4>
                        <p>({{ $t("days", 30) }})</p>
                        <span class="ui-detail__stat-value">
                            <Uptime :monitor="monitor" type="720" />
                        </span>
                    </div>

                    <!-- Uptime (1-year) -->
                    <div class="ui-detail__stat">
                        <h4>{{ $t("Uptime") }}</h4>
                        <p>({{ $t("years", 1) }})</p>
                        <span class="ui-detail__stat-value">
                            <Uptime :monitor="monitor" type="1y" />
                        </span>
                    </div>

                    <div v-if="tlsInfo" class="ui-detail__stat">
                        <h4>{{ $t("Cert Exp.") }}</h4>
                        <p>(<Datetime :value="tlsInfo.certInfo.validTo" date-only />)</p>
                        <span class="ui-detail__stat-value">
                            <a href="#" class="ui-detail__link" @click.prevent="toggleCertInfoBox = !toggleCertInfoBox">
                                {{ $t("days", tlsInfo.certInfo.daysRemaining) }}
                            </a>
                            <font-awesome-icon
                                v-if="tlsInfo.hostnameMatchMonitorUrl === false"
                                class="ui-detail__cert-warn"
                                icon="exclamation-triangle"
                                :title="$t('certHostnameMismatch')"
                            />
                        </span>
                    </div>
                    <div v-if="domainInfo" class="ui-detail__stat">
                        <h4>{{ $t("labelDomainExpiry") }}</h4>
                        <p>(<Datetime :value="domainInfo.expiresOn" date-only />)</p>
                        <span class="ui-detail__stat-value">
                            {{ $t("days", domainInfo.daysRemaining) }}
                        </span>
                    </div>
                </div>
            </AppCard>

            <!-- Cert Info Box -->
            <transition name="slide-fade" appear>
                <AppCard v-if="showCertInfoBox" class="ui-detail__section">
                    <certificate-info :certInfo="tlsInfo.certInfo" :valid="tlsInfo.valid" />
                </AppCard>
            </transition>

            <!-- Ping Chart -->
            <AppCard v-if="showPingChartBox" class="ui-detail__section">
                <PingChart :monitor-id="monitor.id" />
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
                    <AppDropdownMenu align="end">
                        <template #trigger>
                            <span>
                                <AppButton variant="danger" size="sm">
                                    <template #icon>
                                        <font-awesome-icon icon="trash" />
                                    </template>
                                    {{ $t("Clear Data") }}
                                </AppButton>
                            </span>
                        </template>
                        <AppMenuItem @select="clearEventsDialog">
                            {{ $t("Events") }}
                        </AppMenuItem>
                        <AppMenuItem @select="clearHeartbeatsDialog">
                            {{ $t("Heartbeats") }}
                        </AppMenuItem>
                    </AppDropdownMenu>
                </div>
                <table class="ui-detail__table">
                    <thead>
                        <tr>
                            <th>{{ $t("Status") }}</th>
                            <th>{{ $t("DateTime") }}</th>
                            <th>{{ $t("Message") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="(beat, index) in displayedRecords" :key="index">
                            <td><Status :status="beat.status" /></td>
                            <td>
                                <Datetime :value="beat.time" />
                            </td>
                            <td>{{ beat.msg }}</td>
                        </tr>

                        <tr v-if="importantHeartBeatListLength === 0">
                            <td colspan="3" class="ui-detail__table-empty">
                                {{ $t("No important events") }}
                            </td>
                        </tr>
                    </tbody>
                </table>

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
import { useToast } from "vue-toastification";
const toast = useToast();
import Confirm from "../components/Confirm.vue";
import HeartbeatBar from "../components/HeartbeatBar.vue";
import Status from "../components/Status.vue";
import Datetime from "../components/Datetime.vue";
import CountUp from "../components/CountUp.vue";
import Uptime from "../components/Uptime.vue";
import Pagination from "v-pagination-3";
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
import "vue-prism-editor/dist/prismeditor.min.css";
import ScreenshotDialog from "../components/ScreenshotDialog.vue";

export default {
    components: {
        Uptime,
        CountUp,
        Datetime,
        HeartbeatBar,
        Confirm,
        Status,
        Pagination,
        PingChart,
        Tag,
        CertificateInfo,
        PrismEditor,
        ScreenshotDialog,
    },
    data() {
        return {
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
            displayedRecords: [],
            pushMonitor: {
                showPushExamples: false,
                currentExample: "javascript-fetch",
                code: "",
            },
            deleteChildrenMonitors: false,
        };
    },
    computed: {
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
        page(to) {
            this.getImportantHeartbeatListPaged();
        },

        monitor(to) {
            this.getImportantHeartbeatListLength();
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
        this.getImportantHeartbeatListLength();

        this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);

        if (this.monitor && this.monitor.type === "push") {
            if (this.lastHeartBeat.status === -1) {
                this.pushMonitor.showPushExamples = true;
            }
            this.loadPushExample();
        }
    },

    beforeUnmount() {
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);
    },

    methods: {
        getResBaseURL,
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
                    this.getImportantHeartbeatListLength();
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
         * Retrieves the length of the important heartbeat list for this monitor.
         * @returns {void}
         */
        getImportantHeartbeatListLength() {
            if (this.monitor) {
                this.$root.getSocket().emit("monitorImportantHeartbeatListCount", this.monitor.id, (res) => {
                    if (res.ok) {
                        this.importantHeartBeatListLength = res.count;
                        this.getImportantHeartbeatListPaged();
                    }
                });
            }
        },

        /**
         * Retrieves the important heartbeat list for the current page.
         * @returns {void}
         */
        getImportantHeartbeatListPaged() {
            if (this.monitor) {
                const offset = (this.page - 1) * this.perPage;
                this.$root
                    .getSocket()
                    .emit("monitorImportantHeartbeatListPaged", this.monitor.id, offset, this.perPage, (res) => {
                        if (res.ok) {
                            this.displayedRecords = res.data;
                        }
                    });
            }
        },

        /**
         * Updates the displayed records when a new important heartbeat arrives.
         * @param {object} heartbeat - The heartbeat object received.
         * @returns {void}
         */
        onNewImportantHeartbeat(heartbeat) {
            if (heartbeat.monitorID === this.monitor?.id) {
                if (this.page === 1) {
                    this.displayedRecords.unshift(heartbeat);
                    if (this.displayedRecords.length > this.perPage) {
                        this.displayedRecords.pop();
                    }
                    this.importantHeartBeatListLength += 1;
                }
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
.ui-detail__group-link {
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-detail__title {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0.25rem 0 0.5rem;
}

.ui-detail__id {
    font-size: 0.75rem;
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

.ui-detail__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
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

.ui-detail__interval {
    display: block;
    margin-top: 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-tertiary);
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
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    gap: 1.25rem;
    text-align: center;
}

.ui-detail__stat h4 {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin: 0;
}

.ui-detail__stat p {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    margin: 0.125rem 0 0.375rem;
}

.ui-detail__stat-value {
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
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

.ui-detail__table-card {
    padding-top: 0.75rem;
}

.ui-detail__table-header {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 0.75rem;
}

.ui-detail__table {
    width: 100%;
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

@media (max-width: 450px) {
    .ui-detail__actions {
        width: 100%;
    }

    .ui-detail__actions > * {
        flex: 1;
    }
}
</style>
