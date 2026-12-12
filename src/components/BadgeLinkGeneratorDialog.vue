<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ $t("Badge Link Generator", [monitor.name]) }}
        </template>

        <i18n-t keypath="Badge Link Generator Helptext" tag="p" class="ui-badge-gen__helptext">
            <template #documentation>
                <a
                    href="https://github.com/digibranders/status-board/blob/main/docs/badges.md"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {{ $t("documentation") }}
                </a>
            </template>
        </i18n-t>

        <div class="ui-badge-gen__field">
            <AppSelect
                id="type"
                v-model="badge.type"
                :label="$t('Badge Type')"
                :options="['status', 'uptime', 'ping', 'avg-response', 'cert-exp', 'response']"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('duration')" class="ui-badge-gen__field">
            <AppInput
                id="duration"
                v-model="badge.duration"
                type="number"
                min="0"
                placeholder="24"
                :label="$t('Badge Duration (in hours)')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('label')" class="ui-badge-gen__field">
            <AppInput id="label" v-model="badge.label" type="text" :label="$t('Badge Label')" />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('prefix')" class="ui-badge-gen__field">
            <AppInput id="prefix" v-model="badge.prefix" type="text" :label="$t('Badge Prefix')" />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('suffix')" class="ui-badge-gen__field">
            <AppInput id="suffix" v-model="badge.suffix" type="text" placeholder="%" :label="$t('Badge Suffix')" />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('labelColor')" class="ui-badge-gen__field">
            <AppInput
                id="labelColor"
                v-model="badge.labelColor"
                type="text"
                placeholder="#555"
                :label="$t('Badge Label Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('color')" class="ui-badge-gen__field">
            <AppInput
                id="color"
                v-model="badge.color"
                type="text"
                :placeholder="badgeConstants.defaultUpColor"
                :label="$t('Badge Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('labelPrefix')" class="ui-badge-gen__field">
            <AppInput id="labelPrefix" v-model="badge.labelPrefix" type="text" :label="$t('Badge Label Prefix')" />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('labelSuffix')" class="ui-badge-gen__field">
            <AppInput
                id="labelSuffix"
                v-model="badge.labelSuffix"
                type="text"
                placeholder="h"
                :label="$t('Badge Label Suffix')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('upColor')" class="ui-badge-gen__field">
            <AppInput
                id="upColor"
                v-model="badge.upColor"
                type="text"
                :placeholder="badgeConstants.defaultUpColor"
                :label="$t('Badge Up Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('downColor')" class="ui-badge-gen__field">
            <AppInput
                id="downColor"
                v-model="badge.downColor"
                type="text"
                :placeholder="badgeConstants.defaultDownColor"
                :label="$t('Badge Down Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('pendingColor')" class="ui-badge-gen__field">
            <AppInput
                id="pendingColor"
                v-model="badge.pendingColor"
                type="text"
                :placeholder="badgeConstants.defaultPendingColor"
                :label="$t('Badge Pending Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('maintenanceColor')" class="ui-badge-gen__field">
            <AppInput
                id="maintenanceColor"
                v-model="badge.maintenanceColor"
                type="text"
                :placeholder="badgeConstants.defaultMaintenanceColor"
                :label="$t('Badge Maintenance Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('warnColor')" class="ui-badge-gen__field">
            <AppInput
                id="warnColor"
                v-model="badge.warnColor"
                type="text"
                :placeholder="badgeConstants.defaultMaintenanceColor"
                :label="$t('Badge Warn Color')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('warnDays')" class="ui-badge-gen__field">
            <AppInput
                id="warnDays"
                v-model="badge.warnDays"
                type="number"
                min="0"
                :placeholder="badgeConstants.defaultCertExpireWarnDays"
                :label="$t('Badge Warn Days')"
            />
        </div>

        <div v-if="(parameters[badge.type || 'null'] || []).includes('downDays')" class="ui-badge-gen__field">
            <AppInput
                id="downDays"
                v-model="badge.downDays"
                type="number"
                min="0"
                :placeholder="badgeConstants.defaultCertExpireDownDays"
                :label="$t('Badge Down Days')"
            />
        </div>

        <div class="ui-badge-gen__field">
            <AppSelect
                id="style"
                v-model="badge.style"
                :label="$t('Badge Style')"
                :options="['plastic', 'flat', 'flat-square', 'for-the-badge', 'social']"
            />
        </div>

        <div class="ui-badge-gen__field">
            <AppInput id="value" v-model="badge.value" type="text" :label="$t('Badge value (For Testing only.)')" />
        </div>

        <div class="ui-badge-gen__preview">
            <img :src="badgeURL" :alt="$t('Badge Preview')" />
        </div>

        <div class="ui-badge-gen__field">
            <label for="badge-url" class="ui-badge-gen__label">{{ $t("Badge URL") }}</label>
            <CopyableInput id="badge-url" v-model="badgeURL" type="url" disabled="disabled" />
        </div>

        <template #footer>
            <AppButton variant="secondary" @click="isOpen = false">
                {{ $t("Close") }}
            </AppButton>
        </template>
    </AppDialog>
</template>

<script lang="ts">
import CopyableInput from "./CopyableInput.vue";
import { badgeConstants } from "../util.ts";

export default {
    components: {
        CopyableInput,
    },
    props: {},
    emits: [],
    data() {
        return {
            isOpen: false,
            model: null,
            processing: false,
            monitor: {
                id: null,
                name: null,
            },
            badge: {
                type: "status",
                duration: null,
                label: null,
                prefix: null,
                suffix: null,
                labelColor: null,
                color: null,
                labelPrefix: null,
                labelSuffix: null,
                upColor: null,
                downColor: null,
                pendingColor: null,
                maintenanceColor: null,
                warnColor: null,
                warnDays: null,
                downDays: null,
                style: "flat",
                value: null,
            },
            parameters: {
                status: [
                    "upLabel",
                    "downLabel",
                    "pendingLabel",
                    "maintenanceLabel",
                    "upColor",
                    "downColor",
                    "pendingColor",
                    "maintenanceColor",
                ],
                uptime: ["duration", "labelPrefix", "labelSuffix", "prefix", "suffix", "color", "labelColor"],
                ping: ["duration", "labelPrefix", "labelSuffix", "prefix", "suffix", "color", "labelColor"],
                "avg-response": ["duration", "labelPrefix", "labelSuffix", "prefix", "suffix", "color", "labelColor"],
                "cert-exp": [
                    "labelPrefix",
                    "labelSuffix",
                    "prefix",
                    "suffix",
                    "upColor",
                    "warnColor",
                    "downColor",
                    "warnDays",
                    "downDays",
                    "labelColor",
                ],
                response: ["labelPrefix", "labelSuffix", "prefix", "suffix", "color", "labelColor"],
            },
            badgeConstants,
        };
    },

    computed: {
        badgeURL() {
            if (!this.monitor.id || !this.badge.type) {
                return;
            }
            let badgeURL = new URL(this.$root.baseURL).origin + "/api/badge/" + this.monitor.id + "/" + this.badge.type;

            let parameterList = {};

            for (let parameter of this.parameters[this.badge.type] || []) {
                if (parameter === "duration" && this.badge.duration) {
                    badgeURL += "/" + this.badge.duration;
                    continue;
                }

                if (this.badge[parameter]) {
                    parameterList[parameter] = this.badge[parameter];
                }
            }

            for (let parameter of ["label", "style", "value"]) {
                if (parameter === "style" && this.badge.style === "flat") {
                    continue;
                }

                if (this.badge[parameter]) {
                    parameterList[parameter] = this.badge[parameter];
                }
            }

            if (Object.keys(parameterList).length > 0) {
                return badgeURL + "?" + new URLSearchParams(parameterList);
            }

            return badgeURL;
        },
    },

    methods: {
        /**
         * Setting monitor
         * @param {number} monitorId ID of monitor
         * @param {string} monitorName Name of monitor
         * @returns {void}
         */
        show(monitorId, monitorName) {
            this.monitor = {
                id: monitorId,
                name: monitorName,
            };

            this.isOpen = true;
        },
    },
};
</script>

<style scoped>
.ui-badge-gen__helptext {
    font-size: 0.8125rem;
    color: var(--text-secondary);
    margin-bottom: 0.75rem;
}

.ui-badge-gen__field {
    margin-bottom: 0.75rem;
}

.ui-badge-gen__label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}

.ui-badge-gen__preview {
    display: flex;
    justify-content: center;
    padding: 0.75rem 0;
}
</style>
