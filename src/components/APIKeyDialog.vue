<template>
    <AppDialog v-model="isAddOpen" size="sm">
        <template #title>
            {{ $t("Add API Key") }}
        </template>

        <form id="api-key-dialog-form" @submit.prevent="submit">
            <!-- Name -->
            <AppInput id="name" v-model="key.name" type="text" :label="$t('Name')" required />

            <!-- Expiry -->
            <div class="ui-apikey__expiry">
                <label class="ui-apikey__label">{{ $t("Expiry date") }}</label>
                <div class="ui-apikey__expiry-row">
                    <div class="ui-apikey__datepicker">
                        <Datepicker
                            v-model="key.expires"
                            :dark="$root.isDark"
                            :monthChangeOnScroll="false"
                            :minDate="minDate"
                            format="yyyy-MM-dd HH:mm"
                            modelType="yyyy-MM-dd HH:mm:ss"
                            :required="!noExpire"
                            :disabled="noExpire"
                        />
                    </div>
                    <AppCheckbox v-model="noExpire" class="ui-apikey__no-expire">
                        {{ $t("Don't expire") }}
                    </AppCheckbox>
                </div>
            </div>

            <AppCheckbox v-model="key.canManage" class="ui-apikey__manage">{{ $t("apiKeyManage") }}</AppCheckbox>
            <p class="ui-apikey__help">{{ $t("apiKeyManageHelp") }}</p>
        </form>

        <template #footer>
            <AppButton id="monitor-submit-btn" form="api-key-dialog-form" variant="primary" :loading="processing" :disabled="processing" type="submit">
                {{ $t("Generate") }}
            </AppButton>
        </template>
    </AppDialog>

    <AppDialog v-model="isKeyOpen" size="sm">
        <template #title>
            {{ $t("Key Added") }}
        </template>

        <p>{{ $t("apiKeyAddedMsg") }}</p>
        <CopyableInput v-model="clearKey" disabled="disabled" />

        <template #footer>
            <AppButton variant="primary" @click="isKeyOpen = false">
                {{ $t("Continue") }}
            </AppButton>
        </template>
    </AppDialog>
</template>

<script lang="ts">
import dayjs from "dayjs";
import Datepicker from "@vuepic/vue-datepicker";
import CopyableInput from "./CopyableInput.vue";

export default {
    components: {
        CopyableInput,
        Datepicker,
    },
    props: {},
    // emits: [ "added" ],
    data() {
        return {
            isAddOpen: false,
            isKeyOpen: false,
            processing: false,
            key: {},
            dark: this.$root.theme === "dark",
            minDate: this.$root.date(dayjs()) + " 00:00",
            clearKey: null,
            noExpire: false,
        };
    },

    methods: {
        /**
         * Show modal
         * @returns {void}
         */
        show() {
            this.id = null;
            this.key = {
                name: "",
                expires: this.minDate,
                active: 1,
                canManage: false,
            };

            this.isAddOpen = true;
        },

        /**
         * Submit data to server
         * @returns {Promise<void>}
         */
        async submit() {
            this.processing = true;

            if (this.noExpire) {
                this.key.expires = null;
            }

            this.$root.addAPIKey(this.key, async (res) => {
                this.isAddOpen = false;
                this.processing = false;
                if (res.ok) {
                    this.clearKey = res.key;
                    this.isKeyOpen = true;
                    this.clearForm();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Clear Form inputs
         * @returns {void}
         */
        clearForm() {
            this.key = {
                name: "",
                expires: this.minDate,
                active: 1,
                canManage: false,
            };
            this.noExpire = false;
        },
    },
};
</script>

<style scoped>
.ui-apikey__label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-primary);
}

.ui-apikey__manage {
    margin-top: 1rem;
}

.ui-apikey__help {
    margin: 0.25rem 0 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-apikey__expiry {
    margin-top: 1rem;
}

.ui-apikey__expiry-row {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.ui-apikey__datepicker {
    flex: 1;
    min-width: 0;
}

.ui-apikey__no-expire {
    flex-shrink: 0;
}
</style>
