<template>
    <AppDialog
        :model-value="modelValue"
        size="lg"
        @update:model-value="onDialogToggle"
    >
        <template #title>
            {{ isEdit ? $t("Edit rules") : $t("Create project") }}
        </template>

        <div class="ui-rules-editor">
            <section class="ui-rules-editor__section">
                <AppInput
                    v-model="name"
                    :label="$t('Project name')"
                    :placeholder="$t('serverProjectNamePlaceholder')"
                    required
                    autocomplete="off"
                />

                <div class="ui-rules-editor__icon-group">
                    <div class="ui-rules-editor__icon-row">
                        <ProjectIcon
                            class="ui-rules-editor__icon-preview"
                            :url="iconPreviewUrl"
                            :name="name"
                            size="lg"
                        />
                        <AppInput
                            v-model="iconUrl"
                            class="ui-rules-editor__icon-input"
                            :label="$t('Icon URL')"
                            :placeholder="suggestedUrl"
                            :help="$t('serverIconUrlHint')"
                            :error="iconUrlError"
                            autocomplete="off"
                            maxlength="500"
                        />
                    </div>
                    <div class="ui-rules-editor__icon-actions">
                        <AppButton
                            size="sm"
                            variant="secondary"
                            :disabled="!canUseSuggestedIcon"
                            @click="useSuggestedIcon"
                        >
                            {{ $t("Use suggested address") }}
                        </AppButton>
                    </div>
                </div>

                <AppSelect
                    v-model="selectedErrorProject"
                    :label="$t('Error project')"
                    :options="errorProjectOptions"
                    :disabled="errorProjectsLoading"
                />
            </section>

            <section v-if="!isEdit" class="ui-rules-editor__strip">
                <div class="ui-rules-editor__strip-head">
                    <h3 class="ui-rules-editor__section-label">{{ $t("Suggestions") }}</h3>
                    <AppButton
                        size="sm"
                        variant="secondary"
                        :loading="suggestionsLoading"
                        @click="loadSuggestions"
                    >
                        <template #icon>
                            <font-awesome-icon icon="search" aria-hidden="true" />
                        </template>
                        {{ $t("Suggest from running services") }}
                    </AppButton>
                </div>

                <div v-if="suggestionsLoading" class="ui-rules-editor__chips">
                    <Skeleton v-for="n in 3" :key="`sug-skel-${n}`" width="10rem" height="2.25rem" />
                </div>
                <p v-else-if="suggestionsError" class="ui-rules-editor__inline-error" role="alert">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    <span>{{ suggestionsError }}</span>
                </p>
                <p v-else-if="suggestionsLoaded && suggestions.length === 0" class="ui-rules-editor__hint">
                    {{ $t("serverNoSuggestions") }}
                </p>
                <div v-else-if="suggestions.length > 0" class="ui-rules-editor__chips">
                    <button
                        v-for="(suggestion, idx) in suggestions"
                        :key="`sug-${idx}-${suggestion.name}`"
                        type="button"
                        class="ui-rules-editor__chip"
                        @click="applySuggestion(suggestion)"
                    >
                        <span class="ui-rules-editor__chip-title">{{ suggestionLabel(suggestion) }}</span>
                        <span
                            v-if="suggestionApps(suggestion).length > 0"
                            class="ui-rules-editor__chip-apps"
                        >
                            <span
                                v-for="(sApp, aIdx) in suggestionApps(suggestion)"
                                :key="`sug-${idx}-app-${aIdx}-${sApp.name}`"
                                class="ui-rules-editor__chip-app"
                            >
                                <span>{{ sApp.name }}</span>
                                <span
                                    v-if="sApp.instanceCount > 1"
                                    class="ui-rules-editor__mono ui-rules-editor__chip-instances"
                                >
                                    {{ $t("serverAppInstances", { count: sApp.instanceCount }) }}
                                </span>
                            </span>
                        </span>
                    </button>
                </div>
            </section>

            <section class="ui-rules-editor__apps">
                <div class="ui-rules-editor__apps-head">
                    <div class="ui-rules-editor__apps-title-wrap">
                        <h3 class="ui-rules-editor__section-label">{{ $t("Apps") }}</h3>
                        <span class="ui-rules-editor__mono ui-rules-editor__count">
                            {{ apps.length }}/{{ maxApps }}
                        </span>
                    </div>
                    <span class="ui-rules-editor__hint">{{ $t("serverAppsSectionHelp") }}</span>
                </div>

                <p v-if="apps.length === 0" class="ui-rules-editor__hint">
                    {{ $t("serverNoAppsHint") }}
                </p>

                <div v-else class="ui-rules-editor__app-list">
                    <article
                        v-for="(app, index) in apps"
                        :key="`app-${app.uid}`"
                        class="ui-rules-editor__app-card"
                    >
                        <header class="ui-rules-editor__app-head">
                            <span class="ui-rules-editor__priority-index ui-rules-editor__mono">
                                {{ index + 1 }}
                            </span>
                            <span class="ui-rules-editor__app-title">
                                {{ appDisplayName(app, index) }}
                            </span>
                            <div class="ui-rules-editor__app-actions">
                                <AppButton
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :disabled="index === 0"
                                    :aria-label="$t('serverMoveAppUp', { name: appDisplayName(app, index) })"
                                    @click="moveApp(index, -1)"
                                >
                                    <template #icon>
                                        <font-awesome-icon icon="chevron-up" aria-hidden="true" />
                                    </template>
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :disabled="index === apps.length - 1"
                                    :aria-label="$t('serverMoveAppDown', { name: appDisplayName(app, index) })"
                                    @click="moveApp(index, 1)"
                                >
                                    <template #icon>
                                        <font-awesome-icon icon="chevron-down" aria-hidden="true" />
                                    </template>
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :aria-label="$t('serverRemoveApp', { name: appDisplayName(app, index) })"
                                    @click="removeApp(index)"
                                >
                                    <template #icon>
                                        <font-awesome-icon icon="times" aria-hidden="true" />
                                    </template>
                                </AppButton>
                            </div>
                        </header>

                        <div class="ui-rules-editor__app-fields">
                            <AppInput
                                v-model="app.name"
                                :label="$t('App name')"
                                :placeholder="$t('serverAppNamePlaceholder')"
                                :error="appNameError(app)"
                                required
                                autocomplete="off"
                                maxlength="100"
                            />
                            <AppInput
                                v-model="app.url"
                                :label="$t('Address')"
                                :placeholder="$t('serverAppUrlPlaceholder')"
                                :help="$t('Shown as a link on the project page')"
                                :error="appUrlError(app.url)"
                                autocomplete="off"
                                maxlength="200"
                            />
                        </div>

                        <RuleRows
                            :model-value="app.rules"
                            :max-rules="maxRules"
                            :label="$t('serverAppRulesLabel')"
                            @update:model-value="onAppRulesUpdate(index, $event)"
                        />

                        <div class="ui-rules-editor__app-preview">
                            <p v-if="app.previewLoading" class="ui-rules-editor__hint">
                                {{ $t("serverAppPreviewChecking") }}
                            </p>
                            <p v-else-if="app.previewError" class="ui-rules-editor__inline-error" role="alert">
                                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                                <span>{{ app.previewError }}</span>
                            </p>
                            <template v-else-if="app.previewHasResult">
                                <p
                                    v-if="app.previewCount === 0"
                                    class="ui-rules-editor__amber-inline"
                                    role="note"
                                >
                                    <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                                    <span>{{ $t("serverAppNoMatchWarning") }}</span>
                                </p>
                                <p v-else class="ui-rules-editor__app-match ui-rules-editor__mono">
                                    {{ matchCountLabel(app.previewCount) }}
                                </p>
                            </template>

                            <p
                                v-if="hasWildcardRule(app.rules)"
                                class="ui-rules-editor__amber-note"
                                role="note"
                            >
                                <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                                <span>{{ $t("serverWildcardWarning") }}</span>
                            </p>
                        </div>
                    </article>
                </div>

                <div class="ui-rules-editor__add-row">
                    <AppButton
                        size="sm"
                        variant="secondary"
                        :disabled="apps.length >= maxApps"
                        @click="addApp"
                    >
                        <template #icon>
                            <font-awesome-icon icon="plus" aria-hidden="true" />
                        </template>
                        {{ $t("Add app") }}
                    </AppButton>
                    <span v-if="apps.length >= maxApps" class="ui-rules-editor__hint">
                        {{ $t("serverMaxAppsNote") }}
                    </span>
                </div>
            </section>

            <div class="ui-rules-editor__grid">
                <section class="ui-rules-editor__col">
                    <RuleRows
                        v-model="rules"
                        :max-rules="maxRules"
                        :label="$t('serverProjectRulesLabel')"
                        :empty-hint="apps.length >= 1 ? $t('Rules on apps count for the project too') : ''"
                        :show-no-match-note="true"
                    />
                </section>

                <section class="ui-rules-editor__col ui-rules-editor__preview">
                    <div class="ui-rules-editor__preview-head">
                        <span class="ui-rules-editor__section-label">{{ $t("Preview") }}</span>
                        <span
                            v-if="!previewLoading && !previewError && previewHasResult"
                            class="ui-rules-editor__mono ui-rules-editor__match-count"
                        >
                            {{ previewCountLabel }}
                        </span>
                    </div>

                    <p v-if="hasWildcardAll" class="ui-rules-editor__amber-note" role="note">
                        <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                        <span>{{ $t("serverWildcardWarning") }}</span>
                    </p>

                    <div v-if="previewLoading" class="ui-rules-editor__preview-skel">
                        <Skeleton height="1rem" width="60%" />
                        <Skeleton v-for="n in 4" :key="`prev-skel-${n}`" height="1.25rem" />
                    </div>

                    <div v-else-if="previewError" class="ui-rules-editor__inline-error" role="alert">
                        <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                        <span>{{ previewError }}</span>
                    </div>

                    <p v-else-if="apps.length >= 1 && rules.length === 0" class="ui-rules-editor__empty">
                        {{ $t("Rules on apps count for the project too") }}
                    </p>

                    <p v-else-if="!canPreview" class="ui-rules-editor__empty">
                        {{ $t("serverPreviewEmpty") }}
                    </p>

                    <div v-else-if="previewNames.length === 0" class="ui-rules-editor__empty">
                        {{ previewCountLabel }}
                    </div>

                    <template v-else>
                        <ul class="ui-rules-editor__preview-list">
                            <li
                                v-for="(itemName, idx) in previewNames"
                                :key="`prev-${idx}-${itemName}`"
                                class="ui-rules-editor__preview-item"
                            >
                                {{ itemName }}
                            </li>
                        </ul>
                        <p v-if="previewCount > previewNames.length" class="ui-rules-editor__hint">
                            {{ $t("serverPreviewMore", { shown: previewNames.length, total: previewCount }) }}
                        </p>
                    </template>
                </section>
            </div>

            <section class="ui-rules-editor__priority">
                <div class="ui-rules-editor__priority-head">
                    <h3 class="ui-rules-editor__section-label">{{ $t("Priority") }}</h3>
                    <span v-if="isEdit" class="ui-rules-editor__hint">{{ $t("serverPriorityHelp") }}</span>
                </div>

                <p v-if="!isEdit" class="ui-rules-editor__hint">
                    {{ $t("serverPriorityNewNote") }}
                </p>

                <template v-else>
                    <div v-if="priorityLoading" class="ui-rules-editor__priority-skel">
                        <Skeleton v-for="n in 3" :key="`prio-skel-${n}`" height="2.25rem" />
                    </div>
                    <p v-else-if="priorityError" class="ui-rules-editor__inline-error" role="alert">
                        <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                        <span>{{ priorityError }}</span>
                    </p>
                    <ol v-else class="ui-rules-editor__priority-list">
                        <li
                            v-for="(item, index) in orderedProjects"
                            :key="item.id"
                            class="ui-rules-editor__priority-item"
                            :class="{ 'ui-rules-editor__priority-item--current': String(item.id) === String(project?.id) }"
                        >
                            <span class="ui-rules-editor__priority-index ui-rules-editor__mono">{{ index + 1 }}</span>
                            <span class="ui-rules-editor__priority-name">{{ item.name }}</span>
                            <div class="ui-rules-editor__priority-btns">
                                <AppButton
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :disabled="index === 0 || reordering"
                                    :aria-label="$t('serverMoveProjectUp', { name: item.name })"
                                    @click="moveProject(index, -1)"
                                >
                                    <template #icon>
                                        <font-awesome-icon icon="chevron-up" aria-hidden="true" />
                                    </template>
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="ghost"
                                    icon-only
                                    :disabled="index === orderedProjects.length - 1 || reordering"
                                    :aria-label="$t('serverMoveProjectDown', { name: item.name })"
                                    @click="moveProject(index, 1)"
                                >
                                    <template #icon>
                                        <font-awesome-icon icon="chevron-down" aria-hidden="true" />
                                    </template>
                                </AppButton>
                            </div>
                        </li>
                    </ol>
                </template>
            </section>

            <p v-if="saveError" class="ui-rules-editor__inline-error" role="alert">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                <span>{{ saveError }}</span>
            </p>
        </div>

        <template #footer>
            <div class="ui-rules-editor__footer">
                <span v-if="saveDisabledReason" class="ui-rules-editor__disabled-reason">
                    {{ saveDisabledReason }}
                </span>
                <div class="ui-rules-editor__footer-btns">
                    <AppButton
                        variant="secondary"
                        :disabled="saving"
                        @click="onDialogToggle(false)"
                    >
                        {{ $t("Cancel") }}
                    </AppButton>
                    <AppButton
                        variant="primary"
                        :loading="saving"
                        :disabled="!canSave"
                        @click="submit"
                    >
                        <template #icon>
                            <font-awesome-icon icon="save" aria-hidden="true" />
                        </template>
                        {{ $t("Save") }}
                    </AppButton>
                </div>
            </div>
        </template>
    </AppDialog>
</template>

<script>
import ProjectIcon from "./ProjectIcon.vue";
import RuleRows, { makeRuleRow } from "./RuleRows.vue";
import errors from "../../mixins/errors";
import servers from "../../mixins/servers";
import {
    appRulesValid,
    canSaveProject,
    looksLikeAppUrl,
    looksLikeIconUrl,
    moveItem,
    rulesValid,
    suggestedIconUrl,
} from "../../util-servers";

const MAX_RULES = 20;
const MAX_APPS = 20;
const NONE_VALUE = "__none__";
const PREVIEW_DEBOUNCE_MS = 300;

let appUid = 1;

/**
 * Serialize local rule rows to the API shape with trimmed patterns.
 * @param {Array<{type: string, pattern: string}>} rules Local rule rows
 * @returns {Array<{type: string, pattern: string}>} Clean rules payload
 */
function serializeRules(rules) {
    if (!Array.isArray(rules)) {
        return [];
    }
    return rules.map((rule) => ({
        type: rule.type,
        pattern: String(rule.pattern || "").trim(),
    }));
}

/**
 * Create a local app card state with a stable key and preview tracking fields.
 * @param {object} raw Incoming app object or empty object for a new app
 * @returns {object} Local app state object
 */
function makeApp(raw = {}) {
    const incomingRules = Array.isArray(raw?.rules) ? raw.rules : [];
    return {
        uid: appUid++,
        id: raw?.id != null ? raw.id : null,
        name: typeof raw?.name === "string" ? raw.name : "",
        url: typeof raw?.url === "string" ? raw.url : "",
        rules: incomingRules.length > 0
            ? incomingRules.slice(0, MAX_RULES).map((r) => makeRuleRow(r.type, r.pattern))
            : [ makeRuleRow("unit", "") ],
        previewLoading: false,
        previewError: "",
        previewHasResult: false,
        previewCount: 0,
    };
}

export default {
    name: "RulesEditor",
    components: {
        ProjectIcon,
        RuleRows,
    },
    mixins: [ servers, errors ],
    props: {
        modelValue: {
            type: Boolean,
            default: false,
        },
        serverId: {
            type: [ Number, String ],
            required: true,
        },
        project: {
            type: Object,
            default: null,
        },
    },
    emits: [ "update:modelValue", "saved" ],
    data() {
        return {
            maxRules: MAX_RULES,
            maxApps: MAX_APPS,
            name: "",
            iconUrl: "",
            iconBaseUrl: "",
            selectedErrorProject: NONE_VALUE,
            rules: [ makeRuleRow("unit", "") ],
            apps: [],
            removedAppIds: [],
            savedProjectId: null,

            errorProjects: [],
            errorProjectsLoading: false,
            errorProjectsReqId: 0,

            previewTimer: null,
            previewReqId: 0,
            previewLoading: false,
            previewError: "",
            previewHasResult: false,
            previewCount: 0,
            previewNames: [],

            suggestions: [],
            suggestionsLoading: false,
            suggestionsLoaded: false,
            suggestionsError: "",
            suggestionsReqId: 0,

            orderedProjects: [],
            priorityLoading: false,
            priorityError: "",
            priorityReqId: 0,
            reordering: false,

            saving: false,
            saveError: "",
        };
    },
    computed: {
        /**
         * True when editing an existing project rather than creating a new one.
         * @returns {boolean} Edit mode flag
         */
        isEdit() {
            return Boolean(this.project && this.project.id != null);
        },

        /**
         * Error project select options including an empty "None" sentinel option.
         * @returns {Array<{value: string, label: string}>} Select options
         */
        errorProjectOptions() {
            return [
                { value: NONE_VALUE, label: this.$t("None") },
                ...this.errorProjects.map((item) => ({
                    value: String(item.id),
                    label: item.name,
                })),
            ];
        },

        /**
         * Project rules serialized to the API shape with trimmed patterns.
         * @returns {Array<{type: string, pattern: string}>} Clean rules payload
         */
        payloadRules() {
            return serializeRules(this.rules);
        },

        /**
         * App objects projected to the shape expected by validation helpers.
         * @returns {Array<{name: string, rules: Array<{type: string, pattern: string}>}>} Validation payload
         */
        payloadApps() {
            return this.apps.map((app) => ({
                name: app.name,
                rules: serializeRules(app.rules),
            }));
        },

        /**
         * True when the current project rule rows pass validation for preview.
         * @returns {boolean} Whether project rules are valid
         */
        hasValidRules() {
            return rulesValid(this.payloadRules);
        },

        /**
         * True when the project preview endpoint should be called.
         * @returns {boolean} Preview eligibility flag
         */
        canPreview() {
            return this.hasValidRules;
        },

        /**
         * True when any project rule uses a lone "*" wildcard pattern.
         * @returns {boolean} Wildcard-all warning flag
         */
        hasWildcardAll() {
            return this.hasWildcardRule(this.rules);
        },

        /**
         * Localized preview match count label for project rules.
         * @returns {string} Match count string
         */
        previewCountLabel() {
            return this.matchCountLabel(this.previewCount);
        },

        /**
         * Trimmed icon URL string from the input field.
         * @returns {string} Trimmed URL value
         */
        trimmedIconUrl() {
            return String(this.iconUrl || "").trim();
        },

        /**
         * Early client-side validation error when a non-empty icon URL is invalid.
         * @returns {string} Localized error message or empty string
         */
        iconUrlError() {
            if (!this.trimmedIconUrl) {
                return "";
            }
            if (!looksLikeIconUrl(this.trimmedIconUrl)) {
                return this.$t("serverIconUrlInvalid");
            }
            return "";
        },

        /**
         * True when any app has an invalid address field.
         * @returns {boolean} Invalid app URL flag
         */
        hasAppUrlError() {
            return this.apps.some((app) => !looksLikeAppUrl(app.url));
        },

        /**
         * True when every app passes name and rule validation.
         * @returns {boolean} Apps validity flag
         */
        allAppsValid() {
            return this.payloadApps.every((app) => appRulesValid(app));
        },

        /**
         * Safe URL passed to the live ProjectIcon preview (null when empty or invalid).
         * @returns {string|null} Preview image URL or null for the letter badge
         */
        iconPreviewUrl() {
            if (!this.trimmedIconUrl || this.iconUrlError) {
                return null;
            }
            return this.trimmedIconUrl;
        },

        /**
         * Suggested CDN icon address derived from iconBaseUrl and the project name.
         * @returns {string} Suggested URL or empty string when unavailable
         */
        suggestedUrl() {
            return suggestedIconUrl(this.iconBaseUrl, this.name);
        },

        /**
         * True when the suggested address button can populate the icon URL field.
         * @returns {boolean} Enabled flag for the suggested address button
         */
        canUseSuggestedIcon() {
            return Boolean(this.name.trim() && this.iconBaseUrl && this.suggestedUrl);
        },

        /**
         * Inline explanation when Save is disabled.
         * @returns {string} Reason text or empty string when valid
         */
        saveDisabledReason() {
            if (!this.name.trim()) {
                return this.$t("serverRulesSaveDisabledName");
            }
            if (this.iconUrlError) {
                return this.iconUrlError;
            }
            if (this.hasAppUrlError) {
                return this.$t("serverAppUrlInvalid");
            }
            if (this.apps.length >= 1 && !this.allAppsValid) {
                return this.$t("serverRulesSaveDisabledApps");
            }
            if (!canSaveProject({
                name: this.name,
                rules: this.payloadRules,
                apps: this.payloadApps,
            })) {
                return this.$t("serverRulesSaveDisabledRules");
            }
            return "";
        },

        /**
         * True when all inputs are valid and Save can run.
         * @returns {boolean} Save enabled flag
         */
        canSave() {
            return this.saveDisabledReason === "" && !this.saving;
        },
    },
    watch: {
        modelValue(open) {
            if (open) {
                this.initializeForm();
            } else {
                this.clearAllTimers();
            }
        },
        rules: {
            deep: true,
            handler() {
                if (this.modelValue) {
                    this.schedulePreview();
                }
            },
        },
    },
    created() {
        this.appPreviewTimers = new Map();
        this.appPreviewReqIds = new Map();
    },
    beforeUnmount() {
        this.clearAllTimers();
    },
    methods: {
        /**
         * Clear project and per-app debounce timers.
         * @returns {void}
         */
        clearAllTimers() {
            clearTimeout(this.previewTimer);
            this.previewTimer = null;
            for (const timer of this.appPreviewTimers.values()) {
                clearTimeout(timer);
            }
            this.appPreviewTimers.clear();
        },

        /**
         * Populate form state from the project prop and fetch side data on dialog open.
         * @returns {void}
         */
        initializeForm() {
            this.clearAllTimers();
            this.saveError = "";
            this.savedProjectId = null;
            this.removedAppIds = [];
            this.previewError = "";
            this.previewHasResult = false;
            this.previewCount = 0;
            this.previewNames = [];
            this.iconBaseUrl = "";
            this.suggestions = [];
            this.suggestionsLoaded = false;
            this.suggestionsError = "";

            if (this.isEdit) {
                this.name = String(this.project.name || "");
                this.iconUrl = typeof this.project.iconUrl === "string" ? this.project.iconUrl : "";
                this.selectedErrorProject = this.project.errorProjectId != null
                    ? String(this.project.errorProjectId)
                    : NONE_VALUE;
                const incomingApps = Array.isArray(this.project.apps) ? this.project.apps : [];
                this.apps = incomingApps.slice(0, MAX_APPS).map((app) => makeApp(app));
                const incomingRules = Array.isArray(this.project.rules) ? this.project.rules : [];
                if (incomingRules.length > 0) {
                    this.rules = incomingRules.slice(0, MAX_RULES).map((r) => makeRuleRow(r.type, r.pattern));
                } else {
                    this.rules = this.apps.length > 0 ? [] : [ makeRuleRow("unit", "") ];
                }
                this.loadPriorityProjects();
            } else {
                this.name = "";
                this.iconUrl = "";
                this.selectedErrorProject = NONE_VALUE;
                this.apps = [];
                this.rules = [ makeRuleRow("unit", "") ];
                this.loadIconBaseUrl();
            }

            this.loadErrorProjects();
            this.schedulePreview();
            for (const app of this.apps) {
                this.scheduleAppPreview(app);
            }
        },

        /**
         * Handle dialog open/close while blocking dismissal mid-save.
         * @param {boolean} open Desired open state
         * @returns {void}
         */
        onDialogToggle(open) {
            if (!open && this.saving) {
                return;
            }
            this.$emit("update:modelValue", open);
        },

        /**
         * Return true when any rule uses a lone "*" wildcard pattern.
         * @param {Array<{pattern?: string}>} rules Rule list
         * @returns {boolean} Wildcard flag
         */
        hasWildcardRule(rules) {
            return Array.isArray(rules) && rules.some((rule) => String(rule.pattern || "").trim() === "*");
        },

        /**
         * Format a localized match count label.
         * @param {number} count Match count
         * @returns {string} Match count string
         */
        matchCountLabel(count) {
            if (count === 1) {
                return this.$t("serverPreviewMatchCountOne", { count: 1 });
            }
            return this.$t("serverPreviewMatchCount", { count });
        },

        /**
         * Display title for an app card header and accessibility labels.
         * @param {object} app App state object
         * @param {number} index Zero-based index
         * @returns {string} Display name
         */
        appDisplayName(app, index) {
            const trimmed = String(app?.name || "").trim();
            return trimmed || this.$t("serverAppCardFallback", { index: index + 1 });
        },

        /**
         * Early validation message for an app name exceeding 100 chars.
         * @param {object} app App state object
         * @returns {string} Error text or empty string
         */
        appNameError(app) {
            const raw = String(app?.name || "");
            if (raw.trim().length > 100) {
                return this.$t("serverAppNameInvalid");
            }
            return "";
        },

        /**
         * Early validation message for an optional app URL using looksLikeAppUrl.
         * @param {string} url Candidate app URL
         * @returns {string} Error text or empty string
         */
        appUrlError(url) {
            if (!looksLikeAppUrl(url)) {
                return this.$t("serverAppUrlInvalid");
            }
            return "";
        },

        /**
         * Append a new empty app card up to MAX_APPS.
         * @returns {void}
         */
        addApp() {
            if (this.apps.length >= MAX_APPS) {
                return;
            }
            const app = makeApp({});
            this.apps.push(app);
            this.scheduleAppPreview(app);
        },

        /**
         * Remove an app card from the form (persisted only on Save).
         * @param {number} index App index
         * @returns {void}
         */
        removeApp(index) {
            const app = this.apps[index];
            if (!app) {
                return;
            }
            const timer = this.appPreviewTimers.get(app.uid);
            if (timer) {
                clearTimeout(timer);
                this.appPreviewTimers.delete(app.uid);
            }
            this.appPreviewReqIds.set(app.uid, (this.appPreviewReqIds.get(app.uid) || 0) + 1);
            if (app.id != null && !this.removedAppIds.includes(app.id)) {
                this.removedAppIds.push(app.id);
            }
            this.apps.splice(index, 1);
        },

        /**
         * Reorder an app card up or down in form order using moveItem.
         * @param {number} index Current app index
         * @param {number} delta -1 to move up, +1 to move down
         * @returns {void}
         */
        moveApp(index, delta) {
            this.apps = moveItem(this.apps, index, delta);
        },

        /**
         * Update an app's rule list and schedule a debounced preview.
         * @param {number} index App index
         * @param {Array<object>} nextRules Updated rule rows
         * @returns {void}
         */
        onAppRulesUpdate(index, nextRules) {
            const app = this.apps[index];
            if (!app) {
                return;
            }
            app.rules = nextRules;
            this.scheduleAppPreview(app);
        },

        /**
         * Debounce live rule preview requests for a single app card.
         * @param {object} app App state object
         * @returns {void}
         */
        scheduleAppPreview(app) {
            if (!app) {
                return;
            }
            const existing = this.appPreviewTimers.get(app.uid);
            if (existing) {
                clearTimeout(existing);
                this.appPreviewTimers.delete(app.uid);
            }
            const rules = serializeRules(app.rules);
            if (!rulesValid(rules)) {
                this.appPreviewReqIds.set(app.uid, (this.appPreviewReqIds.get(app.uid) || 0) + 1);
                app.previewLoading = false;
                app.previewError = "";
                app.previewHasResult = false;
                app.previewCount = 0;
                return;
            }
            const timer = setTimeout(() => {
                this.appPreviewTimers.delete(app.uid);
                this.runAppPreview(app);
            }, PREVIEW_DEBOUNCE_MS);
            this.appPreviewTimers.set(app.uid, timer);
        },

        /**
         * Request matching workload count for a single app's rules.
         * @param {object} app App state object
         * @returns {void}
         */
        runAppPreview(app) {
            const rules = serializeRules(app.rules);
            if (!rulesValid(rules)) {
                return;
            }
            const reqId = (this.appPreviewReqIds.get(app.uid) || 0) + 1;
            this.appPreviewReqIds.set(app.uid, reqId);
            app.previewLoading = true;
            app.previewError = "";
            this.callServers("previewServerRules", this.serverId, rules)
                .then((res) => {
                    if (reqId !== this.appPreviewReqIds.get(app.uid)) {
                        return;
                    }
                    app.previewCount = Number.isFinite(res.count) ? res.count : 0;
                    app.previewHasResult = true;
                })
                .catch((err) => {
                    if (reqId !== this.appPreviewReqIds.get(app.uid)) {
                        return;
                    }
                    app.previewError = err?.message || this.$t("serverPreviewFailed");
                    app.previewHasResult = false;
                })
                .finally(() => {
                    if (reqId === this.appPreviewReqIds.get(app.uid)) {
                        app.previewLoading = false;
                    }
                });
        },

        /**
         * Fetch available error projects for the optional link selector.
         * @returns {void}
         */
        loadErrorProjects() {
            const reqId = ++this.errorProjectsReqId;
            this.errorProjectsLoading = true;
            this.callErrors("getErrorProjects")
                .then((res) => {
                    if (reqId !== this.errorProjectsReqId) {
                        return;
                    }
                    this.errorProjects = Array.isArray(res.projects) ? res.projects : [];
                })
                .catch(() => {
                    if (reqId === this.errorProjectsReqId) {
                        this.errorProjects = [];
                    }
                })
                .finally(() => {
                    if (reqId === this.errorProjectsReqId) {
                        this.errorProjectsLoading = false;
                    }
                });
        },

        /**
         * Fetch one-click project suggestions from suggestServerProjects.
         * @returns {void}
         */
        loadSuggestions() {
            const reqId = ++this.suggestionsReqId;
            this.suggestionsLoading = true;
            this.suggestionsError = "";
            this.callServers("suggestServerProjects", this.serverId)
                .then((res) => {
                    if (reqId !== this.suggestionsReqId) {
                        return;
                    }
                    this.suggestions = Array.isArray(res.suggestions) ? res.suggestions : [];
                    this.suggestionsLoaded = true;
                })
                .catch((err) => {
                    if (reqId !== this.suggestionsReqId) {
                        return;
                    }
                    this.suggestionsError = err?.message || this.$t("serverSuggestionsFailed");
                })
                .finally(() => {
                    if (reqId === this.suggestionsReqId) {
                        this.suggestionsLoading = false;
                    }
                });
        },

        /**
         * Format a suggestion chip label with name and workload count.
         * @param {object} suggestion Suggestion object
         * @returns {string} Display text
         */
        suggestionLabel(suggestion) {
            const count = Array.isArray(suggestion?.workloadKeys) ? suggestion.workloadKeys.length : 0;
            return this.$t("serverSuggestionSummary", {
                name: suggestion?.name || "",
                count,
            });
        },

        /**
         * Return a guarded list of apps carried by a suggestion.
         * @param {object} suggestion Suggestion object
         * @returns {Array<{name: string, instanceCount: number}>} Normalized suggestion apps
         */
        suggestionApps(suggestion) {
            if (!Array.isArray(suggestion?.apps)) {
                return [];
            }
            return suggestion.apps.map((item) => ({
                name: typeof item?.name === "string" ? item.name : "",
                instanceCount: Number.isFinite(item?.instanceCount) ? item.instanceCount : 0,
            }));
        },

        /**
         * Fill project name, rules, and apps from a selected suggestion chip and refresh previews.
         * @param {object} suggestion Suggestion object
         * @returns {void}
         */
        applySuggestion(suggestion) {
            if (!suggestion) {
                return;
            }
            for (const timer of this.appPreviewTimers.values()) {
                clearTimeout(timer);
            }
            this.appPreviewTimers.clear();

            if (suggestion.name) {
                this.name = String(suggestion.name);
            }
            const nextRules = Array.isArray(suggestion.rules) ? suggestion.rules : [];
            const nextApps = Array.isArray(suggestion.apps) ? suggestion.apps : [];
            this.apps = nextApps.slice(0, MAX_APPS).map((app) => makeApp({
                name: app?.name || "",
                url: "",
                rules: Array.isArray(app?.rules) ? app.rules : [],
            }));
            if (nextRules.length > 0) {
                this.rules = nextRules.slice(0, MAX_RULES).map((r) => makeRuleRow(r.type, r.pattern));
            } else {
                this.rules = this.apps.length > 0 ? [] : [ makeRuleRow("unit", "") ];
            }
            this.removedAppIds = [];
            this.schedulePreview();
            for (const app of this.apps) {
                this.scheduleAppPreview(app);
            }
        },

        /**
         * Fill the icon URL field with the suggested CDN address.
         * @returns {void}
         */
        useSuggestedIcon() {
            if (!this.canUseSuggestedIcon) {
                return;
            }
            this.iconUrl = this.suggestedUrl;
        },

        /**
         * Fetch iconBaseUrl in create mode from getServerProjects.
         * @returns {void}
         */
        loadIconBaseUrl() {
            const reqId = ++this.priorityReqId;
            this.callServers("getServerProjects", this.serverId)
                .then((res) => {
                    if (reqId !== this.priorityReqId) {
                        return;
                    }
                    this.iconBaseUrl = typeof res.iconBaseUrl === "string" ? res.iconBaseUrl : "";
                })
                .catch(() => {
                    if (reqId === this.priorityReqId) {
                        this.iconBaseUrl = "";
                    }
                });
        },

        /**
         * Fetch current project priority ordering and iconBaseUrl for edit mode.
         * @returns {void}
         */
        loadPriorityProjects() {
            const reqId = ++this.priorityReqId;
            this.priorityLoading = true;
            this.priorityError = "";
            this.callServers("getServerProjects", this.serverId)
                .then((res) => {
                    if (reqId !== this.priorityReqId) {
                        return;
                    }
                    this.iconBaseUrl = typeof res.iconBaseUrl === "string" ? res.iconBaseUrl : "";
                    const list = Array.isArray(res.projects) ? res.projects.slice() : [];
                    list.sort((a, b) => (a?.priority ?? 0) - (b?.priority ?? 0));
                    this.orderedProjects = list;
                })
                .catch((err) => {
                    if (reqId !== this.priorityReqId) {
                        return;
                    }
                    this.priorityError = err?.message || this.$t("serverPriorityLoadFailed");
                })
                .finally(() => {
                    if (reqId === this.priorityReqId) {
                        this.priorityLoading = false;
                    }
                });
        },

        /**
         * Swap a project up or down and persist the new order via reorderServerProjects.
         * @param {number} index Current index
         * @param {number} delta -1 to move up, +1 to move down
         * @returns {void}
         */
        moveProject(index, delta) {
            const targetIndex = index + delta;
            if (targetIndex < 0 || targetIndex >= this.orderedProjects.length || this.reordering) {
                return;
            }
            const previous = this.orderedProjects.slice();
            const next = moveItem(this.orderedProjects, index, delta);
            this.orderedProjects = next;
            this.priorityError = "";
            this.reordering = true;

            const ids = next.map((item) => item.id);
            this.callServers("reorderServerProjects", this.serverId, ids)
                .catch((err) => {
                    this.orderedProjects = previous;
                    this.priorityError = err?.message || this.$t("serverReorderFailed");
                })
                .finally(() => {
                    this.reordering = false;
                });
        },

        /**
         * Debounce live rule preview requests by 300ms.
         * @returns {void}
         */
        schedulePreview() {
            clearTimeout(this.previewTimer);
            if (!this.hasValidRules) {
                this.previewReqId++;
                this.previewLoading = false;
                this.previewError = "";
                this.previewHasResult = false;
                this.previewCount = 0;
                this.previewNames = [];
                return;
            }
            this.previewTimer = setTimeout(() => {
                this.runPreview();
            }, PREVIEW_DEBOUNCE_MS);
        },

        /**
         * Request matching workload preview for the current valid project rules.
         * @returns {void}
         */
        runPreview() {
            const rules = this.payloadRules;
            if (!rulesValid(rules)) {
                return;
            }
            const reqId = ++this.previewReqId;
            this.previewLoading = true;
            this.previewError = "";
            this.callServers("previewServerRules", this.serverId, rules)
                .then((res) => {
                    if (reqId !== this.previewReqId) {
                        return;
                    }
                    this.previewCount = Number.isFinite(res.count) ? res.count : 0;
                    this.previewNames = Array.isArray(res.names) ? res.names.slice(0, 50) : [];
                    this.previewHasResult = true;
                })
                .catch((err) => {
                    if (reqId !== this.previewReqId) {
                        return;
                    }
                    this.previewError = err?.message || this.$t("serverPreviewFailed");
                    this.previewHasResult = false;
                })
                .finally(() => {
                    if (reqId === this.previewReqId) {
                        this.previewLoading = false;
                    }
                });
        },

        /**
         * Save project first, then save apps, delete removed apps, and reorder apps sequentially.
         * Keeps the dialog open and shows server error text inline if any step fails.
         * @returns {Promise<void>} Resolves when the save attempt finishes
         */
        async submit() {
            if (!this.canSave) {
                return;
            }
            const existingProjectId = this.isEdit ? this.project.id : this.savedProjectId;
            const payload = {
                name: this.name.trim(),
                iconUrl: this.trimmedIconUrl,
                rules: this.payloadRules,
                errorProjectId: this.selectedErrorProject === NONE_VALUE
                    ? null
                    : Number(this.selectedErrorProject),
            };
            if (existingProjectId != null) {
                payload.id = existingProjectId;
            }

            this.saveError = "";
            this.saving = true;
            let projectSaved = false;
            let projectRes = null;
            let projectId = existingProjectId;

            try {
                projectRes = await this.callServers("saveServerProject", this.serverId, payload);
                projectId = projectRes?.project?.id ?? existingProjectId;
                this.savedProjectId = projectId;
                projectSaved = true;

                for (let i = 0; i < this.apps.length; i++) {
                    const app = this.apps[i];
                    const trimmedUrl = String(app.url || "").trim();
                    const appPayload = {
                        name: app.name.trim(),
                        url: trimmedUrl || null,
                        rules: serializeRules(app.rules),
                    };
                    if (app.id != null) {
                        appPayload.id = app.id;
                    }
                    const appRes = await this.callServers("saveServerApp", this.serverId, projectId, appPayload);
                    if (appRes?.app?.id != null) {
                        app.id = appRes.app.id;
                    }
                }

                while (this.removedAppIds.length > 0) {
                    const removedId = this.removedAppIds[0];
                    await this.callServers("deleteServerApp", this.serverId, projectId, removedId);
                    this.removedAppIds.shift();
                }

                const idsInOrder = this.apps.map((app) => app.id).filter((id) => id != null);
                if (idsInOrder.length > 0) {
                    await this.callServers("reorderServerApps", this.serverId, projectId, idsInOrder);
                }

                this.$emit("saved", projectRes?.project || { id: projectId });
                this.$emit("update:modelValue", false);
            } catch (err) {
                const msg = err?.message || this.$t("serverSaveProjectFailed");
                if (projectSaved) {
                    this.saveError = this.$t("serverSavedProjectAppFailed", { msg });
                } else {
                    this.saveError = msg;
                }
            } finally {
                this.saving = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-rules-editor {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
}

.ui-rules-editor__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-rules-editor__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
    padding-top: var(--space-3);
    border-top: 1px solid var(--border-subtle);
}

.ui-rules-editor__col {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-rules-editor__icon-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-rules-editor__icon-row {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    min-width: 0;
}

.ui-rules-editor__icon-preview {
    margin-top: 1.625rem;
}

.ui-rules-editor__icon-input {
    flex: 1;
    min-width: 0;
}

.ui-rules-editor__icon-actions {
    display: flex;
    align-items: center;
    padding-left: calc(2rem + var(--space-3));
}

.ui-rules-editor__section-label {
    margin: 0;
    font-size: var(--text-size-caption);
    font-weight: 600;
    color: var(--text-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.ui-rules-editor__count {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rules-editor__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rules-editor__add-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-rules-editor__apps {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
}

.ui-rules-editor__apps-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-rules-editor__apps-title-wrap {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.ui-rules-editor__app-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-rules-editor__app-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-base);
    min-width: 0;
}

.ui-rules-editor__app-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.ui-rules-editor__app-title {
    flex: 1;
    min-width: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 600;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-rules-editor__app-actions {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    flex-shrink: 0;
}

.ui-rules-editor__app-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
    gap: var(--space-3);
    min-width: 0;
}

.ui-rules-editor__app-preview {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-rules-editor__app-match {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-rules-editor__amber-inline {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--color-pending);
}

.ui-rules-editor__amber-note {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid color-mix(in srgb, var(--color-pending) 35%, transparent);
    border-radius: var(--radius-control);
    background-color: color-mix(in srgb, var(--color-pending) 10%, var(--surface-raised));
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--color-pending);
}

.ui-rules-editor__preview {
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-base);
}

.ui-rules-editor__preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-rules-editor__match-count {
    font-size: var(--text-size-caption);
    color: var(--text-primary);
}

.ui-rules-editor__preview-skel {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-rules-editor__preview-list {
    max-height: 15rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-rules-editor__preview-item {
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-control);
    background-color: var(--surface-raised);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-rules-editor__empty,
.ui-rules-editor__hint {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rules-editor__inline-error {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--color-down);
}

.ui-rules-editor__strip,
.ui-rules-editor__priority {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-top: var(--space-3);
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
}

.ui-rules-editor__strip-head,
.ui-rules-editor__priority-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-rules-editor__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
}

.ui-rules-editor__chip {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
    max-width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    background-color: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--text-size-caption);
    text-align: left;
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-out),
        background-color var(--duration-fast) var(--ease-out);
}

.ui-rules-editor__chip:hover {
    border-color: var(--color-accent-500);
    background-color: var(--surface-hover);
}

.ui-rules-editor__chip:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-rules-editor__chip-title {
    font-weight: 600;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-rules-editor__chip-apps {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    color: var(--text-secondary);
}

.ui-rules-editor__chip-app {
    display: inline-flex;
    align-items: baseline;
    gap: 0.25rem;
    overflow-wrap: anywhere;
}

.ui-rules-editor__chip-instances {
    color: var(--text-tertiary);
}

.ui-rules-editor__priority-skel {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-rules-editor__priority-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-rules-editor__priority-item {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    background-color: var(--surface-raised);
    font-size: var(--text-size-body-sm);
}

.ui-rules-editor__priority-item--current {
    border-color: var(--color-accent-500);
    background-color: color-mix(in srgb, var(--color-accent-500) 8%, var(--surface-raised));
}

.ui-rules-editor__priority-index {
    min-width: 1.5rem;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rules-editor__priority-name {
    flex: 1;
    min-width: 0;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-rules-editor__priority-btns {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
}

.ui-rules-editor__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
}

.ui-rules-editor__disabled-reason {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-rules-editor__footer-btns {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
}

@media (max-width: 720px) {
    .ui-rules-editor__grid,
    .ui-rules-editor__app-fields {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-rules-editor__icon-actions {
        padding-left: 0;
    }

    .ui-rules-editor__chip {
        width: 100%;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-rules-editor__chip {
        transition: none;
    }
}
</style>
