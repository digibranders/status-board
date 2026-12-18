<template>
    <div class="ui-notif__field">
        <AppSelect
            id="autofix-mode"
            v-model="notificationForm.notification.autofixMode"
            :label="$t('autofixDispatchMode')"
            :options="[
                { value: 'github_dispatch', label: $t('autofixModeGithub') },
                { value: 'claude_routine', label: $t('autofixModeClaudeRoutine') },
                { value: 'webhook_autofix', label: $t('autofixModeWebhook') },
            ]"
        />
        <p class="ui-notif__help">{{ $t("autofixModeHelp") }}</p>
    </div>

    <div class="ui-notif__field">
        <AppSelect
            id="autofix-agent"
            v-model="notificationForm.notification.autofixPreferredAgent"
            :label="$t('autofixPreferredAgent')"
            :options="[
                { value: 'auto', label: 'Auto (Claude or Codex workflow)' },
                { value: 'claude', label: 'Claude Code' },
                { value: 'codex', label: 'OpenAI Codex' },
            ]"
        />
    </div>

    <div
        v-if="
            notificationForm.notification.autofixMode === 'github_dispatch' ||
            notificationForm.notification.autofixMode === 'claude_routine'
        "
        class="ui-notif__field"
    >
        <AppInput
            id="autofix-gh-repo"
            v-model="notificationForm.notification.autofixGithubRepo"
            type="text"
            :label="$t('autofixGithubRepo')"
            placeholder="owner/repository"
            required
        />
        <p v-if="notificationForm.notification.autofixMode === 'claude_routine'" class="ui-notif__help">
            {{ $t("autofixRoutineRepoHelp") }}
        </p>
    </div>

    <template v-if="notificationForm.notification.autofixMode === 'github_dispatch'">
        <div class="ui-notif__field">
            <label for="autofix-gh-token" class="ui-notif__label">{{ $t("autofixGithubToken") }}</label>
            <HiddenInput
                id="autofix-gh-token"
                v-model="notificationForm.notification.autofixGithubToken"
                :required="true"
                autocomplete="new-password"
            />
            <p class="ui-notif__help">{{ $t("autofixGithubTokenHelp") }}</p>
        </div>

        <div class="ui-notif__field">
            <AppInput
                id="autofix-event-type"
                v-model="notificationForm.notification.autofixEventType"
                type="text"
                :label="$t('autofixEventType')"
                placeholder="status-board-alert"
            />
        </div>
    </template>

    <template v-else>
        <div class="ui-notif__field">
            <AppInput
                id="autofix-endpoint-url"
                v-model="notificationForm.notification.autofixEndpointUrl"
                type="url"
                :label="$t('autofixEndpointUrl')"
                pattern="https?://.+"
                placeholder="https://..."
                required
            />
        </div>

        <div class="ui-notif__field">
            <label for="autofix-bearer-token" class="ui-notif__label">{{ $t("autofixBearerToken") }}</label>
            <HiddenInput
                id="autofix-bearer-token"
                v-model="notificationForm.notification.autofixBearerToken"
                autocomplete="new-password"
            />
            <p v-if="notificationForm.notification.autofixMode === 'claude_routine'" class="ui-notif__help">
                {{ $t("autofixRoutineTokenHelp") }}
            </p>
        </div>

        <div v-if="notificationForm.notification.autofixMode === 'webhook_autofix'" class="ui-notif__field">
            <label for="autofix-webhook-secret" class="ui-notif__label">{{ $t("autofixWebhookSecret") }}</label>
            <HiddenInput
                id="autofix-webhook-secret"
                v-model="notificationForm.notification.autofixWebhookSecret"
                autocomplete="new-password"
            />
        </div>
    </template>

    <div class="ui-notif__field">
        <AppInput
            id="autofix-cooldown"
            v-model.number="notificationForm.notification.autofixCooldownMinutes"
            type="number"
            min="0"
            max="10080"
            :label="$t('autofixCooldownMinutes')"
        />
    </div>

    <div class="ui-notif__field">
        <AppTextarea
            id="autofix-instructions"
            v-model="notificationForm.notification.autofixInstructions"
            :label="$t('autofixInstructions')"
            :rows="3"
            placeholder="Run npm test before opening a PR; target branch main."
        />
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    components: {
        HiddenInput,
    },
    inject: ["notificationForm"],
    mounted() {
        this.notificationForm.notification.autofixMode ||= "github_dispatch";
        this.notificationForm.notification.autofixPreferredAgent ||= "auto";
        this.notificationForm.notification.autofixEventType ||= "status-board-alert";
        this.notificationForm.notification.autofixCooldownMinutes ??= 60;
    },
};
</script>
