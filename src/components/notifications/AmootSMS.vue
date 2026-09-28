<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.amootApiToken"
            type="password"
            :label="$t('API Token')"
            :required="true"
            autocomplete="new-password"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.amootMobiles"
            type="text"
            :label="$t('Recipient Numbers')"
            placeholder="9123456789,09987654321"
            required
            :help="$t('Amoot SMS recipient numbers help')"
        />
    </div>

    <div class="mb-3">
        <AppCheckbox v-model="notificationForm.notification.amootUsePattern">
            {{ $t("Use Pattern") }}
        </AppCheckbox>
    </div>

    <div v-if="notificationForm.notification.amootUsePattern" class="mb-3">
        <AppInput
            v-model="notificationForm.notification.amootPatternCodeId"
            type="number"
            :label="$t('Pattern Code ID')"
            placeholder="1234"
            min="1"
            required
        />

        <div class="ui-notif__hint">
            <i18n-t keypath="Amoot SMS pattern help">
                <a href="https://portal.amootsms.com/dev/PatternCode" target="_blank" rel="noopener noreferrer">
                    {{ $t("Create an Amoot SMS pattern") }}
                </a>
            </i18n-t>
        </div>
    </div>

    <div v-if="notificationForm.notification.amootUsePattern" class="mb-3">
        <AppCheckbox v-model="notificationForm.notification.amootUseOwnLine">
            {{ $t("Use Own Line for Pattern") }}
        </AppCheckbox>
    </div>

    <div v-if="!notificationForm.notification.amootUsePattern || notificationForm.notification.amootUseOwnLine" class="mb-3">
        <AppInput v-model="notificationForm.notification.amootLineNumber" type="text" :label="$t('Line Number')" required />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (!this.notificationForm.notification.amootLineNumber) {
            this.notificationForm.notification.amootLineNumber = "public";
        }
    },
};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
