<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.Whatsapp360messengerAuthToken"
            type="password"
            :label="$t('360messengerAuthToken')"
            :required="true"
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="360messengerWayToGetUrlAndToken" class="ui-notif__hint">
            <a href="https://360messenger.com/en/status-board" target="_blank">
                https://360messenger.com/en/status-board
            </a>
        </i18n-t>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.Whatsapp360messengerRecipient"
            type="text"
            :label="$t('360messengerRecipient')"
            placeholder="447488888888, 447499999999"
            :required="!hasAnySelectedGroup"
            :help="$t('360messengerWayToWriteRecipient', ['447488888888'])"
        />
    </div>

    <!-- Checkbox to enable/disable Combobox -->
    <div class="mb-3">
        <AppSwitch v-model="isOptionsEnabled">
            {{ $t("360messengerEnableSendToGroup") }}
        </AppSwitch>
    </div>

    <div class="mb-3">
        <label class="ui-field__label" for="360messenger-group-list">
            {{ $t("360messengerGroupList") }}
        </label>
        <AppCombobox
            id="360messenger-group-list"
            v-model="notificationForm.notification.Whatsapp360messengerGroupIds"
            :options="groupOptions.map((g) => ({ value: g.id, label: g.label }))"
            multiple
            :placeholder="$t('360messengerSelectGroupList')"
        />
        <div v-if="isLoadingGroups" class="ui-notif__hint">{{ $t("Loading...") }}</div>
        <div v-else-if="!groupOptions.length && isOptionsEnabled" class="ui-notif__hint">{{ $t("360messengerErrorNoGroups") }}</div>
        <div v-if="errorMessage" class="text-danger mt-1">{{ errorMessage }}</div>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.Whatsapp360messengerUseTemplate">
            {{ $t("360messengerCustomMessageTemplate") }}
        </AppSwitch>

        <div class="ui-notif__hint">
            {{ $t("360messengerEnableCustomMessage") }}
        </div>
    </div>

    <template v-if="notificationForm.notification.Whatsapp360messengerUseTemplate">
        <div class="mb-3">
            <label class="ui-field__label" for="360messenger-template">{{ $t("360messengerMessageTemplate") }}</label>
            <TemplatedTextarea
                id="360messenger-template"
                v-model="notificationForm.notification.Whatsapp360messengerTemplate"
                :required="true"
                :placeholder="Whatsapp360messengerTemplatedTextareaPlaceholder"
            ></TemplatedTextarea>
        </div>
    </template>
</template>

<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    components: {
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    data() {
        return {
            isOptionsEnabled: false,
            groups: [],
            isLoadingGroups: false,
            errorMessage: "",
        };
    },
    computed: {
        Whatsapp360messengerTemplatedTextareaPlaceholder() {
            return this.$t("Example:", [
                `
Status Board Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}

{{ msg }}
                `,
            ]);
        },
        groupOptions() {
            return this.groups.map((g) => ({
                id: g.id,
                label: `${g.id} - ${g.name}`,
            }));
        },
        selectedGroupIds() {
            const raw =
                this.notificationForm.notification.Whatsapp360messengerGroupIds ||
                this.notificationForm.notification.Whatsapp360messengerGroupId;

            if (Array.isArray(raw)) {
                return raw
                    .map((item) => {
                        if (typeof item === "string") {
                            return item.trim();
                        }
                        if (item && typeof item === "object" && item.id) {
                            return String(item.id).trim();
                        }
                        return "";
                    })
                    .filter((id) => id !== "");
            }

            if (typeof raw === "string" && raw.trim() !== "") {
                return raw
                    .split(/[;,]/)
                    .map((id) => id.trim())
                    .filter((id) => id !== "");
            }

            return [];
        },
        hasAnySelectedGroup() {
            return this.selectedGroupIds.length > 0;
        },
    },
    watch: {
        // When checkbox is enabled, fetch groups from API
        isOptionsEnabled(newValue, oldValue) {
            if (newValue) {
                this.fetchGroups();
            } else if (oldValue && !this.errorMessage) {
                // Only clear if user manually unchecked (not due to error)
                this.notificationForm.notification.Whatsapp360messengerGroupIds = [];
                this.notificationForm.notification.Whatsapp360messengerGroupId = "";
                this.groups = [];
            }
        },
        "notificationForm.notification.Whatsapp360messengerGroupIds": {
            immediate: true,
            handler(value) {
                if (Array.isArray(value)) {
                    return;
                }

                let source = value;

                if (!source && this.notificationForm.notification.Whatsapp360messengerGroupId) {
                    source = this.notificationForm.notification.Whatsapp360messengerGroupId;
                }

                let normalized = [];

                if (typeof source === "string" && source.trim() !== "") {
                    normalized = source
                        .split(/[;,]/)
                        .map((v) => v.trim())
                        .filter((v) => v !== "");
                }

                this.notificationForm.notification.Whatsapp360messengerGroupIds = normalized;
            },
        },
    },
    methods: {
        toggleDropdown() {
            if (!this.isOptionsEnabled || this.isLoadingGroups) {
                return;
            }
            this.isDropdownOpen = !this.isDropdownOpen;
        },
        toggleGroupId(id) {
            const trimmed = typeof id === "string" ? id.trim() : "";
            if (!trimmed) {
                return;
            }

            if (this.selectedGroupIds.includes(trimmed)) {
                this.removeGroupId(trimmed);
            } else {
                this.addGroupId(trimmed);
            }
        },
        addGroupId(id) {
            const trimmed = typeof id === "string" ? id.trim() : "";
            if (!trimmed) {
                return;
            }

            const list = this.notificationForm.notification.Whatsapp360messengerGroupIds;
            if (!Array.isArray(list)) {
                return;
            }

            // Prefer the new array-based field going forward
            this.notificationForm.notification.Whatsapp360messengerGroupId = "";

            if (!list.includes(trimmed)) {
                list.push(trimmed);
            }
        },
        removeGroupId(id) {
            const list = this.notificationForm.notification.Whatsapp360messengerGroupIds;
            if (!Array.isArray(list)) {
                return;
            }

            this.notificationForm.notification.Whatsapp360messengerGroupIds = list.filter((x) => x !== id);
        },
        async fetchGroups() {
            this.isLoadingGroups = true;
            this.errorMessage = "";

            try {
                const token = this.notificationForm.notification.Whatsapp360messengerAuthToken;

                if (!token) {
                    this.errorMessage = this.$t("360messengerErrorNoApiKey");
                    this.isLoadingGroups = false;
                    this.isOptionsEnabled = false;
                    return;
                }

                const response = await fetch("https://api.360messenger.com/v2/groupChat/getGroupList", {
                    method: "GET",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                });

                const result = await response.json();

                if (result.success && result.data && result.data.groups) {
                    this.groups = result.data.groups;
                    if (this.groups.length === 0) {
                        this.errorMessage = this.$t("360messengerErrorNoGroups");
                        this.isOptionsEnabled = false;
                    }
                } else {
                    // Handle API error response
                    const statusCode = result.statusCode || response.status;
                    const message = result.message || "Failed to load groups";
                    this.errorMessage = this.$t("360messengerErrorApi", { statusCode, message });
                    this.isOptionsEnabled = false;
                }
            } catch (error) {
                this.errorMessage = this.$t("360messengerErrorGeneric", { message: error.message });
                this.isOptionsEnabled = false;
                console.error("Error fetching groups:", error);
            } finally {
                this.isLoadingGroups = false;
            }
        },
    },
};
</script>

<style lang="scss" scoped>
:deep(textarea) {
    min-height: 150px;
}

.ui-field__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    display: block;
    margin-bottom: 0.375rem;
}

.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
