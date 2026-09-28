<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.webHookUrl"
            type="text"
            :label="$t('WebHookUrl')"
            required
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.secretKey"
            type="password"
            :label="$t('SecretKey')"
            required
            autocomplete="new-password"
        />
        <div class="ui-notif__hint">
            <p>{{ $t("For safety, must use secret key") }}</p>
            <i18n-t tag="p" keypath="Read more:">
                <a href="https://developers.dingtalk.com/document/robots/custom-robot-access" target="_blank">
                    https://developers.dingtalk.com/document/robots/custom-robot-access
                </a>
                <a
                    href="https://open.dingtalk.com/document/robots/customize-robot-security-settings#title-7fs-kgs-36x"
                    target="_blank"
                >
                    https://open.dingtalk.com/document/robots/customize-robot-security-settings#title-7fs-kgs-36x
                </a>
            </i18n-t>
        </div>
    </div>
    <div class="mb-3">
        <AppSelect
            :model-value="notificationForm.notification.mentioning"
            :label="$t('Mentioning')"
            :options="[
                { value: 'nobody', label: $t('Don\'t mention people') },
                { value: 'everyone', label: $t('Mention group', { group: '@everyone' }) },
                { value: 'specify-mobiles', label: $t('Mention Mobile List') },
                { value: 'specify-users', label: $t('Mention User List') },
            ]"
            @update:model-value="(val) => { notificationForm.notification.mentioning = val; onMentioningChange({ target: { value: val } }); }"
        />
    </div>
    <div v-if="notificationForm.notification.mentioning === 'specify-mobiles'" class="mb-3">
        <AppCombobox
            :model-value="notificationForm.notification.mobileList"
            :label="$t('Dingtalk Mobile List')"
            :placeholder="$t('Enter a list of mobile')"
            :options="mobileOpts"
            multiple
            @update:model-value="onMobileListUpdate"
        />
    </div>
    <div v-if="notificationForm.notification.mentioning === 'specify-users'" class="mb-3">
        <AppCombobox
            :model-value="notificationForm.notification.userList"
            :label="$t('Dingtalk User List')"
            :placeholder="$t('Enter a list of userId')"
            :options="userIdOpts"
            multiple
            @update:model-value="onUserListUpdate"
        />
    </div>
</template>

<script lang="ts">
export default {
    inject: [ "notificationForm" ],
    data() {
        return {
            mobileOpts: [],
            userIdOpts: [],
        };
    },

    mounted() {
        if (typeof this.notificationForm.notification.mentioning === "undefined") {
            this.notificationForm.notification.mentioning = "nobody";
        }
        if (typeof this.notificationForm.notification.mobileList === "undefined") {
            this.notificationForm.notification.mobileList = [];
        } else {
            this.mobileOpts = this.notificationForm.notification.mobileList;
        }

        if (typeof this.notificationForm.notification.userList === "undefined") {
            this.notificationForm.notification.userList = [];
        } else {
            this.userIdOpts = this.notificationForm.notification.userList;
        }
    },
    methods: {
        onMentioningChange(e) {
            if (e.target.value === "specify-mobiles") {
                this.notificationForm.notification.userList = [];
            } else if (e.target.value === "specify-users") {
                this.notificationForm.notification.mobileList = [];
            } else {
                this.notificationForm.notification.userList = [];
                this.notificationForm.notification.mobileList = [];
            }
        },
        addMobile(mobile) {
            const trimmedMobile = mobile.trim();
            const chinaMobileRegex = /^1[3-9]\d{9}$/;
            if (!chinaMobileRegex.test(trimmedMobile)) {
                this.$root.toastError(this.$t("Invalid mobile", { mobile: trimmedMobile }));
                return;
            }
            this.mobileOpts.push(mobile);
        },
        removeMobile(mobile) {
            const idx = this.mobileOpts.indexOf(mobile);
            if (idx > -1) {
                this.mobileOpts.splice(idx, 1);
            }
        },
        addUser(userId) {
            const trimmedUserId = userId.trim();
            const userIdRegex = /^[a-zA-Z0-9]+$/;
            if (!userIdRegex.test(trimmedUserId)) {
                this.$root.toastError(this.$t("Invalid userId", { userId: trimmedUserId }));
                return;
            }
            this.userIdOpts.push(trimmedUserId);
        },
        removeUser(userId) {
            const idx = this.userIdOpts.indexOf(userId);
            if (idx > -1) {
                this.userIdOpts.splice(idx, 1);
            }
        },
        /**
         * Bridges AppCombobox's array-replacement v-model to the existing
         * validated add/remove methods (AppCombobox has no per-tag add/remove
         * hook, so diff the arrays to find what changed).
         * @param {string[]} newList Full list after the user's edit
         * @returns {void}
         */
        onMobileListUpdate(newList) {
            const current = this.notificationForm.notification.mobileList;
            if (newList.length > current.length) {
                this.addMobile(newList[newList.length - 1]);
                this.notificationForm.notification.mobileList = [ ...this.mobileOpts ];
            } else {
                const removed = current.find((m) => !newList.includes(m));
                if (removed !== undefined) {
                    this.removeMobile(removed);
                }
                this.notificationForm.notification.mobileList = [ ...this.mobileOpts ];
            }
        },
        /**
         * Bridges AppCombobox's array-replacement v-model to the existing
         * validated add/remove methods.
         * @param {string[]} newList Full list after the user's edit
         * @returns {void}
         */
        onUserListUpdate(newList) {
            const current = this.notificationForm.notification.userList;
            if (newList.length > current.length) {
                this.addUser(newList[newList.length - 1]);
                this.notificationForm.notification.userList = [ ...this.userIdOpts ];
            } else {
                const removed = current.find((u) => !newList.includes(u));
                if (removed !== undefined) {
                    this.removeUser(removed);
                }
                this.notificationForm.notification.userList = [ ...this.userIdOpts ];
            }
        },
    },
};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
