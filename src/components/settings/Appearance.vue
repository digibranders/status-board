<template>
    <div class="ui-appearance">
        <div class="ui-appearance__field">
            <AppSelect
                v-model="$root.language"
                :label="$t('Language')"
                :options="$i18n.availableLocales.map((lang) => ({ value: lang, label: $i18n.messages[lang].languageName }))"
            />
        </div>
        <div class="ui-appearance__field">
            <label class="ui-appearance__label">{{ $t("Theme") }}</label>
            <SegmentedControl
                v-model="$root.userTheme"
                :label="$t('Theme')"
                :options="[
                    { value: 'light', label: $t('Light') },
                    { value: 'dark', label: $t('Dark') },
                    { value: 'auto', label: $t('Auto') },
                ]"
            />
        </div>
        <div class="ui-appearance__field">
            <label class="ui-appearance__label">{{ $t("Theme - Heartbeat Bar") }}</label>
            <SegmentedControl
                v-model="$root.userHeartbeatBar"
                :label="$t('Theme - Heartbeat Bar')"
                :options="[
                    { value: 'normal', label: $t('Normal') },
                    { value: 'bottom', label: $t('Bottom') },
                    { value: 'none', label: $t('None') },
                ]"
            />
        </div>

        <!-- Timeline -->
        <div class="ui-appearance__field">
            <label class="ui-appearance__label">{{ $t("styleElapsedTime") }}</label>
            <SegmentedControl
                v-model="$root.styleElapsedTime"
                :label="$t('styleElapsedTime')"
                :options="[
                    { value: 'no-line', label: $t('styleElapsedTimeShowNoLine') },
                    { value: 'with-line', label: $t('styleElapsedTimeShowWithLine') },
                    { value: 'none', label: $t('None') },
                ]"
            />
        </div>
    </div>
</template>

<script>
export default {};
</script>

<style scoped>
.ui-appearance {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.ui-appearance__field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.ui-appearance__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}
</style>
