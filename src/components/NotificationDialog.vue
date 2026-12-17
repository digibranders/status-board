<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ $t("Setup Notification") }}
        </template>

        <form id="notification-dialog-form" @submit.prevent="submit">
            <div class="ui-notif__quick" role="group" :aria-label="$t('Popular services')">
                <button
                    v-for="pick in quickPicks"
                    :key="pick.value"
                    type="button"
                    class="ui-notif__quick-item"
                    :class="{ 'ui-notif__quick-item--active': notification.type === pick.value }"
                    @click="notification.type = pick.value"
                >
                    {{ pick.label }}
                </button>
            </div>

            <div class="ui-notif__field">
                <AppSelect
                    id="notification-type"
                    v-model="notification.type"
                    :label="$t('Notification Type')"
                    :options="[
                        { group: $t('notificationUniversal'), options: Object.entries(notificationNameList.universal).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationChatPlatforms'), options: Object.entries(notificationNameList.chatPlatforms).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationPushServices'), options: Object.entries(notificationNameList.pushServices).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationSmsServices'), options: Object.entries(notificationNameList.smsServices).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationEmail'), options: Object.entries(notificationNameList.email).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationIncidentManagement'), options: Object.entries(notificationNameList.incidentManagement).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationHomeAutomation'), options: Object.entries(notificationNameList.homeAutomation).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationOther'), options: Object.entries(notificationNameList.other).map(([value, label]) => ({ value, label })) },
                        { group: $t('notificationRegional'), options: Object.entries(notificationNameList.regional).map(([value, label]) => ({ value, label })) },
                    ]"
                />
            </div>

            <div class="ui-notif__field">
                <AppInput
                    id="notification-name"
                    v-model="notification.name"
                    type="text"
                    :label="$t('Friendly Name')"
                    required
                />
            </div>

            <!-- form body -->
            <div class="ui-notif__body">
                <component :is="currentForm" />
            </div>

            <div class="ui-notif__toggles">
                <hr class="ui-notif__divider" />

                <AppSwitch v-model="notification.isDefault">
                    {{ $t("Default enabled") }}
                </AppSwitch>
                <p class="ui-notif__help">
                    {{ $t("enableDefaultNotificationDescription") }}
                </p>

                <AppSwitch v-model="notification.applyExisting">
                    {{ $t("Apply on all existing monitors") }}
                </AppSwitch>
            </div>
        </form>

        <template #footer>
            <AppButton
                v-if="id"
                type="button"
                variant="danger"
                :disabled="processing"
                @click="deleteConfirm"
            >
                {{ $t("Delete") }}
            </AppButton>
            <AppButton type="button" variant="secondary" :disabled="processing" @click="test">
                {{ $t("Test") }}
            </AppButton>
            <AppButton type="submit" form="notification-dialog-form" variant="primary" :loading="processing" :disabled="processing">
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>

    <Confirm
        ref="confirmDelete"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="deleteNotification"
    >
        {{ $t("deleteNotificationMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "./Confirm.vue";
import NotificationFormList from "./notifications";

export default {
    components: {
        Confirm,
    },
    // The individual notification-provider forms (Telegram.vue, Slack.vue,
    // etc.) previously reached this dialog's `notification` object via
    // `$parent`, which worked because they used to be nested directly inside
    // a plain <div> modal. Now that the dialog body is wrapped by AppDialog
    // (a real Vue component), $parent for that dynamically-rendered form
    // resolves to AppDialog's internals instead of this component. provide/
    // inject is used so every provider form's existing
    // `notificationForm.notification` access keeps working regardless of
    // how many component layers sit in between.
    provide() {
        return {
            notificationForm: this,
        };
    },
    props: {},
    emits: ["added"],
    data() {
        return {
            isOpen: false,
            processing: false,
            id: null,
            notificationTypes: Object.keys(NotificationFormList).sort((a, b) => {
                return a.toLowerCase().localeCompare(b.toLowerCase());
            }),
            notification: {
                name: "",
                /** @type { null | keyof NotificationFormList } */
                type: null,
                isDefault: false,
                // Do not set default value here, please scroll to show()
            },
        };
    },

    computed: {
        currentForm() {
            if (!this.notification.type) {
                return null;
            }
            return NotificationFormList[this.notification.type];
        },

        /**
         * The most used services, shown as one click choices above the full list.
         * @returns {Array<{value: string, label: string}>} Picks that exist in this build
         */
        quickPicks() {
            const wanted = [ "smtp", "slack", "discord", "telegram", "webhook", "teams", "PagerDuty", "pushover" ];
            const all = Object.assign({}, ...Object.values(this.notificationNameList));
            return wanted.filter((value) => all[value]).map((value) => ({
                value,
                label: all[value],
            }));
        },

        notificationNameList() {
            // Universal - Adapters and multi-service wrapper libraries
            let universal = {
                apprise: this.$t("apprise"),
                webhook: "Webhook",
                aiAgentAutofix: "AI Agent Auto-Fix (Cloud PR)",
            };

            // Chat Platforms - Messaging apps and team communication tools
            let chatPlatforms = {
                bale: "Bale",
                Bitrix24: "Bitrix24",
                ClickUp: "ClickUp",
                discord: "Discord",
                max: this.$t("maxMessenger"),
                fluxer: "Fluxer",
                GoogleChat: "Google Chat (Google Workspace)",
                GrafanaOncall: "Grafana Oncall",
                HaloPSA: "Halo PSA",
                HeiiOnCall: "Heii On-Call",
                HomeAssistant: "Home Assistant",
                Keep: "Keep",
                Kook: "Kook",
                line: "LINE Messenger",
                matrix: "Matrix",
                mattermost: "Mattermost",
                Milky: "Milky(QQ)",
                nextcloudtalk: "Nextcloud Talk",
                nostr: "Nostr",
                OneChat: "OneChat",
                OneBot: "OneBot",
                pumble: "Pumble",
                "rocket.chat": "Rocket.Chat",
                signal: "Signal",
                slack: "Slack",
                stackfield: "Stackfield",
                teams: "Microsoft Teams",
                telegram: "Telegram",
                threema: "Threema",
                ZohoCliq: "ZohoCliq",
                CallMeBot: "CallMeBot (WhatsApp, Telegram Call, Facebook Messenger)",
                whapi: "WhatsApp (Whapi)",
                evolution: "WhatsApp (Evolution)",
                waha: "WhatsApp (WAHA)",
                Whatsapp360messenger: "WhatsApp (360messenger)",
                openwa: "WhatsApp (OpenWA)",
            };

            // Push Services - Push notification services
            let pushServices = {
                Bark: "Bark",
                gorush: "Gorush",
                gotify: "Gotify",
                MobilePush: this.$t("mobilePushChannel"),
                lunasea: "LunaSea",
                notifery: "Notifery",
                notifyapp: "Notify!",
                ntfy: "Ntfy",
                pinglet: "Pinglet",
                pushbullet: "Pushbullet",
                PushByTechulus: "Push by Techulus",
                pushover: "Pushover",
                pushy: "Pushy",
                signalgrid: "Signalgrid",
                Webpush: "Webpush",
            };

            // SMS Services - SMS and voice call providers
            let smsServices = {
                clicksendsms: "ClickSend SMS",
                Elks: "46elks",
                Cellsynt: "Cellsynt",
                gtxmessaging: "GtxMessaging",
                octopush: "Octopush",
                Onesender: "Onesender",
                plivo: "Plivo",
                SevenIO: "SevenIO",
                SMSEagle: "SMSEagle",
                SMSGateway: "SMS Gateway",
                SMSPartner: "SMS Partner",
                telnyx: "Telnyx",
                Teltonika: this.$t("Teltonika SMS Gateway"),
                twilio: "Twilio",
            };

            // Email - Email services
            let email = {
                Brevo: "Brevo",
                Resend: "Resend",
                SendGrid: "SendGrid",
                smtp: this.$t("smtp"),
                TurboSMTP: "TurboSMTP",
            };

            // Incident Management - On-call and alerting platforms
            let incidentManagement = {
                alerta: "Alerta",
                AlertNow: "AlertNow",
                Flowtriq: "Flowtriq",
                GoAlert: "GoAlert",
                GrafanaOncall: "Grafana Oncall",
                HeiiOnCall: "Heii On-Call",
                Keep: "Keep",
                Opsgenie: "Opsgenie",
                JiraServiceManagement: this.$t("Jira Service Management"),
                PagerDuty: "PagerDuty",
                PagerTree: "PagerTree",
                SIGNL4: "SIGNL4",
                Splunk: "Splunk",
                squadcast: "SquadCast",
            };

            // Home Automation - Smart home and IoT platforms
            let homeAutomation = {
                HomeAssistant: "Home Assistant",
                Indigo: "Indigo",
            };

            // Other Integrations
            let other = {
                GoogleSheets: "Google Sheets",
            };

            // Regional - Not supported in most regions or documentation is not in English
            let regional = {
                AliyunSMS: "AliyunSMS (阿里云短信服务)",
                bearsms: "BearSMS (Israel)",
                egosms: "EgoSMS (Uganda)",
                DingDing: "DingDing (钉钉自定义机器人)",
                Feishu: "Feishu (飞书)",
                FlashDuty: "FlashDuty (快猫星云)",
                FreeMobile: "FreeMobile (mobile.free.fr)",
                Ooredoo: "Ooredoo (Maldives)",
                PushDeer: "PushDeer",
                promosms: "PromoSMS",
                serwersms: "SerwerSMS.pl",
                SMSManager: "SmsManager (smsmanager.cz)",
                WeCom: "WeCom (企业微信群机器人)",
                ServerChan: "ServerChan (Server酱)",
                PushPlus: "PushPlus (推送加)",
                SpugPush: "SpugPush（Spug推送助手）",
                amootsms: "Amoot SMS",
                smsc: "SMSC",
                smsir: "SMS.IR",
                WPush: "WPush(wpush.cn)",
                WxPusher: "WxPusher SPT Push (WxPusher极简推送)",
                YZJ: "YZJ (云之家自定义机器人)",
                SMSPlanet: "SMSPlanet.pl",
                VK: "VK",
                VKTeams: "VKTeams",
            };

            // Sort by notification name alphabetically
            // https://stackoverflow.com/questions/1069666/sorting-object-property-by-values
            let sort = (list2) => {
                return Object.entries(list2)
                    .sort(([, a], [, b]) => a.localeCompare(b))
                    .reduce(
                        (r, [k, v]) => ({
                            ...r,
                            [k]: v,
                        }),
                        {}
                    );
            };

            return {
                universal: sort(universal),
                chatPlatforms: sort(chatPlatforms),
                pushServices: sort(pushServices),
                smsServices: sort(smsServices),
                email: sort(email),
                incidentManagement: sort(incidentManagement),
                homeAutomation: sort(homeAutomation),
                other: sort(other),
                regional: sort(regional),
            };
        },

        notificationFullNameList() {
            let list = {};
            // Combine all categories into a single list
            for (let category of Object.values(this.notificationNameList)) {
                for (let [key, value] of Object.entries(category)) {
                    list[key] = value;
                }
            }
            return list;
        },
    },

    watch: {
        "notification.type"(to, from) {
            let oldName;
            if (from) {
                oldName = this.getUniqueDefaultName(from);
            } else {
                oldName = "";
            }

            if (!this.notification.name || this.notification.name === oldName) {
                this.notification.name = this.getUniqueDefaultName(to);
            }
        },
    },
    methods: {
        /**
         * Show dialog to confirm deletion
         * @returns {void}
         */
        deleteConfirm() {
            this.isOpen = false;
            this.$refs.confirmDelete.show();
        },

        /**
         * Show settings for specified notification
         * @param {number} notificationID ID of notification to show
         * @returns {void}
         */
        show(notificationID) {
            if (notificationID) {
                this.id = notificationID;

                for (let n of this.$root.notificationList) {
                    if (n.id === notificationID) {
                        this.notification = JSON.parse(n.config);

                        // applyExisting is one time only, but it got saved to database previously. Workaround fix, set it to false here to deal with the problem.
                        this.notification.applyExisting = false;

                        break;
                    }
                }
            } else {
                this.id = null;
                this.notification = {
                    name: "",
                    type: "telegram",
                    isDefault: false,
                };
            }

            this.isOpen = true;
        },

        /**
         * Submit the form to the server
         * @returns {void}
         */
        submit() {
            this.processing = true;
            this.$root.getSocket().emit("addNotification", this.notification, this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.isOpen = false;

                    // Emit added event, doesn't emit edit.
                    if (!this.id) {
                        this.$emit("added", res.id);
                    }
                }
            });
        },

        /**
         * Test the notification endpoint
         * @returns {void}
         */
        test() {
            this.processing = true;
            this.$root.getSocket().emit("testNotification", this.notification, (res) => {
                this.$root.toastRes(res);
                this.processing = false;
            });
        },

        /**
         * Delete the notification endpoint
         * @returns {void}
         */
        deleteNotification() {
            this.processing = true;
            this.$root.getSocket().emit("deleteNotification", this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.isOpen = false;
                }
            });
        },
        /**
         * Get a unique default name for the notification
         * @param {keyof NotificationFormList} notificationKey
         * Notification to retrieve
         * @returns {string} Default name
         */
        getUniqueDefaultName(notificationKey) {
            let index = 1;
            let name = "";
            do {
                name = this.$t("defaultNotificationName", {
                    notification: this.notificationFullNameList[notificationKey].replace(/\(.+\)/, "").trim(),
                    number: index++,
                });
            } while (this.$root.notificationList.find((it) => it.name === name));
            return name;
        },
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

/* Provider forms stack fields without wrappers, keep consecutive fields apart */
.ui-notif__body :deep(.ui-field + .ui-field),
.ui-notif__body :deep(.form-text + .ui-field) {
    margin-top: 1rem;
}

.ui-notif__toggles {
    margin-top: 1.5rem;
}

.ui-notif__divider {
    margin-bottom: 1.5rem;
    border: none;
    border-top: 1px solid var(--border-subtle);
}

.ui-notif__help {
    margin: 0.25rem 0 1rem;
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-notif__quick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
}

.ui-notif__quick-item {
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-pill);
    background: transparent;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}

.ui-notif__quick-item:hover {
    border-color: var(--border-strong);
    color: var(--text-primary);
}

.ui-notif__quick-item--active {
    border-color: var(--color-accent-500);
    color: var(--color-accent-400);
}
</style>
