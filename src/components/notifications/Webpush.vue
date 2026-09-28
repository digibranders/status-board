<template>
    <AppButton
        class="ui-webpush__btn"
        type="button"
        :variant="browserSupportsServiceWorkers ? 'primary' : 'danger'"
        :disabled="!btnEnabled"
        :loading="processing"
        @click="registerWebpush"
    >
        <span v-if="!processing && notificationForm.notification.subscription">✓</span>
        {{ btnText }}
    </AppButton>

    <div class="ui-webpush__help">
        {{ $t("Webpush Helptext") }}
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    data() {
        return {
            btnEnabled: false,
            btnText: "",
            processing: false,
            browserSupportsServiceWorkers: false,
            publicVapidKey: null,
        };
    },
    mounted() {
        if (this.notificationForm.notification.subscription) {
            this.btnEnabled = false;
            this.browserSupportsServiceWorkers = true;
            this.btnText = this.$t("Notifications Enabled");
        } else {
            if ("serviceWorker" in navigator) {
                this.btnText = this.$t("Allow Notifications");
                this.browserSupportsServiceWorkers = true;
                this.btnEnabled = true;
            } else {
                this.btnText = this.$t("Browser not supported");
                this.browserSupportsServiceWorkers = false;
                this.btnEnabled = false;
            }
        }
    },
    methods: {
        async registerWebpush() {
            this.processing = true;

            try {
                const publicKey = await new Promise((resolve, reject) => {
                    this.$root.getSocket().emit("getWebpushVapidPublicKey", (resp) => {
                        if (!resp.ok) {
                            reject(new Error(resp.msg));
                        }
                        console.log(resp.msg);
                        resolve(resp.msg);
                    });
                });

                const permission = await Notification.requestPermission();
                if (permission !== "granted") {
                    this.$root.toastRes({
                        ok: false,
                        msg: this.$t("Unable to get permission to notify"),
                    });
                    this.processing = false;
                    return;
                }

                const registration = await navigator.serviceWorker.ready;

                const subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: publicKey,
                });

                this.notificationForm.notification.subscription = subscription;
                this.btnEnabled = false;
                this.browserSupportsServiceWorkers = true;
                this.btnText = this.$t("Notifications Enabled");
            } catch (error) {
                console.error("Subscription failed:", error);
                this.$root.toastRes({
                    ok: false,
                    msg: error,
                });
            } finally {
                this.processing = false;
            }
        },
    },
};
</script>

<style scoped>
.ui-webpush__btn {
    margin-bottom: 0.75rem;
}

.ui-webpush__help {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}
</style>
