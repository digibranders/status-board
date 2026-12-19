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
            <div class="ui-rules-editor__grid">
                <section class="ui-rules-editor__col">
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

                    <div class="ui-rules-editor__rules">
                        <div class="ui-rules-editor__rules-head">
                            <span class="ui-rules-editor__section-label">{{ $t("serverProjectRulesLabel") }}</span>
                            <span class="ui-rules-editor__mono ui-rules-editor__count">
                                {{ rules.length }}/{{ maxRules }}
                            </span>
                        </div>

                        <div
                            v-for="(rule, index) in rules"
                            :key="`rule-${rule.uid}`"
                            class="ui-rules-editor__rule-row"
                            :aria-label="$t('serverRuleRowLabel', { index: index + 1 })"
                        >
                            <AppSelect
                                v-model="rule.type"
                                class="ui-rules-editor__rule-type"
                                :options="ruleTypeOptions"
                                :aria-label="$t('Rule type')"
                            />
                            <AppInput
                                v-model="rule.pattern"
                                class="ui-rules-editor__rule-pattern"
                                :placeholder="$t('serverRulePlaceholder')"
                                :help="index === rules.length - 1 ? $t('serverRulePatternHelp') : ''"
                                :aria-label="$t('Pattern')"
                                autocomplete="off"
                            />
                            <AppButton
                                class="ui-rules-editor__rule-remove"
                                variant="ghost"
                                size="sm"
                                icon-only
                                :aria-label="$t('serverRemoveRuleLabel', { index: index + 1 })"
                                @click="removeRule(index)"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="times" aria-hidden="true" />
                                </template>
                            </AppButton>
                        </div>

                        <div class="ui-rules-editor__add-row">
                            <AppButton
                                size="sm"
                                variant="secondary"
                                :disabled="rules.length >= maxRules"
                                @click="addRule"
                            >
                                <template #icon>
                                    <font-awesome-icon icon="plus" aria-hidden="true" />
                                </template>
                                {{ $t("Add rule") }}
                            </AppButton>
                            <span v-if="rules.length >= maxRules" class="ui-rules-editor__hint">
                                {{ $t("serverMaxRulesNote") }}
                            </span>
                        </div>

                        <p class="ui-rules-editor__note">
                            <font-awesome-icon icon="info-circle" aria-hidden="true" />
                            <span>{{ $t("serverNoMatchNote") }}</span>
                        </p>
                    </div>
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

            <section v-if="!isEdit" class="ui-rules-editor__strip">
                <h3 class="ui-rules-editor__section-label">{{ $t("Suggestions") }}</h3>

                <div v-if="suggestionsLoading" class="ui-rules-editor__chips">
                    <Skeleton v-for="n in 3" :key="`sug-skel-${n}`" width="8rem" height="2rem" />
                </div>
                <p v-else-if="suggestionsError" class="ui-rules-editor__inline-error" role="alert">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    <span>{{ suggestionsError }}</span>
                </p>
                <p v-else-if="suggestions.length === 0" class="ui-rules-editor__hint">
                    {{ $t("serverNoSuggestions") }}
                </p>
                <div v-else class="ui-rules-editor__chips">
                    <button
                        v-for="(suggestion, idx) in suggestions"
                        :key="`sug-${idx}-${suggestion.name}`"
                        type="button"
                        class="ui-rules-editor__chip"
                        @click="applySuggestion(suggestion)"
                    >
                        <span>{{ suggestionLabel(suggestion) }}</span>
                    </button>
                </div>
            </section>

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
import errors from "../../mixins/errors";
import servers from "../../mixins/servers";
import {
    describeRule,
    looksLikeIconUrl,
    rulesValid,
    suggestedIconUrl,
} from "../../util-servers";

const MAX_RULES = 20;
const NONE_VALUE = "__none__";
const PREVIEW_DEBOUNCE_MS = 300;
const RULE_TYPES = [ "unit", "container", "compose", "user", "command" ];

let ruleUid = 1;

/**
 * Create a local rule row with a stable key for Vue rendering.
 * @param {string} type Rule type
 * @param {string} pattern Rule pattern
 * @returns {{uid: number, type: string, pattern: string}} Local rule row
 */
function makeRule(type = "unit", pattern = "") {
    return {
        uid: ruleUid++,
        type: RULE_TYPES.includes(type) ? type : "unit",
        pattern: typeof pattern === "string" ? pattern : "",
    };
}

export default {
    name: "RulesEditor",
    components: { ProjectIcon },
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
            name: "",
            iconUrl: "",
            iconBaseUrl: "",
            selectedErrorProject: NONE_VALUE,
            rules: [ makeRule("unit", "") ],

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
         * Rule type dropdown options using the plain prefix labels from describeRule.
         * @returns {Array<{value: string, label: string}>} Select options
         */
        ruleTypeOptions() {
            return RULE_TYPES.map((type) => ({
                value: type,
                label: describeRule({ type, pattern: "" }).trim(),
            }));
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
         * Rules serialized to the API shape with trimmed patterns.
         * @returns {Array<{type: string, pattern: string}>} Clean rules payload
         */
        payloadRules() {
            return this.rules.map((rule) => ({
                type: rule.type,
                pattern: String(rule.pattern || "").trim(),
            }));
        },

        /**
         * True when the current rule rows pass validation for preview and save.
         * @returns {boolean} Whether rules are valid
         */
        hasValidRules() {
            return rulesValid(this.payloadRules);
        },

        /**
         * True when the preview endpoint should be called.
         * @returns {boolean} Preview eligibility flag
         */
        canPreview() {
            return this.hasValidRules;
        },

        /**
         * True when any rule uses a lone "*" wildcard pattern.
         * @returns {boolean} Wildcard-all warning flag
         */
        hasWildcardAll() {
            return this.rules.some((rule) => String(rule.pattern || "").trim() === "*");
        },

        /**
         * Localized preview match count label.
         * @returns {string} Match count string
         */
        previewCountLabel() {
            if (this.previewCount === 1) {
                return this.$t("serverPreviewMatchCountOne", { count: 1 });
            }
            return this.$t("serverPreviewMatchCount", { count: this.previewCount });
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
            if (!this.hasValidRules) {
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
                clearTimeout(this.previewTimer);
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
    beforeUnmount() {
        clearTimeout(this.previewTimer);
    },
    methods: {
        /**
         * Populate form state from the project prop and fetch side data on dialog open.
         * @returns {void}
         */
        initializeForm() {
            this.saveError = "";
            this.previewError = "";
            this.previewHasResult = false;
            this.previewCount = 0;
            this.previewNames = [];
            this.iconBaseUrl = "";

            if (this.isEdit) {
                this.name = String(this.project.name || "");
                this.iconUrl = typeof this.project.iconUrl === "string" ? this.project.iconUrl : "";
                this.selectedErrorProject = this.project.errorProjectId != null
                    ? String(this.project.errorProjectId)
                    : NONE_VALUE;
                const incoming = Array.isArray(this.project.rules) ? this.project.rules : [];
                this.rules = incoming.length > 0
                    ? incoming.map((r) => makeRule(r.type, r.pattern))
                    : [ makeRule("unit", "") ];
                this.loadPriorityProjects();
            } else {
                this.name = "";
                this.iconUrl = "";
                this.selectedErrorProject = NONE_VALUE;
                this.rules = [ makeRule("unit", "") ];
                this.loadSuggestions();
                this.loadIconBaseUrl();
            }

            this.loadErrorProjects();
            this.schedulePreview();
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
         * Append a new blank rule row up to the maximum of 20.
         * @returns {void}
         */
        addRule() {
            if (this.rules.length >= MAX_RULES) {
                return;
            }
            this.rules.push(makeRule("unit", ""));
        },

        /**
         * Remove a rule row at the given index.
         * @param {number} index Rule row index
         * @returns {void}
         */
        removeRule(index) {
            this.rules.splice(index, 1);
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
         * Fill project name and rules from a selected suggestion chip.
         * @param {object} suggestion Suggestion object
         * @returns {void}
         */
        applySuggestion(suggestion) {
            if (!suggestion) {
                return;
            }
            if (suggestion.name) {
                this.name = String(suggestion.name);
            }
            const nextRules = Array.isArray(suggestion.rules) ? suggestion.rules : [];
            if (nextRules.length > 0) {
                this.rules = nextRules.slice(0, MAX_RULES).map((r) => makeRule(r.type, r.pattern));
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
            const next = this.orderedProjects.slice();
            const [ moved ] = next.splice(index, 1);
            next.splice(targetIndex, 0, moved);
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
         * Request matching workload preview for the current valid rules.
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
         * Save the project rules via saveServerProject, emit saved, and close.
         * @returns {void}
         */
        submit() {
            if (!this.canSave) {
                return;
            }
            const payload = {
                name: this.name.trim(),
                iconUrl: this.trimmedIconUrl,
                rules: this.payloadRules,
                errorProjectId: this.selectedErrorProject === NONE_VALUE
                    ? null
                    : Number(this.selectedErrorProject),
            };
            if (this.isEdit) {
                payload.id = this.project.id;
            }

            this.saveError = "";
            this.saving = true;
            this.callServers("saveServerProject", this.serverId, payload)
                .then((res) => {
                    this.$emit("saved", res.project || null);
                    this.$emit("update:modelValue", false);
                })
                .catch((err) => {
                    this.saveError = err?.message || this.$t("serverSaveProjectFailed");
                })
                .finally(() => {
                    this.saving = false;
                });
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

.ui-rules-editor__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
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

.ui-rules-editor__rules {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-rules-editor__rules-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-rules-editor__count {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-rules-editor__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-rules-editor__rule-row {
    display: grid;
    grid-template-columns: minmax(9.5rem, 11rem) minmax(0, 1fr) auto;
    gap: var(--space-2);
    align-items: start;
}

.ui-rules-editor__rule-remove {
    margin-top: 0.125rem;
}

.ui-rules-editor__add-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-rules-editor__note {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-tertiary);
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
}

.ui-rules-editor__priority-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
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
    align-items: center;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-pill);
    background-color: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--text-size-caption);
    font-weight: 500;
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
    .ui-rules-editor__grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-rules-editor__rule-row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .ui-rules-editor__rule-type {
        grid-column: 1 / -1;
    }

    .ui-rules-editor__icon-actions {
        padding-left: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-rules-editor__chip {
        transition: none;
    }
}
</style>
