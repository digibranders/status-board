<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.googleSheetsWebhookUrl"
            type="password"
            :label="$t('Google Apps Script Webhook URL')"
            required
            placeholder="https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec"
            autocomplete="off"
            :help="$t('Deploy a Google Apps Script as a web app and paste the URL here')"
        />
    </div>

    <div class="ui-notif__guide">
        <h6 class="ui-notif__guide-title">{{ $t("Quick Setup Guide") }}:</h6>
        <ol class="ui-notif__guide-list">
            <li>{{ $t("Open your Google Spreadsheet") }}</li>
            <li>{{ $t("Go to Extensions → Apps Script") }}</li>
            <li>{{ $t("Paste the script code (see below)") }}</li>
            <li>{{ $t("Click Deploy → New deployment → Web app") }}</li>
            <li>{{ $t("Set 'Execute as: Me' and 'Who has access: Anyone'") }}</li>
            <li>{{ $t("Copy the web app URL and paste it above") }}</li>
        </ol>
    </div>

    <ToggleSection :heading="$t('Google Apps Script Code')">
        <div class="ui-notif__field">
            <textarea
                readonly
                class="ui-notif__textarea"
                rows="15"
                :value="scriptCode"
            />
            <AppButton variant="secondary" size="sm" type="button" class="ui-notif__copy-btn" @click="copyScript">
                {{ $t("Copy to Clipboard") }}
            </AppButton>
        </div>
    </ToggleSection>
</template>

<script>
import ToggleSection from "../ToggleSection.vue";

// Google Apps Script code for logging to spreadsheet
const GOOGLE_APPS_SCRIPT_CODE = `function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var data = JSON.parse(e.postData.contents);

  // Add header row if sheet is empty
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Timestamp', 'Status', 'Monitor Name', 'URL', 'Message', 'Response Time', 'Status Code']);
  }

  // Add data row
  sheet.appendRow([
    data.timestamp,
    data.status,
    data.monitorName,
    data.monitorUrl,
    data.message,
    data.responseTime,
    data.statusCode
  ]);

  return ContentService.createTextOutput(JSON.stringify({result: 'success'}))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export default {
    inject: [ "notificationForm" ],
    components: {
        ToggleSection,
    },
    computed: {
        scriptCode() {
            return GOOGLE_APPS_SCRIPT_CODE;
        },
    },
    methods: {
        copyScript() {
            try {
                navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
                alert(this.$t("Copied to clipboard!"));
            } catch (error) {
                alert(this.$t("Failed to copy to clipboard"));
            }
        },
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__guide {
    border-radius: var(--radius-panel);
    padding: 0.75rem 1rem;
    font-size: 0.875rem;
    border: 1px solid color-mix(in srgb, var(--color-accent-500) 30%, transparent);
    background-color: color-mix(in srgb, var(--color-accent-500) 12%, transparent);
    color: var(--text-primary);
    margin-bottom: 1rem;
}

.ui-notif__guide-title {
    margin: 0 0 0.75rem;
    font-weight: 600;
}

.ui-notif__guide-list {
    margin: 0;
    padding-left: 1.25rem;
    line-height: 1.8;
}

.ui-notif__textarea {
    width: 100%;
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    padding: 0.5rem 0.75rem;
    resize: vertical;
}

.ui-notif__textarea:focus {
    outline: none;
    border-color: var(--color-accent-500);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}

.ui-notif__copy-btn {
    margin-top: 0.5rem;
}
</style>
