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
            <div class="ui-appearance__segment" role="group" :aria-label="$t('Basic checkbox toggle button group')">
                <label class="ui-appearance__segment-item">
                    <input v-model="$root.userTheme" type="radio" name="theme" autocomplete="off" value="light" />
                    <span>{{ $t("Light") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input v-model="$root.userTheme" type="radio" name="theme" autocomplete="off" value="dark" />
                    <span>{{ $t("Dark") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input v-model="$root.userTheme" type="radio" name="theme" autocomplete="off" value="auto" />
                    <span>{{ $t("Auto") }}</span>
                </label>
            </div>
        </div>
        <div class="ui-appearance__field">
            <label class="ui-appearance__label">{{ $t("Theme - Heartbeat Bar") }}</label>
            <div class="ui-appearance__segment" role="group" :aria-label="$t('Basic checkbox toggle button group')">
                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.userHeartbeatBar"
                        type="radio"
                        name="heartbeatBarTheme"
                        autocomplete="off"
                        value="normal"
                    />
                    <span>{{ $t("Normal") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.userHeartbeatBar"
                        type="radio"
                        name="heartbeatBarTheme"
                        autocomplete="off"
                        value="bottom"
                    />
                    <span>{{ $t("Bottom") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.userHeartbeatBar"
                        type="radio"
                        name="heartbeatBarTheme"
                        autocomplete="off"
                        value="none"
                    />
                    <span>{{ $t("None") }}</span>
                </label>
            </div>
        </div>

        <!-- Timeline -->
        <div class="ui-appearance__field">
            <label class="ui-appearance__label">{{ $t("styleElapsedTime") }}</label>
            <div class="ui-appearance__segment" role="group">
                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.styleElapsedTime"
                        type="radio"
                        name="styleElapsedTime"
                        autocomplete="off"
                        value="no-line"
                    />
                    <span>{{ $t("styleElapsedTimeShowNoLine") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.styleElapsedTime"
                        type="radio"
                        name="styleElapsedTime"
                        autocomplete="off"
                        value="with-line"
                    />
                    <span>{{ $t("styleElapsedTimeShowWithLine") }}</span>
                </label>

                <label class="ui-appearance__segment-item">
                    <input
                        v-model="$root.styleElapsedTime"
                        type="radio"
                        name="styleElapsedTime"
                        autocomplete="off"
                        value="none"
                    />
                    <span>{{ $t("None") }}</span>
                </label>
            </div>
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

.ui-appearance__segment {
    display: inline-flex;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    padding: 0.1875rem;
    gap: 0.1875rem;
    width: fit-content;
}

.ui-appearance__segment-item {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.4375rem 0.875rem;
    border-radius: calc(var(--radius-control) - 2px);
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-appearance__segment-item input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
}

.ui-appearance__segment-item:has(input:checked) {
    background-color: var(--color-accent-500);
    color: white;
}

.ui-appearance__segment-item:hover:not(:has(input:checked)) {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}
</style>
