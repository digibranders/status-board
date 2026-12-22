<template>
    <div class="ui-settings">
        <AppCard v-if="$root.isMobile" class="ui-settings__mobile-links">
            <router-link v-if="$root.canOpen('/manage-status-page')" to="/manage-status-page" class="ui-settings__mobile-link">
                <font-awesome-icon icon="stream" />
                {{ $t("Status Pages") }}
            </router-link>
            <router-link v-if="$root.canOpen('/reports')" to="/reports" class="ui-settings__mobile-link">
                <font-awesome-icon icon="file" />
                {{ $t("Reports") }}
            </router-link>
            <router-link v-if="$root.canOpen('/maintenance')" to="/maintenance" class="ui-settings__mobile-link">
                <font-awesome-icon icon="wrench" />
                {{ $t("Maintenance") }}
            </router-link>
        </AppCard>

        <PageHeader v-show="show" :title="$t('Settings')" />

        <AppCard class="ui-settings__shell">
            <div class="ui-settings__layout">
                <nav v-if="showSubMenu" class="ui-settings__nav">
                    <div v-for="group in menuGroups" :key="group.title" class="ui-settings__group">
                        <span class="ui-settings__group-title">{{ group.title }}</span>
                        <router-link
                            v-for="key in group.keys"
                            :key="key"
                            :to="`/settings/${key}`"
                            class="ui-settings__nav-link"
                            active-class="ui-settings__nav-link--active"
                        >
                            {{ subMenus[key].title }}
                        </router-link>
                    </div>

                    <!-- Logout Button -->
                    <a
                        v-if="$root.isMobile && $root.loggedIn"
                        class="ui-settings__nav-link ui-settings__nav-link--logout"
                        @click.prevent="$root.logout"
                    >
                        <font-awesome-icon icon="sign-out-alt" />
                        {{ $t("Logout") }}
                    </a>
                </nav>
                <div class="ui-settings__content">
                    <div v-if="currentPage" class="ui-settings__content-header">
                        <router-link
                            v-if="$root.isMobile"
                            to="/settings"
                            class="ui-settings__back-link"
                            :aria-label="$t('Back')"
                        >
                            <font-awesome-icon icon="chevron-left" />
                        </router-link>
                        {{ subMenus[currentPage].title }}
                    </div>
                    <div class="ui-settings__content-body">
                        <router-view v-slot="{ Component }">
                            <transition name="slide-fade" appear>
                                <component :is="Component" />
                            </transition>
                        </router-view>
                    </div>
                </div>
            </div>
        </AppCard>
    </div>
</template>

<script>
import { useRoute } from "vue-router";

export default {
    // The settings sub-pages (General.vue, Tags.vue, etc.) previously walked
    // up a hardcoded $parent.$parent.$parent chain to reach this page's
    // settings/saveSettings/settingsLoaded. That chain broke when the shell
    // markup gained an extra component layer (AppCard) during the design
    // system migration, since $parent depth is structural, not semantic.
    // provide/inject is used instead so it no longer depends on exact
    // nesting depth.
    provide() {
        return {
            settingsPage: this,
        };
    },
    data() {
        return {
            show: true,
            settings: {},
            settingsLoaded: false,
        };
    },

    computed: {
        currentPage() {
            let pathSplit = useRoute().path.split("/");
            let pathEnd = pathSplit[pathSplit.length - 1];
            if (!pathEnd || pathEnd === "settings") {
                return null;
            }
            return pathEnd;
        },

        showSubMenu() {
            if (this.$root.isMobile) {
                return !this.currentPage;
            } else {
                return true;
            }
        },

        /**
         * Settings sections grouped by purpose. Every key must exist in subMenus.
         * @returns {Array<{title: string, keys: string[]}>} Groups in display order
         */
        menuGroups() {
            const groups = [
                { title: this.$t("Account"),
                    keys: [ "general", "appearance", "security", "team", "api-keys" ] },
                { title: this.$t("Monitoring"),
                    keys: [ "notifications", "alert-rules", "mobile-app", "monitor-history", "tags", "proxies", "docker-hosts", "remote-browsers" ] },
                { title: this.$t("System"),
                    keys: [ "reverse-proxy", "about" ] },
            ];
            return groups
                .map((group) => ({ ...group, keys: group.keys.filter((key) => this.$root.canOpen(`/settings/${key}`)) }))
                .filter(({ keys }) => keys.length > 0);
        },

        subMenus() {
            return {
                general: {
                    title: this.$t("General"),
                },
                appearance: {
                    title: this.$t("Appearance"),
                },
                notifications: {
                    title: this.$t("Notifications"),
                },
                "alert-rules": {
                    title: this.$t("Alert rules"),
                },
                "mobile-app": {
                    title: this.$t("Mobile app"),
                },
                "reverse-proxy": {
                    title: this.$t("Reverse Proxy"),
                },
                tags: {
                    title: this.$t("Tags"),
                },
                "monitor-history": {
                    title: this.$t("Monitor History"),
                },
                "docker-hosts": {
                    title: this.$t("Docker Hosts"),
                },
                "remote-browsers": {
                    title: this.$t("Remote Browsers"),
                },
                security: {
                    title: this.$t("Security"),
                },
                team: {
                    title: this.$t("Team"),
                },
                "api-keys": {
                    title: this.$t("API Keys"),
                },
                proxies: {
                    title: this.$t("Proxies"),
                },
                about: {
                    title: this.$t("About"),
                },
            };
        },
    },

    watch: {
        "$root.isMobile"() {
            this.loadGeneralPage();
        },
    },

    mounted() {
        this.loadSettings();
        this.loadGeneralPage();
    },

    methods: {
        /**
         * Load the general settings page
         * For desktop only, on mobile do nothing
         * @returns {void}
         */
        loadGeneralPage() {
            if (!this.currentPage && !this.$root.isMobile) {
                this.$router.push(this.$root.isAdmin ? "/settings/general" : "/settings/appearance");
            }
        },

        /**
         * Load settings from server
         * @returns {void}
         */
        loadSettings() {
            this.$root.getSocket().emit("getSettings", (res) => {
                this.settings = res.data;

                if (this.settings.checkUpdate === undefined) {
                    this.settings.checkUpdate = true;
                }

                if (this.settings.searchEngineIndex === undefined) {
                    this.settings.searchEngineIndex = false;
                }

                if (this.settings.entryPage === undefined) {
                    this.settings.entryPage = "dashboard";
                }

                if (this.settings.nscd === undefined) {
                    this.settings.nscd = true;
                }

                if (this.settings.keepDataPeriodDays === undefined) {
                    this.settings.keepDataPeriodDays = 180;
                }

                if (this.settings.tlsExpiryNotifyDays === undefined) {
                    this.settings.tlsExpiryNotifyDays = [7, 14, 21];
                }

                if (this.settings.domainExpiryNotifyDays === undefined) {
                    this.settings.domainExpiryNotifyDays = [7, 14, 21];
                }

                if (this.settings.trustProxy === undefined) {
                    this.settings.trustProxy = false;
                }

                this.settingsLoaded = true;
            });
        },

        /**
         * Callback for saving settings
         * @callback saveSettingsCB
         * @param {object} res Result of operation
         * @returns {void}
         */

        /**
         * Save Settings
         * @param {saveSettingsCB} callback Callback for socket response
         * @param {string} currentPassword Only need for disableAuth to true
         * @returns {void}
         */
        saveSettings(callback, currentPassword) {
            let valid = this.validateSettings();
            if (valid.success) {
                this.$root.getSocket().emit("setSettings", this.settings, currentPassword, (res) => {
                    this.$root.toastRes(res);
                    this.loadSettings();

                    if (callback) {
                        callback();
                    }
                });
            } else {
                this.$root.toastError(valid.msg);
            }
        },

        /**
         * Ensure settings are valid
         * @returns {object} Contains success state and error msg
         */
        validateSettings() {
            if (this.settings.keepDataPeriodDays < 0) {
                return {
                    success: false,
                    msg: this.$t("dataRetentionTimeError"),
                };
            }
            return {
                success: true,
                msg: "",
            };
        },
    },
};
</script>

<style scoped>
.ui-settings__mobile-links {
    display: flex;
    flex-direction: column;
    margin-bottom: 1rem;
}

.ui-settings__mobile-link {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.625rem 0;
    color: var(--text-primary);
    text-decoration: none;
    font-size: 0.875rem;
}

/* Only the shell's own card body, so cards nested in a settings page keep their padding */
.ui-settings__shell > :deep(.ui-card__body) {
    padding: 0;
}

/* A card inside the shell sits on the same surface, so its edge needs the default border to be seen */
.ui-settings__shell :deep(.ui-card) {
    border-color: var(--border-default);
}

.ui-settings__layout {
    display: flex;
    align-items: stretch;
    min-height: calc(100vh - 12rem);
}

.ui-settings__nav {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    width: 15rem;
    flex-shrink: 0;
    padding: 1rem 0.75rem;
    border-right: 1px solid var(--border-subtle);
}

.ui-settings__group {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.ui-settings__group + .ui-settings__group {
    margin-top: var(--space-4);
}

.ui-settings__group-title {
    padding: 0 0.75rem 0.25rem;
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-settings__nav-link {
    display: block;
    border-radius: var(--radius-control);
    padding: 0.5625rem 0.875rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-secondary);
    text-decoration: none;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-settings__nav-link:hover {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}

.ui-settings__nav-link--active {
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, transparent);
    color: var(--color-accent-400);
}

.ui-settings__nav-link--logout {
    color: var(--color-down);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 0.625rem;
}

.ui-settings__nav-link--logout:hover {
    background-color: color-mix(in srgb, var(--color-down) 12%, transparent);
    color: var(--color-down);
}

.ui-settings__content {
    flex: 1;
    min-width: 0;
}

.ui-settings__content-header {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    border-bottom: 1px solid var(--border-subtle);
    padding: 1.0625rem 1.25rem;
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-settings__back-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    font-size: 0.9rem;
}

.ui-settings__back-link:hover {
    color: var(--text-primary);
}

.ui-settings__content-body {
    padding: 1.25rem;
    font-size: 0.875rem;
}

@media (max-width: 991px) {
    .ui-settings__layout {
        display: block;
    }

    .ui-settings__nav {
        width: 100%;
        border-right: none;
    }

    .ui-settings__content-header {
        padding: 1rem 0;
        border-bottom: none;
    }

    .ui-settings__content-body {
        padding: 0 0.5rem;
    }
}
</style>
