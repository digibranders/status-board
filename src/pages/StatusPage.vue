<template>
    <StatusPageUnlock v-if="locked" :slug="slug" />
    <div v-else-if="loadedTheme" class="ui-statuspage__container">
        <!-- Sidebar for edit mode -->
        <div v-if="enableEditMode" class="sidebar" data-testid="edit-sidebar">
            <div class="sidebar-body">
                <section class="ui-sb-group">
                    <h2 class="ui-sb-group__title">{{ $t("Page") }}</h2>
                <div class="my-3">
                    <AppInput id="slug" v-model="config.slug" type="text" :label="$t('Slug')">
                        <template #prefix>/status/</template>
                    </AppInput>
                </div>

                <div class="my-3">
                    <AppInput id="title" v-model="config.title" type="text" :label="$t('Title')" />
                </div>

                <!-- Description -->
                <div class="my-3">
                    <AppTextarea
                        id="description"
                        v-model="config.description"
                        :label="$t('Description')"
                        :help="$t('markdownSupported')"
                        data-testid="description-input"
                    />
                </div>

                <!-- Footer Text -->
                <div class="my-3">
                    <AppTextarea
                        id="footer-text"
                        v-model="config.footerText"
                        :label="$t('Footer Text')"
                        :help="$t('markdownSupported')"
                        data-testid="footer-text-input"
                    />
                </div>

                </section>

                <section class="ui-sb-group">
                    <h2 class="ui-sb-group__title">{{ $t("Display") }}</h2>
                <div class="my-3">
                    <AppInput
                        id="auto-refresh-interval"
                        v-model="config.autoRefreshInterval"
                        type="number"
                        :label="$t('Refresh Interval')"
                        :min="5"
                        :help="$t('Refresh Interval Description', [config.autoRefreshInterval])"
                        data-testid="refresh-interval-input"
                    />
                </div>

                <div class="my-3">
                    <AppSelect
                        id="switch-theme"
                        v-model="config.theme"
                        :label="$t('Theme')"
                        data-testid="theme-select"
                        :options="[
                            { value: 'auto', label: $t('Auto') },
                            { value: 'light', label: $t('Light') },
                            { value: 'dark', label: $t('Dark') },
                        ]"
                    />
                </div>

                <div class="my-3">
                    <AppSwitch v-model="config.showTags" data-testid="show-tags-checkbox">
                        {{ $t("Show Tags") }}
                    </AppSwitch>
                </div>

                <!-- Show Powered By -->
                <div class="my-3">
                    <AppSwitch v-model="config.showPoweredBy" data-testid="show-powered-by-checkbox">
                        {{ $t("Show Powered By") }}
                    </AppSwitch>
                </div>

                <!-- Show certificate expiry -->
                <div class="my-3">
                    <AppSwitch v-model="config.showCertificateExpiry" data-testid="show-certificate-expiry-checkbox">
                        {{ $t("showCertificateExpiry") }}
                    </AppSwitch>
                </div>

                <div class="my-3">
                    <AppSwitch v-model="config.showDailyBars">{{ $t("showDailyBars") }}</AppSwitch>
                </div>

                <!-- Show only last heartbeat -->
                <div class="my-3">
                    <AppSwitch v-model="config.showOnlyLastHeartbeat">
                        {{ $t("showOnlyLastHeartbeat") }}
                    </AppSwitch>
                </div>

                </section>

                <section class="ui-sb-group">
                    <h2 class="ui-sb-group__title">{{ $t("pageAccess") }}</h2>
                    <div class="my-3">
                        <AppSwitch v-model="config.hasPassword">{{ $t("pageNeedsPassword") }}</AppSwitch>
                    </div>
                    <div v-if="config.hasPassword" class="my-3">
                        <AppInput
                            v-model="config.password"
                            type="password"
                            autocomplete="new-password"
                            :label="$t('Password')"
                            :help="$t('pagePasswordHelp')"
                        />
                    </div>
                    <div class="my-3">
                        <AppSwitch v-model="config.allowSubscribe">{{ $t("pageAllowSubscribe") }}</AppSwitch>
                    </div>
                </section>

                <details class="ui-sb-group ui-sb-details">
                    <summary class="ui-sb-details__summary">{{ $t("Advanced") }}</summary>
                <!-- Domain Name List -->
                <div class="my-3">
                    <label class="form-label">
                        {{ $t("Domain Names") }}
                        <button
                            class="ui-icon-btn"
                            :aria-label="$t('Add a domain')"
                            @click="addDomainField"
                        >
                            <font-awesome-icon icon="plus-circle" class="action ui-icon-accent" />
                        </button>
                    </label>

                    <ul class="domain-name-list">
                        <li v-for="(domain, index) in config.domainNameList" :key="index" class="domain-name-list__item">
                            <input
                                v-model="config.domainNameList[index]"
                                type="text"
                                class="no-bg domain-input"
                                placeholder="example.com"
                            />
                            <button
                                class="ui-icon-btn"
                                :aria-label="$t('Remove domain', [domain])"
                                @click="removeDomain(index)"
                            >
                                <font-awesome-icon icon="times" class="action remove ms-2 me-3 text-danger" />
                            </button>
                        </li>
                    </ul>
                </div>

                <!-- Analytics -->

                <div class="my-3">
                    <AppSelect
                        id="analyticsType"
                        v-model="config.analyticsType"
                        :label="$t('Analytics Type')"
                        data-testid="analytics-type-select"
                        :options="[
                            { value: null, label: $t('None') },
                            { value: 'google', label: 'Google' },
                            { value: 'umami', label: 'Umami' },
                            { value: 'plausible', label: 'Plausible' },
                            { value: 'matomo', label: 'Matomo' },
                            { value: 'rybbit', label: 'Rybbit' },
                        ]"
                    />
                </div>

                <div v-if="!!config.analyticsType" class="my-3">
                    <AppInput
                        id="analyticsId"
                        v-model="config.analyticsId"
                        type="text"
                        :label="$t('Analytics ID')"
                        data-testid="analytics-id-input"
                    />
                </div>

                <div v-if="!!config.analyticsType && config.analyticsType !== 'google'" class="my-3">
                    <AppInput
                        id="analyticsScriptUrl"
                        v-model="config.analyticsScriptUrl"
                        type="url"
                        :label="$t('Analytics Script URL')"
                        data-testid="analytics-script-url-input"
                    />
                </div>

                <!-- RSS Title -->
                <div class="my-3">
                    <AppInput
                        id="rss-title"
                        v-model="config.rssTitle"
                        type="text"
                        :label="$t('RSS Title')"
                        :help="$t('Leave blank to use status page title')"
                        data-testid="rss-title-input"
                    />
                </div>

                <div class="my-3">
                    <AppTextarea
                        :model-value="embedCode"
                        :label="$t('pageEmbed')"
                        :help="$t('pageEmbedHelp')"
                        :rows="3"
                        readonly
                    />
                </div>

                <!-- Custom CSS -->
                <div class="my-3">
                    <div class="mb-1">{{ $t("Custom CSS") }}</div>
                    <prism-editor
                        v-model="config.customCSS"
                        class="css-editor"
                        data-testid="custom-css-input"
                        :highlight="highlighter"
                        line-numbers
                    ></prism-editor>
                </div>

                </details>

                <div class="danger-zone">
                    <AppButton variant="danger" @click="deleteDialog">
                        <template #icon>
                            <font-awesome-icon icon="trash" />
                        </template>
                        {{ $t("Delete") }}
                    </AppButton>
                </div>
            </div>

            <!-- Sidebar Footer -->
            <div class="sidebar-footer">
                <AppButton variant="primary" :disabled="loading" :loading="loading" data-testid="save-button" @click="save">
                    <template #icon>
                        <font-awesome-icon icon="save" />
                    </template>
                    {{ $t("Save") }}
                </AppButton>

                <AppButton variant="secondary" @click="discard">
                    <template #icon>
                        <font-awesome-icon icon="undo" />
                    </template>
                    {{ $t("Discard") }}
                </AppButton>
            </div>
        </div>

        <!-- Main Status Page -->
        <div :class="{ edit: enableEditMode }" class="main">
            <!-- Logo & Title -->
            <h1 class="mb-4 title-flex">
                <!-- Logo -->
                <span
                    class="logo-wrapper"
                    :role="editMode ? 'button' : undefined"
                    :tabindex="editMode ? 0 : undefined"
                    :aria-label="editMode ? $t('Upload logo') : undefined"
                    @click="showImageCropUploadMethod"
                    @keydown.enter.prevent="showImageCropUploadMethod"
                >
                    <button
                        v-if="editMode"
                        type="button"
                        class="ui-icon-btn small-reset-btn reset-top-left"
                        :aria-label="$t('Reset to default')"
                        @click.stop="resetToDefaultImage"
                    >
                        <font-awesome-icon icon="times" class="text-danger" />
                    </button>
                    <img :src="logoURL" alt class="logo me-2" :class="logoClass" />
                    <font-awesome-icon v-if="enableEditMode" class="icon-upload" icon="upload" />
                </span>

                <!-- Uploader -->
                <!--    url="/api/status-page/upload-logo" -->
                <ImageCropUpload
                    v-model="showImageCropUpload"
                    field="img"
                    :width="128"
                    :height="128"
                    :langType="$i18n.locale"
                    img-format="png"
                    :noCircle="true"
                    :noSquare="false"
                    @crop-success="cropSuccess"
                />

                <!-- Title -->
                <Editable v-model="config.title" tag="span" :contenteditable="editMode" :noNL="true" />
            </h1>

            <!-- Admin functions -->
            <div v-if="authenticated" class="mb-2 ui-status-page__admin-actions">
                <div v-if="!enableEditMode" class="ui-status-page__admin-actions">
                    <AppButton variant="primary" data-testid="edit-button" @click="edit">
                        <template #icon>
                            <font-awesome-icon icon="edit" />
                        </template>
                        {{ $t("Edit Status Page") }}
                    </AppButton>

                    <AppButton variant="secondary" to="/manage-status-page">
                        <template #icon>
                            <font-awesome-icon icon="tachometer-alt" />
                        </template>
                        {{ $t("Go to Dashboard") }}
                    </AppButton>
                </div>

                <div v-else>
                    <AppButton variant="primary" data-testid="create-incident-button" @click="createIncident">
                        <template #icon>
                            <font-awesome-icon icon="bullhorn" />
                        </template>
                        {{ $t("Create Incident") }}
                    </AppButton>
                </div>
            </div>

            <!-- Incident Edit Form -->
            <IncidentEditForm
                v-if="
                    editIncidentMode &&
                    incident !== null &&
                    (!incident.id || !activeIncidents.some((i) => i.id === incident.id))
                "
                v-model="incident"
                @post="postIncident"
                @cancel="cancelIncident"
            />

            <!-- Active Pinned Incidents -->
            <template v-for="activeIncident in activeIncidents" :key="activeIncident.id">
                <!-- Edit mode for this specific incident -->
                <IncidentEditForm
                    v-if="editIncidentMode && incident !== null && incident.id === activeIncident.id"
                    v-model="incident"
                    @post="postIncident"
                    @cancel="cancelIncident"
                />

                <!-- Display mode for this incident -->
                <div
                    v-else
                    class="ui-notice mb-4 incident"
                    role="alert"
                    :class="`ui-notice--${noticeTone(activeIncident.style)}`"
                    data-testid="incident"
                >
                    <h4 class="alert-heading" data-testid="incident-title">{{ activeIncident.title }}</h4>
                    <!-- eslint-disable vue/no-v-html -->
                    <div
                        class="content"
                        data-testid="incident-content"
                        v-html="getIncidentHTML(activeIncident.content)"
                    ></div>
                    <!-- eslint-enable vue/no-v-html -->
                    <StatusUpdates :updates="activeIncident.updates" />

                    <!-- Incident Date -->
                    <div class="date mt-3">
                        {{
                            $t("dateCreatedAtFromNow", {
                                date: $root.datetime(activeIncident.createdDate),
                                fromNow: dateFromNow(activeIncident.createdDate),
                            })
                        }}
                        <br />
                        <span v-if="activeIncident.lastUpdatedDate">
                            {{
                                $t("lastUpdatedAtFromNow", {
                                    date: $root.datetime(activeIncident.lastUpdatedDate),
                                    fromNow: dateFromNow(activeIncident.lastUpdatedDate),
                                })
                            }}
                        </span>
                    </div>

                    <StatusUpdateForm
                        v-if="editMode && updatingId === activeIncident.id"
                        :current="activeIncident.state"
                        :saving="updateSaving"
                        @post="postUpdate(activeIncident, $event)"
                        @cancel="updatingId = null"
                    />
                    <div v-else-if="editMode" class="mt-3 ui-status-page__incident-actions">
                        <AppButton variant="primary" size="sm" @click="updatingId = activeIncident.id">
                            <template #icon>
                                <font-awesome-icon icon="bullhorn" />
                            </template>
                            {{ $t("Post update") }}
                        </AppButton>
                        <AppButton variant="secondary" size="sm" @click="resolveIncident(activeIncident)">
                            <template #icon>
                                <font-awesome-icon icon="check" />
                            </template>
                            {{ $t("Resolve") }}
                        </AppButton>
                        <AppButton variant="secondary" size="sm" @click="editIncident(activeIncident)">
                            <template #icon>
                                <font-awesome-icon icon="edit" />
                            </template>
                            {{ $t("Edit") }}
                        </AppButton>
                        <AppButton
                            variant="secondary"
                            size="sm"
                            @click="$refs.incidentManageModal.showDelete(activeIncident)"
                        >
                            <template #icon>
                                <font-awesome-icon icon="unlink" />
                            </template>
                            {{ $t("Delete") }}
                        </AppButton>
                    </div>
                </div>
            </template>

            <!-- Overall Status -->
            <AppCard class="overall-status mb-4" :class="`ui-status-page__banner--${overallTone}`">
                <div v-if="Object.keys($root.publicMonitorList).length === 0 && loadedData" class="ui-status-page__overall">
                    <font-awesome-icon icon="question-circle" class="unknown" />
                    {{ $t("No Services") }}
                </div>

                <template v-else>
                    <div v-if="allUp" class="ui-status-page__overall">
                        <font-awesome-icon icon="check-circle" class="ok" />
                        {{ $t("All Systems Operational") }}
                    </div>

                    <div v-else-if="partialDown" class="ui-status-page__overall">
                        <font-awesome-icon icon="exclamation-circle" class="warning" />
                        {{ $t("Partially Degraded Service") }}
                    </div>

                    <div v-else-if="allDown" class="ui-status-page__overall">
                        <font-awesome-icon icon="times-circle" class="danger" />
                        {{ $t("Degraded Service") }}
                    </div>

                    <div v-else-if="isMaintenance" class="ui-status-page__overall">
                        <font-awesome-icon icon="wrench" class="status-maintenance" />
                        {{ $t("maintenanceStatus-under-maintenance") }}
                    </div>

                    <div v-else class="ui-status-page__overall">
                        <font-awesome-icon icon="question-circle" class="unknown" />
                    </div>
                </template>
            </AppCard>

            <!-- Maintenance -->
            <template v-if="maintenanceList.length > 0">
                <div
                    v-for="maintenance in maintenanceList"
                    :key="maintenance.id"
                    class="ui-notice ui-notice--maintenance mb-4 mt-4"
                    role="alert"
                >
                    <h4 class="alert-heading">{{ maintenance.title }}</h4>
                    <!-- eslint-disable-next-line vue/no-v-html-->
                    <div class="content" v-html="maintenanceHTML(maintenance.description)"></div>
                    <MaintenanceTime :maintenance="maintenance" />
                </div>
            </template>

            <!-- Description -->
            <strong v-if="editMode">{{ $t("Description") }}:</strong>
            <Editable
                v-if="enableEditMode"
                v-model="config.description"
                :contenteditable="editMode"
                tag="div"
                class="mb-4 description"
                data-testid="description-editable"
            />
            <!-- eslint-disable vue/no-v-html-->
            <div
                v-if="!enableEditMode"
                class="ui-status-page__rich-text"
                data-testid="description"
                v-html="descriptionHTML"
            ></div>
            <!-- eslint-enable vue/no-v-html-->

            <div v-if="editMode" class="mb-4">
                <div>
                    <AppButton variant="primary" data-testid="add-group-button" @click="addGroup">
                        <template #icon>
                            <font-awesome-icon icon="plus" />
                        </template>
                        {{ $t("Add Group") }}
                    </AppButton>
                </div>

                <div class="mt-3">
                    <div v-if="sortedMonitorList.length > 0 && loadedData">
                        <AppCombobox
                            v-model="selectedMonitor"
                            :options="sortedMonitorList.map((m) => ({ value: m, label: m.pathName }))"
                            :label="$t('Add a monitor') + ':'"
                            :placeholder="$t('Add a monitor')"
                            data-testid="monitor-select"
                        />
                    </div>
                    <div v-else class="text-center">
                        {{ $t("No monitors available.") }}
                        <router-link to="/add">{{ $t("Add one") }}</router-link>
                    </div>
                </div>
            </div>

            <div class="mb-4">
                <EmptyState
                    v-if="$root.publicGroupList.length === 0 && loadedData"
                    icon="stream"
                    :title="$t('statusPageNothing')"
                />

                <PublicGroupList
                    :edit-mode="enableEditMode"
                    :show-tags="config.showTags"
                    :show-certificate-expiry="config.showCertificateExpiry"
                    :show-only-last-heartbeat="config.showOnlyLastHeartbeat"
                    :daily="config.showDailyBars ? dailyList : null"
                />
            </div>

            <StatusPageSubscribe v-if="config.allowSubscribe && !enableEditMode" :slug="slug" />

            <!-- Past Incidents -->
            <div v-if="pastIncidentCount > 0" class="past-incidents-section mb-4">
                <h2 class="past-incidents-title mb-3">
                    {{ $t("Past Incidents") }}
                </h2>

                <div class="past-incidents-content">
                    <div
                        v-for="(dateGroup, dateKey) in groupedIncidentHistory"
                        :key="dateKey"
                        class="incident-date-group mb-4"
                    >
                        <h4 class="incident-date-header">{{ dateKey }}</h4>
                        <AppCard class="incident-list-box">
                            <IncidentHistory
                                :incidents="dateGroup"
                                :edit-mode="enableEditMode"
                                :loading="incidentHistoryLoading"
                                @edit-incident="$refs.incidentManageModal.showEdit($event)"
                                @delete-incident="$refs.incidentManageModal.showDelete($event)"
                                @resolve-incident="resolveIncident"
                            />
                        </AppCard>
                    </div>

                    <div v-if="incidentHistoryHasMore" class="load-more-controls d-flex justify-content-center mt-3">
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :loading="incidentHistoryLoading"
                            :disabled="incidentHistoryLoading"
                            @click="loadMoreIncidentHistory"
                        >
                            {{ $t("Load More") }}
                        </AppButton>
                    </div>
                </div>
            </div>

            <!-- Incident Manage Modal -->
            <IncidentManageModal
                v-if="enableEditMode"
                ref="incidentManageModal"
                :slug="slug"
                @incident-updated="loadIncidentHistory"
            />

            <footer class="mt-5 mb-4">
                <div class="custom-footer-text text-start">
                    <strong v-if="enableEditMode">{{ $t("Custom Footer") }}:</strong>
                </div>
                <Editable
                    v-if="enableEditMode"
                    v-model="config.footerText"
                    tag="div"
                    :contenteditable="enableEditMode"
                    :noNL="false"
                    class="ui-status-page__rich-text"
                    data-testid="custom-footer-editable"
                />
                <!-- eslint-disable vue/no-v-html-->
                <div
                    v-if="!enableEditMode"
                    class="ui-status-page__rich-text"
                    data-testid="footer-text"
                    v-html="footerHTML"
                ></div>
                <!-- eslint-enable vue/no-v-html-->

                <p v-if="config.showPoweredBy" data-testid="powered-by">
                    {{ $t("Powered by") }} Statusboard
                </p>

                <div class="refresh-info mb-2">
                    <div>{{ $t("lastUpdatedAt", { date: lastUpdateTimeDisplay }) }}</div>
                    <div data-testid="update-countdown-text">
                        {{ $t("statusPageRefreshIn", [updateCountdownText]) }}
                    </div>
                </div>
            </footer>
        </div>

        <Confirm
            ref="confirmDelete"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="deleteStatusPage"
        >
            {{ $t("deleteStatusPageMsg") }}
        </Confirm>

        <component is="style" v-if="config.customCSS" type="text/css">
            {{ config.customCSS }}
        </component>
    </div>
</template>

<script>
import axios from "axios";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import Favico from "favico.js";
// import highlighting library (you can use any library you want just return html string)
import { highlight, languages } from "prismjs/components/prism-core";
import "prismjs/components/prism-css";
import "prismjs/themes/prism-tomorrow.css"; // import syntax highlighting styles
import ImageCropUpload from "vue-image-crop-upload";
// import Prism Editor
import { PrismEditor } from "vue-prism-editor";
import "vue-prism-editor/dist/prismeditor.min.css"; // import the styles somewhere
import { useToast } from "vue-toastification";
import { marked } from "marked";
import DOMPurify from "dompurify";
import Confirm from "../components/Confirm.vue";
import PublicGroupList from "../components/PublicGroupList.vue";
import MaintenanceTime from "../components/MaintenanceTime.vue";
import IncidentHistory from "../components/IncidentHistory.vue";
import IncidentManageModal from "../components/IncidentManageModal.vue";
import IncidentEditForm from "../components/IncidentEditForm.vue";
import StatusPageSubscribe from "../components/StatusPageSubscribe.vue";
import StatusPageUnlock from "../components/StatusPageUnlock.vue";
import StatusUpdateForm from "../components/StatusUpdateForm.vue";
import StatusUpdates from "../components/StatusUpdates.vue";
import { getResBaseURL } from "../util-frontend";
import { authClient } from "../auth-client";
import {
    STATUS_PAGE_ALL_DOWN,
    STATUS_PAGE_ALL_UP,
    STATUS_PAGE_MAINTENANCE,
    STATUS_PAGE_PARTIAL_DOWN,
    UP,
    MAINTENANCE,
} from "../util.ts";

const toast = useToast();
dayjs.extend(duration);

const leavePageMsg = "Do you really want to leave? you have unsaved changes!";

// eslint-disable-next-line no-unused-vars
let feedInterval;

const favicon = new Favico({
    animation: "none",
});

export default {
    _authPromise: null,

    components: {
        PublicGroupList,
        ImageCropUpload,
        Confirm,
        PrismEditor,
        MaintenanceTime,
        IncidentHistory,
        IncidentManageModal,
        IncidentEditForm,
        StatusPageSubscribe,
        StatusPageUnlock,
        StatusUpdateForm,
        StatusUpdates,
    },

    // Leave Page for vue route change
    beforeRouteLeave(to, from, next) {
        if (this.editMode) {
            const answer = window.confirm(leavePageMsg);
            if (answer) {
                next();
            } else {
                next(false);
            }
        }
        next();
    },

    props: {
        /** Override for the status page slug */
        overrideSlug: {
            type: String,
            required: false,
            default: null,
        },
    },

    data() {
        return {
            slug: null,
            enableEditMode: false,
            enableEditIncidentMode: false,
            authenticated: false,
            config: {
                analyticsType: null,
            },
            selectedMonitor: null,
            incident: null,
            previousIncident: null,
            showImageCropUpload: false,
            imgDataUrl: "/icon.svg",
            loadedTheme: false,
            loadedData: false,
            baseURL: "",
            clickedEditButton: false,
            maintenanceList: [],
            lastUpdateTime: dayjs(),
            updateCountdown: null,
            updateCountdownText: null,
            loading: true,
            incidentHistory: [],
            incidentHistoryLoading: false,
            incidentHistoryNextCursor: null,
            incidentHistoryHasMore: false,
            locked: false,
            dailyList: null,
            updatingId: null,
            updateSaving: false,
        };
    },
    computed: {
        /**
         * Tone of the overall status banner.
         * @returns {string} up | warn | down | maintenance | unknown
         */
        overallTone() {
            if (Object.keys(this.$root.publicMonitorList).length === 0) {
                return "unknown";
            }
            if (this.allUp) {
                return "up";
            }
            if (this.partialDown) {
                return "warn";
            }
            if (this.allDown) {
                return "down";
            }
            return this.isMaintenance ? "maintenance" : "unknown";
        },

        embedCode() {
            const base = this.$root.info.primaryBaseURL || window.location.origin;
            // Split so the HTML parser does not end this script block
            return `<script src="${new URL("/status-embed.js", base)}" data-page="${this.config.slug}" defer></` + "script>";
        },

        logoURL() {
            if (this.imgDataUrl.startsWith("data:")) {
                return this.imgDataUrl;
            } else {
                return this.baseURL + this.imgDataUrl;
            }
        },

        /**
         * If the monitor is added to public list, which will not be in this list.
         * @returns {object[]} List of monitors
         */
        sortedMonitorList() {
            let result = [];

            for (let id in this.$root.monitorList) {
                if (this.$root.monitorList[id] && !(id in this.$root.publicMonitorList)) {
                    let monitor = this.$root.monitorList[id];
                    result.push(monitor);
                }
            }

            result.sort((m1, m2) => {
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
            });

            return result;
        },

        editMode() {
            return this.enableEditMode && this.$root.socket.connected;
        },

        editIncidentMode() {
            return this.enableEditIncidentMode;
        },

        isPublished() {
            return this.config.published;
        },

        logoClass() {
            if (this.editMode) {
                return {
                    "edit-mode": true,
                };
            }
            return {};
        },

        incidentClass() {
            return "bg-" + this.incident.style;
        },

        maintenanceClass() {
            return "bg-maintenance";
        },

        overallStatus() {
            if (Object.keys(this.$root.publicLastHeartbeatList).length === 0) {
                return -1;
            }

            let status = STATUS_PAGE_ALL_UP;
            let hasUp = false;

            for (let id in this.$root.publicLastHeartbeatList) {
                let beat = this.$root.publicLastHeartbeatList[id];

                if (beat.status === MAINTENANCE) {
                    return STATUS_PAGE_MAINTENANCE;
                } else if (beat.status === UP) {
                    hasUp = true;
                } else {
                    status = STATUS_PAGE_PARTIAL_DOWN;
                }
            }

            if (!hasUp) {
                status = STATUS_PAGE_ALL_DOWN;
            }

            return status;
        },

        allUp() {
            return this.overallStatus === STATUS_PAGE_ALL_UP;
        },

        partialDown() {
            return this.overallStatus === STATUS_PAGE_PARTIAL_DOWN;
        },

        allDown() {
            return this.overallStatus === STATUS_PAGE_ALL_DOWN;
        },

        isMaintenance() {
            return this.overallStatus === STATUS_PAGE_MAINTENANCE;
        },

        incidentHTML() {
            if (this.incident && this.incident.content != null) {
                return DOMPurify.sanitize(marked(this.incident.content));
            } else {
                return "";
            }
        },

        descriptionHTML() {
            if (this.config.description != null) {
                return DOMPurify.sanitize(marked(this.config.description));
            } else {
                return "";
            }
        },

        footerHTML() {
            if (this.config.footerText != null) {
                return DOMPurify.sanitize(marked(this.config.footerText));
            } else {
                return "";
            }
        },

        lastUpdateTimeDisplay() {
            return this.$root.datetime(this.lastUpdateTime);
        },

        /**
         * Get all active pinned incidents for display at the top
         * @returns {object[]} List of active pinned incidents
         */
        activeIncidents() {
            return this.incidentHistory.filter((i) => i.active && i.pin);
        },

        /**
         * Count of past incidents (non-active or unpinned)
         * @returns {number} Number of past incidents
         */
        pastIncidentCount() {
            return this.incidentHistory.filter((i) => !(i.active && i.pin)).length;
        },

        /**
         * Group past incidents (non-active or unpinned) by date for display
         * Active+pinned incidents are shown separately at the top, not in this section
         * @returns {object} Incidents grouped by date string
         */
        groupedIncidentHistory() {
            const groups = {};
            const pastIncidents = this.incidentHistory.filter((i) => !(i.active && i.pin));
            for (const incident of pastIncidents) {
                const dateKey = this.formatDateKey(incident.createdDate);
                if (!groups[dateKey]) {
                    groups[dateKey] = [];
                }
                groups[dateKey].push(incident);
            }
            return groups;
        },
    },
    watch: {
        /**
         * If connected to the socket and logged in, request private data of this statusPage
         * @param {boolean} loggedIn Is the client logged in?
         * @returns {void}
         */
        "$root.loggedIn"(loggedIn) {
            if (loggedIn) {
                this.authenticated = true;
                this.$root.getSocket().emit("getStatusPage", this.slug, (res) => {
                    if (res.ok) {
                        this.config = res.config;

                        if (!this.config.customCSS) {
                            this.config.customCSS = "body {\n" + "  \n" + "}\n";
                        }
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
                if (this.$route.query.draft) {
                    this.draftFrom(this.$route.query.draft);
                }
            }
        },

        /**
         * Selected a monitor and add to the list.
         * @param {object} monitor Monitor to add
         * @returns {void}
         */
        selectedMonitor(monitor) {
            if (monitor) {
                if (this.$root.publicGroupList.length === 0) {
                    this.addGroup();
                }

                const firstGroup = this.$root.publicGroupList[0];

                firstGroup.monitorList.push(monitor);
                this.selectedMonitor = null;
            }
        },

        // Set Theme
        "config.theme"() {
            this.$root.statusPageTheme = this.config.theme;
            this.loadedTheme = true;
        },

        "config.title"(title) {
            document.title = title;
        },

        "$root.monitorList"() {
            let count = Object.keys(this.$root.monitorList).length;

            // Since publicGroupList is getting from public rest api, monitors' tags may not present if showTags = false
            if (count > 0) {
                for (let group of this.$root.publicGroupList) {
                    for (let monitor of group.monitorList) {
                        if (monitor.tags === undefined && this.$root.monitorList[monitor.id]) {
                            monitor.tags = this.$root.monitorList[monitor.id].tags;
                        }
                    }
                }
            }
        },
    },
    created() {
        this._authPromise = authClient
            .getSession()
            .then((session) => {
                this.authenticated = session.data !== null;
            })
            .catch(() => {
                this.authenticated = false;
            });

        // Browser change page
        // https://stackoverflow.com/questions/7317273/warn-user-before-leaving-web-page-with-unsaved-changes
        window.addEventListener("beforeunload", (e) => {
            if (this.editMode) {
                (e || window.event).returnValue = leavePageMsg;
                return leavePageMsg;
            } else {
                return null;
            }
        });

        // Special handle for dev
        this.baseURL = getResBaseURL();
    },
    async mounted() {
        this.slug = this.overrideSlug || this.$route.params.slug;

        if (!this.slug) {
            this.slug = "default";
        }

        this.getData()
            .then((res) => {
                this.config = res.data.config;

                if (!this.config.domainNameList) {
                    this.config.domainNameList = [];
                }

                if (this.config.icon) {
                    this.imgDataUrl = this.config.icon;
                }

                this.maintenanceList = res.data.maintenanceList;
                this.$root.publicGroupList = res.data.publicGroupList;

                this.loading = false;

                feedInterval = setInterval(
                    () => {
                        this.updateHeartbeatList();
                    },
                    Math.max(5, this.config.autoRefreshInterval) * 1000
                );

                this.incident = res.data.incident;
                this.maintenanceList = res.data.maintenanceList;
                this.$root.publicGroupList = res.data.publicGroupList;

                this.loading = false;

                // Configure auto-refresh loop
                feedInterval = setInterval(
                    () => {
                        this.updateHeartbeatList();
                    },
                    Math.max(5, this.config.autoRefreshInterval) * 1000
                );

                this.updateUpdateTimer();
            })
            .catch((error) => {
                if (error.response?.data?.locked) {
                    this.locked = true;
                }
                if (error.response?.status === 404) {
                    location.href = "/page-not-found";
                }
                console.log(error);
            });

        this.updateHeartbeatList();
        this.loadIncidentHistory();

        // Go to edit page if ?edit present
        // null means ?edit present, but no value
        if (this.$route.query.edit || this.$route.query.edit === null) {
            await this._authPromise;
            this.edit();
        }
    },
    methods: {
        /**
         * Map an incident style (the old Bootstrap colour names) to a notice tone.
         * @param {string} style Incident style: info, primary, warning, danger, light or dark
         * @returns {string} accent | pending | down | neutral
         */
        noticeTone(style) {
            return { info: "accent",
                primary: "accent",
                warning: "pending",
                danger: "down" }[style] || "neutral";
        },

        /**
         * Get status page data
         * It should be preloaded in window.preloadData
         * @returns {Promise<any>} Status page data
         */
        getData: function () {
            if (window.preloadData) {
                return new Promise((resolve) =>
                    resolve({
                        data: window.preloadData,
                    })
                );
            } else {
                return axios.get("/api/status-page/" + this.slug);
            }
        },

        /**
         * Provide syntax highlighting for CSS
         * @param {string} code Text to highlight
         * @returns {string} Highlighted CSS
         */
        highlighter(code) {
            return highlight(code, languages.css);
        },

        /**
         * Update the heartbeat list and update favicon if necessary
         * @returns {void}
         */
        updateHeartbeatList() {
            // If editMode, it will use the data from websocket.
            if (!this.editMode) {
                axios.get("/api/status-page/heartbeat/" + this.slug).catch((error) => {
                    if (!error.response?.data?.locked) {
                        console.error(error);
                    }
                }).then((res) => {
                    if (!res) {
                        return;
                    }
                    this.dailyList = res.data.dailyList;
                    const { heartbeatList, uptimeList } = res.data;

                    this.$root.heartbeatList = heartbeatList;
                    this.$root.uptimeList = uptimeList;

                    const heartbeatIds = Object.keys(heartbeatList);
                    const downMonitors = heartbeatIds.reduce((downMonitorsAmount, currentId) => {
                        const monitorHeartbeats = heartbeatList[currentId];
                        const lastHeartbeat = monitorHeartbeats.at(-1);

                        if (lastHeartbeat) {
                            return lastHeartbeat.status === 0 ? downMonitorsAmount + 1 : downMonitorsAmount;
                        } else {
                            return downMonitorsAmount;
                        }
                    }, 0);

                    favicon.badge(downMonitors);

                    this.loadedData = true;
                    this.lastUpdateTime = dayjs();
                    this.updateUpdateTimer();
                });
            }
        },

        /**
         * Refresh the status page countdown text.
         * @returns {boolean} True if countdown is still running
         */
        refreshUpdateCountdownText() {
            // rounding here as otherwise we sometimes skip numbers in cases of time drift
            const countdown = dayjs.duration(
                Math.round(
                    this.lastUpdateTime.add(Math.max(5, this.config.autoRefreshInterval), "seconds").diff(dayjs()) /
                        1000
                ),
                "seconds"
            );

            if (countdown.as("seconds") < 0) {
                return false;
            }
            this.updateCountdownText = countdown.format("mm:ss");
            return true;
        },

        /**
         * Setup timer to display countdown to refresh
         * @returns {void}
         */
        updateUpdateTimer() {
            clearInterval(this.updateCountdown);
            this.refreshUpdateCountdownText();

            this.updateCountdown = setInterval(() => {
                if (!this.refreshUpdateCountdownText()) {
                    clearInterval(this.updateCountdown);
                }
            }, 1000);
        },

        /**
         * Enable editing mode
         * @returns {void}
         */
        edit() {
            if (this.authenticated) {
                this.$root.initSocketIO(true);
                this.enableEditMode = true;
                this.clickedEditButton = true;

                // Try to fix #1658
                this.loadedData = true;
            }
        },

        /**
         * Save the status page
         * @returns {void}
         */
        save() {
            this.loading = true;
            let startTime = new Date();
            this.config.slug = this.config.slug.trim().toLowerCase();

            this.$root
                .getSocket()
                .emit("saveStatusPage", this.slug, this.config, this.imgDataUrl, this.$root.publicGroupList, (res) => {
                    if (res.ok) {
                        this.enableEditMode = false;
                        this.$root.publicGroupList = res.publicGroupList;

                        // Add some delay, so that the side menu animation would be better
                        let endTime = new Date();
                        let time = 100 - (endTime - startTime) / 1000;

                        if (time < 0) {
                            time = 0;
                        }

                        setTimeout(() => {
                            this.loading = false;
                            location.href = "/status/" + this.config.slug;
                        }, time);
                    } else {
                        this.loading = false;
                        toast.error(res.msg);
                    }
                });
        },

        /**
         * Show dialog confirming deletion
         * @returns {void}
         */
        deleteDialog() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Request deletion of this status page
         * @returns {void}
         */
        deleteStatusPage() {
            this.$root.getSocket().emit("deleteStatusPage", this.slug, (res) => {
                if (res.ok) {
                    this.enableEditMode = false;
                    location.href = "/manage-status-page";
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Returns label for a specified monitor
         * @param {object} monitor Object representing monitor
         * @returns {string} Monitor label
         */
        monitorSelectorLabel(monitor) {
            return `${monitor.name}`;
        },

        /**
         * Add a group to the status page
         * @returns {void}
         */
        addGroup() {
            let groupName = this.$t("Untitled Group");

            if (this.$root.publicGroupList.length === 0) {
                groupName = this.$t("Services");
            }

            this.$root.publicGroupList.unshift({
                name: groupName,
                monitorList: [],
            });
        },

        /**
         * Add a domain to the status page
         * @returns {void}
         */
        addDomainField() {
            this.config.domainNameList.push("");
        },

        /**
         * Discard changes to status page
         * @returns {void}
         */
        discard() {
            location.href = "/status/" + this.slug;
        },

        /**
         * Set URL of new image after successful crop operation
         * @param {string} imgDataUrl URL of image in data:// format
         * @returns {void}
         */
        cropSuccess(imgDataUrl) {
            this.imgDataUrl = imgDataUrl;
        },

        /**
         * Show image crop dialog if in edit mode
         * @returns {void}
         */
        showImageCropUploadMethod() {
            if (this.editMode) {
                this.showImageCropUpload = true;
            }
        },

        /**
         * Reset logo image to default (public/icon.svg)
         * @returns {void}
         */
        resetToDefaultImage() {
            if (!this.editMode) {
                return;
            }

            this.imgDataUrl = "/icon.svg";
            this.config.icon = this.imgDataUrl;
            toast.success(this.$t("imageResetConfirmation"));
        },

        /**
         * Create an incident for this status page
         * @returns {void}
         */
        createIncident() {
            this.enableEditIncidentMode = true;

            if (this.incident) {
                this.previousIncident = this.incident;
            }

            this.incident = {
                title: "",
                content: "",
                style: "primary",
                state: "investigating",
            };
        },

        /**
         * Start a post from an incident. Nothing technical goes in, and a person still has to publish it.
         * @param {string} outageId Incident
         * @returns {void}
         */
        draftFrom(outageId) {
            this.$root.getSocket().emit("getOutage", outageId, (res) => {
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                    return;
                }
                const { monitorName, kind, severity, startedAt } = res.incident;
                const slow = kind === "slow";
                this.createIncident();
                this.incident.title = this.$t(slow ? "draftTitleSlow" : "draftTitle", { name: monitorName });
                this.incident.content = this.$t(slow ? "draftTextSlow" : "draftText", {
                    name: monitorName,
                    time: this.$root.datetime(startedAt),
                });
                this.incident.style = severity === "critical" ? "danger" : "warning";
            });
        },

        /**
         * Add an update to the thread of an incident
         * @param {object} incident Incident
         * @param {{state: string, body: string}} update Update
         * @returns {void}
         */
        postUpdate(incident, update) {
            this.updateSaving = true;
            this.$root.getSocket().emit("postIncidentUpdate", this.slug, incident.id, update, (res) => {
                this.updateSaving = false;
                if (res.ok) {
                    this.updatingId = null;
                    this.loadIncidentHistory();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Post the incident to the status page
         * @returns {void}
         */
        postIncident() {
            if (this.incident.title === "" || this.incident.content === "") {
                this.$root.toastError("Please input title and content");
                return;
            }

            this.$root.getSocket().emit("postIncident", this.slug, this.incident, (res) => {
                if (res.ok) {
                    this.enableEditIncidentMode = false;
                    this.incident = null;
                    this.loadIncidentHistory();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Edit an incident inline
         * @param {object} incident - The incident to edit
         * @returns {void}
         */
        editIncident(incident) {
            this.previousIncident = this.incident;
            this.incident = { ...incident };
            this.enableEditIncidentMode = true;
        },

        /**
         * Cancel creation or editing of incident
         * @returns {void}
         */
        cancelIncident() {
            this.enableEditIncidentMode = false;

            if (this.previousIncident) {
                this.incident = this.previousIncident;
                this.previousIncident = null;
            }
        },

        /**
         * Unpin the incident
         * @returns {void}
         */
        unpinIncident() {
            this.$root.getSocket().emit("unpinIncident", this.slug, () => {
                this.incident = null;
            });
        },

        /**
         * Get HTML for incident content
         * @param {string} content - Markdown content
         * @returns {string} Sanitized HTML
         */
        getIncidentHTML(content) {
            if (content != null) {
                return DOMPurify.sanitize(marked(content));
            }
            return "";
        },

        /**
         * Get the relative time difference of a date from now
         * @param {any} date Date to get time difference
         * @returns {string} Time difference
         */
        dateFromNow(date) {
            return dayjs.utc(date).fromNow();
        },

        /**
         * Remove a domain from the status page
         * @param {number} index Index of domain to remove
         * @returns {void}
         */
        removeDomain(index) {
            this.config.domainNameList.splice(index, 1);
        },

        /**
         * Generate sanitized HTML from maintenance description
         * @param {string} description Text to sanitize
         * @returns {string} Sanitized HTML
         */
        maintenanceHTML(description) {
            if (description) {
                return DOMPurify.sanitize(marked(description));
            } else {
                return "";
            }
        },

        /**
         * Load incident history for the status page
         * @returns {void}
         */
        loadIncidentHistory() {
            this.loadIncidentHistoryWithCursor(null);
        },

        /**
         * Load incident history using cursor-based pagination
         * @param {string|null} cursor - Cursor for pagination (created_date of last item)
         * @param {boolean} append - Whether to append to existing list
         * @returns {void}
         */
        loadIncidentHistoryWithCursor(cursor, append = false) {
            this.incidentHistoryLoading = true;

            if (this.enableEditMode) {
                this.$root.getSocket().emit("getIncidentHistory", this.slug, cursor, (res) => {
                    this.incidentHistoryLoading = false;
                    if (res.ok) {
                        if (append) {
                            this.incidentHistory = [...this.incidentHistory, ...res.incidents];
                        } else {
                            this.incidentHistory = res.incidents;
                        }
                        this.incidentHistoryNextCursor = res.nextCursor;
                        this.incidentHistoryHasMore = res.hasMore;
                    } else {
                        console.error("Failed to load incident history:", res.msg);
                        this.$root.toastError(res.msg);
                    }
                });
            } else {
                const url = cursor
                    ? `/api/status-page/${this.slug}/incident-history?cursor=${encodeURIComponent(cursor)}`
                    : `/api/status-page/${this.slug}/incident-history`;
                axios
                    .get(url)
                    .then((res) => {
                        this.incidentHistoryLoading = false;
                        if (res.data.ok) {
                            if (append) {
                                this.incidentHistory = [...this.incidentHistory, ...res.data.incidents];
                            } else {
                                this.incidentHistory = res.data.incidents;
                            }
                            this.incidentHistoryNextCursor = res.data.nextCursor;
                            this.incidentHistoryHasMore = res.data.hasMore;
                        }
                    })
                    .catch((error) => {
                        this.incidentHistoryLoading = false;
                        console.error("Failed to load incident history:", error);
                    });
            }
        },

        /**
         * Load more incident history using cursor-based pagination
         * @returns {void}
         */
        loadMoreIncidentHistory() {
            if (this.incidentHistoryHasMore && this.incidentHistoryNextCursor) {
                this.loadIncidentHistoryWithCursor(this.incidentHistoryNextCursor, true);
            }
        },

        /**
         * Format date key for grouping (e.g., "December 8, 2025")
         * @param {string} dateStr - ISO date string
         * @returns {string} Formatted date key
         */
        formatDateKey(dateStr) {
            if (!dateStr) {
                return this.$t("Unknown");
            }
            const date = new Date(dateStr);
            return date.toLocaleDateString(undefined, {
                year: "numeric",
                month: "long",
                day: "numeric",
            });
        },

        /**
         * Resolve an incident
         * @param {object} incident - The incident to resolve
         * @returns {void}
         */
        resolveIncident(incident) {
            this.$root.getSocket().emit("resolveIncident", this.slug, incident.id, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.loadIncidentHistory();
                }
            });
        },
    },
};
</script>

<style scoped>
.overall-status {
    font-weight: 600;
    font-size: 1.5rem;
}

.ui-status-page__banner--up {
    border-color: color-mix(in srgb, var(--color-up) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-up) 10%, var(--surface-raised));
}

.ui-status-page__banner--warn {
    border-color: color-mix(in srgb, var(--color-pending) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-pending) 10%, var(--surface-raised));
}

.ui-status-page__banner--down {
    border-color: color-mix(in srgb, var(--color-down) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-down) 10%, var(--surface-raised));
}

.ui-status-page__banner--maintenance {
    border-color: color-mix(in srgb, var(--color-maintenance) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-maintenance) 10%, var(--surface-raised));
}

.ui-notice {
    padding: 1rem 1.25rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    color: var(--text-primary);
}

.ui-notice--accent {
    border-color: color-mix(in srgb, var(--color-accent-500) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, var(--surface-raised));
}

.ui-notice--pending {
    border-color: color-mix(in srgb, var(--color-pending) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-pending) 10%, var(--surface-raised));
}

.ui-notice--down {
    border-color: color-mix(in srgb, var(--color-down) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-down) 10%, var(--surface-raised));
}

.ui-notice--maintenance {
    border-color: color-mix(in srgb, var(--color-maintenance) 40%, transparent);
    background-color: color-mix(in srgb, var(--color-maintenance) 10%, var(--surface-raised));
}

.ui-notice .alert-heading {
    margin: 0 0 0.375rem;
    font-size: var(--text-size-section);
    font-weight: 600;
}

.ui-status-page__rich-text {
    padding: 0.5rem;
    font-size: var(--text-size-body);
    line-height: 1.6;
    color: var(--text-secondary);
}

.ui-sb-group {
    padding: var(--space-4) 0;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-sb-group__title,
.ui-sb-details__summary {
    margin: 0 0 var(--space-2);
    font-size: var(--text-size-caption);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-tertiary);
}

.ui-sb-details__summary {
    margin: 0;
    cursor: pointer;
}

.ui-sb-details[open] > .ui-sb-details__summary {
    margin-bottom: var(--space-2);
}

.ui-status-page__overall {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.overall-status .ok {
    color: var(--color-up);
}

.overall-status .warning {
    color: var(--color-pending);
}

.overall-status .danger {
    color: var(--color-down);
}

.overall-status .unknown {
    color: var(--text-tertiary);
}

.ui-status-page__admin-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
}

.ui-status-page__incident-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

h1 {
    font-size: 30px;
    color: var(--text-primary);
}

h1 img {
    vertical-align: middle;
    height: 60px;
    width: 60px;
}

.main {
    transition: margin-left 150ms cubic-bezier(0.16, 1, 0.3, 1);
    color: var(--text-primary);
}

.main.edit {
    margin-left: 300px;
}

.sidebar {
    position: fixed;
    left: 0;
    top: 0;
    width: 300px;
    height: 100vh;
    background-color: var(--surface-raised);
    border-right: 1px solid var(--border-subtle);
}

.sidebar .danger-zone {
    border-top: 1px solid var(--border-subtle);
    padding-top: 15px;
}

.sidebar .sidebar-body {
    padding: 0 10px 10px 10px;
    overflow-x: hidden;
    overflow-y: auto;
    height: calc(100% - 70px);
}

.sidebar .sidebar-footer {
    border-top: 1px solid var(--border-subtle);
    border-right: 1px solid var(--border-subtle);
    padding: 10px;
    width: 300px;
    height: 70px;
    position: fixed;
    left: 0;
    bottom: 0;
    background-color: var(--surface-raised);
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

footer {
    text-align: center;
    font-size: 14px;
    color: var(--text-secondary);
}

.description span {
    min-width: 50px;
}

.title-flex {
    display: flex;
    align-items: center;
    gap: 10px;
}

.logo-wrapper {
    display: inline-block;
    position: relative;
}

.logo-wrapper:hover .icon-upload {
    transform: scale(1.2);
}

.logo-wrapper .icon-upload {
    transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
    position: absolute;
    bottom: 6px;
    font-size: 20px;
    left: -14px;
    background-color: var(--surface-raised);
    color: var(--text-primary);
    padding: 5px;
    border-radius: 10px;
    cursor: pointer;
    box-shadow: 0 15px 70px rgba(0, 0, 0, 0.9);
}

/* Reset button placed at top-left of the logo */
.logo-wrapper .reset-top-left {
    position: absolute;
    top: -6px;
    left: -6px;
    z-index: 2;
    transition:
        transform 150ms cubic-bezier(0.16, 1, 0.3, 1),
        box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1),
        background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    font-size: 11px;
    width: 20px;
    height: 20px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: var(--surface-raised);
    border: 1px solid var(--border-default);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
    cursor: pointer;
    transform-origin: center;
}

.logo-wrapper .reset-top-left:hover {
    background-color: var(--surface-hover);
    transform: scale(1.18);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
}

.logo-wrapper .reset-top-left:hover ~ .icon-upload {
    transform: none !important;
}

.logo-wrapper .small-reset-btn {
    transition:
        transform 150ms cubic-bezier(0.16, 1, 0.3, 1),
        box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1),
        background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    font-size: 18px;
    width: 18px;
    height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: transparent;
    border: none;
    cursor: pointer;
}

.logo-wrapper .small-reset-btn:hover {
    background-color: var(--surface-hover);
    transform: scale(1.18);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
}

.logo {
    transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.logo.edit-mode {
    cursor: pointer;
}

.logo.edit-mode:hover {
    transform: scale(1.2);
}

.incident .content[contenteditable="true"] {
    min-height: 60px;
}

.incident .date {
    font-size: 12px;
}

.status-maintenance {
    color: var(--color-maintenance);
    margin-right: 5px;
}

.mobile h1 {
    font-size: 22px;
}

.mobile .overall-status {
    font-size: 20px;
}

.ui-statuspage__container {
    max-width: 1140px;
    margin: 0 auto;
    padding: 0 12px;
    margin-top: 1rem;
}

.ui-icon-btn {
    padding: 0;
    background-color: transparent;
    border: none;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
}

.ui-icon-accent {
    color: var(--color-accent-500);
}

.domain-name-list {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    overflow: hidden;
}

.domain-name-list__item {
    border-bottom: 1px solid var(--border-default);
}

.domain-name-list__item:last-child {
    border-bottom: none;
}

.domain-name-list li {
    display: flex;
    align-items: center;
    padding: 10px 0 10px 10px;
}

.domain-name-list li .domain-input {
    flex-grow: 1;
    background-color: transparent;
    border: none;
    color: var(--text-primary);
    outline: none;
}

.domain-name-list li .domain-input::placeholder {
    color: var(--text-tertiary);
}

.refresh-info {
    opacity: 0.7;
    color: var(--text-secondary);
}

.past-incidents-title {
    font-size: 26px;
    font-weight: normal;
    color: var(--text-primary);
}

.past-incidents-section .past-incidents-content {
    padding: 0;
}

.incident-date-group .incident-date-header {
    font-size: 1rem;
    font-weight: normal;
    color: var(--text-secondary);
    margin-bottom: 0.75rem;
}

.incident-date-group .incident-list-box :deep(.ui-card__body) {
    padding: 0;
}
</style>
