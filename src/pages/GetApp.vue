<template>
    <AuthSplitLayout headline="Alerts on your phone." subheadline="Get the Status Board Android app and hear about outages as they happen.">
        <div class="ui-app__card">
            <div class="ui-app__header">
                <h2>Android app</h2>
                <p>Download the APK and open it on your phone. Android asks you to allow installs the first time.</p>
            </div>

            <div class="ui-app__actions">
                <AppButton variant="primary" :href="apkUrl">Download APK</AppButton>
            </div>

            <p class="ui-app__notice">
                The latest release, with its checksum and notes, is on
                <a :href="releasesUrl" target="_blank" rel="noopener">GitHub</a>.
            </p>
            <p class="ui-app__notice">An iPhone app is not available yet.</p>

            <router-link class="ui-app__back" to="/dashboard">Back to Status Board</router-link>
        </div>
    </AuthSplitLayout>
</template>

<script>
import AuthSplitLayout from "../components/AuthSplitLayout.vue";

// Fixed name attached to every app release, so this link always points at the newest APK
const RELEASE_BASE = "https://github.com/digibranders/status-board/releases";

export default {
    components: { AuthSplitLayout },
    data() {
        return {
            apkUrl: `${RELEASE_BASE}/latest/download/status-board.apk`,
            releasesUrl: `${RELEASE_BASE}/latest`,
        };
    },
};
</script>

<style scoped>
.ui-app__card {
    width: 100%;
}

.ui-app__header {
    margin-bottom: 1.75rem;
}

.ui-app__header h2 {
    font-size: 1.375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 0.375rem;
}

.ui-app__header p,
.ui-app__notice {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin: 0;
}

.ui-app__actions {
    margin-bottom: 1.25rem;
}

.ui-app__notice + .ui-app__notice {
    margin-top: 0.75rem;
}

.ui-app__notice a {
    color: var(--text-primary);
    text-decoration: underline;
}

.ui-app__back {
    display: inline-block;
    margin-top: 1.25rem;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}
</style>
