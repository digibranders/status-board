<template>
    <AuthSplitLayout
        v-if="show"
        wide
        headline="One-time setup."
        subheadline="Choose where your monitoring data lives. SQLite works great for most self-hosted setups."
    >
        <AppCard class="ui-setupdb__card">
            <form class="ui-setupdb__form" @submit.prevent="submit">
                <div v-if="info.runningSetup" class="ui-setupdb__running">
                    <div class="alert alert-success mx-3 px-4" role="alert">
                        <div class="d-flex align-items-center">
                            <strong>{{ $t("settingUpDatabaseMSG") }}</strong>
                            <div class="ms-3 pt-1">
                                <div class="spinner-border" role="status" aria-hidden="true"></div>
                            </div>
                        </div>
                    </div>
                </div>

                <template v-if="!info.runningSetup">
                    <AppSelect
                        v-model="$root.language"
                        class="ui-setupdb__short"
                        :label="$t('Language')"
                        :options="$i18n.availableLocales.map((lang) => ({ value: lang, label: $i18n.messages[lang].languageName }))"
                    />

                    <p class="ui-setupdb__short ui-setupdb__choose">
                        {{ $t("setupDatabaseChooseDatabase") }}
                    </p>

                    <div class="ui-setupdb__radio-group" role="group" :aria-label="$t('Basic radio toggle button group')">
                        <template v-if="info.isEnabledEmbeddedMariaDB">
                            <input
                                id="btnradio3"
                                v-model="dbConfig.type"
                                type="radio"
                                class="ui-setupdb__radio-input"
                                autocomplete="off"
                                value="embedded-mariadb"
                            />

                            <label class="ui-setupdb__radio-label" for="btnradio3">Embedded MariaDB</label>
                        </template>

                        <input
                            id="btnradio2"
                            v-model="dbConfig.type"
                            type="radio"
                            class="ui-setupdb__radio-input"
                            autocomplete="off"
                            value="mariadb"
                        />
                        <label class="ui-setupdb__radio-label" for="btnradio2">MariaDB/MySQL</label>

                        <input
                            id="btnradio1"
                            v-model="dbConfig.type"
                            type="radio"
                            class="ui-setupdb__radio-input"
                            autocomplete="off"
                            value="sqlite"
                        />
                        <label class="ui-setupdb__radio-label" for="btnradio1">SQLite</label>
                    </div>

                    <div v-if="dbConfig.type === 'embedded-mariadb'" class="ui-setupdb__short ui-setupdb__hint">
                        {{ $t("setupDatabaseEmbeddedMariaDB") }}
                    </div>

                    <div v-if="dbConfig.type === 'mariadb'" class="ui-setupdb__short ui-setupdb__hint">
                        {{ $t("setupDatabaseMariaDB") }}
                    </div>

                    <div v-if="dbConfig.type === 'sqlite'" class="ui-setupdb__short ui-setupdb__hint">
                        {{ $t("setupDatabaseSQLite") }}
                    </div>

                    <template v-if="dbConfig.type === 'mariadb'">
                        <AppInput
                            v-if="!isProvidedMariaDBSocket"
                            v-model="dbConfig.hostname"
                            type="text"
                            class="ui-setupdb__short"
                            :label="$t('Hostname')"
                            required
                        />

                        <AppInput
                            v-if="!isProvidedMariaDBSocket"
                            v-model="dbConfig.port"
                            type="text"
                            class="ui-setupdb__short"
                            :label="$t('Port')"
                            required
                        />

                        <div v-if="isProvidedMariaDBSocket" class="ui-setupdb__short ui-setupdb__socket-hint text-start">
                            <i18n-t keypath="mariadbSocketPathDetectedHelptext" tag="div" class="form-text">
                                <code>STATUS_BOARD_DB_SOCKET</code>
                            </i18n-t>
                        </div>

                        <hr v-if="isProvidedMariaDBSocket" class="ui-setupdb__short ui-setupdb__divider" />

                        <AppInput
                            v-model="dbConfig.username"
                            type="text"
                            class="ui-setupdb__short"
                            :label="$t('Username')"
                            required
                        />

                        <AppInput
                            v-model="dbConfig.password"
                            type="password"
                            class="ui-setupdb__short"
                            :label="$t('Password')"
                            required
                        />

                        <AppInput
                            v-model="dbConfig.dbName"
                            type="text"
                            class="ui-setupdb__short"
                            :label="$t('dbName')"
                            required
                        />

                        <div class="ui-setupdb__short ui-setupdb__ssl text-start">
                            <AppSwitch v-model="dbConfig.ssl">
                                {{ $t("enableSSL") }}
                                <span class="ui-setupdb__ssl-optional">({{ $t("Optional") }})</span>
                            </AppSwitch>
                            <div class="form-text mt-1">
                                {{ $t("mariadbUseSSLHelptext") }}
                            </div>
                        </div>

                        <div v-if="dbConfig.ssl" class="ui-setupdb__short ui-setupdb__ca">
                            <AppTextarea
                                id="caInput"
                                v-model="dbConfig.ca"
                                :label="$t('mariadbCaCertificateLabel')"
                                :help="$t('mariadbCaCertificateHelptext')"
                                placeholder="-----BEGIN CERTIFICATE-----"
                                :rows="5"
                            />
                        </div>
                    </template>

                    <AppButton type="submit" variant="primary" class="ui-setupdb__short ui-setupdb__submit" :disabled="disabledButton">
                        {{ $t("Next") }}
                    </AppButton>
                </template>
            </form>
        </AppCard>
    </AuthSplitLayout>
</template>

<script>
import axios from "axios";
import { useToast } from "vue-toastification";
import { sleep } from "../util.ts";
import AuthSplitLayout from "../components/AuthSplitLayout.vue";
const toast = useToast();

export default {
    components: {
        AuthSplitLayout,
    },
    data() {
        return {
            show: false,
            dbConfig: {
                type: undefined,
                port: 3306,
                hostname: "",
                username: "",
                password: "",
                dbName: "status_board",
                ssl: false,
                ca: "",
            },
            info: {
                needSetup: false,
                runningSetup: false,
                isEnabledEmbeddedMariaDB: false,
            },
        };
    },
    computed: {
        disabledButton() {
            return this.dbConfig.type === undefined || this.info.runningSetup;
        },
        isProvidedMariaDBSocket() {
            return this.info.isEnabledMariaDBSocket;
        },
    },
    async mounted() {
        let res = await axios.get("/setup-database-info");
        this.info = res.data;

        if (this.info && this.info.needSetup === false) {
            location.href = "/setup";
        } else {
            this.show = true;
        }
    },
    methods: {
        async submit() {
            this.info.runningSetup = true;

            try {
                await axios.post("/setup-database", {
                    dbConfig: this.dbConfig,
                });
                await sleep(2000);
                await this.goToMainServerWhenReady();
            } catch (e) {
                toast.error(e.response.data);
            } finally {
                this.info.runningSetup = false;
            }
        },

        async goToMainServerWhenReady() {
            try {
                console.log("Trying...");
                let res = await axios.get("/setup-database-info");
                if (res.data && res.data.needSetup === false) {
                    this.show = false;
                    location.href = "/setup";
                } else {
                    if (res.data) {
                        this.info = res.data;
                    }
                    throw new Error("not ready");
                }
            } catch (e) {
                console.log("Not ready yet");
                await sleep(2000);
                await this.goToMainServerWhenReady();
            }
        },

        test() {
            this.$root.toastError("not implemented");
        },
    },
};
</script>

<style scoped>
.ui-setupdb__card {
    width: 100%;
}

.ui-setupdb__form {
    text-align: center;
    display: flex;
    justify-content: center;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
}

.ui-setupdb__running {
    margin-top: 2rem;
}

.ui-setupdb__short {
    width: 100%;
    max-width: 300px;
}

.ui-setupdb__choose {
    margin-top: 1rem;
    color: var(--text-secondary);
}

.ui-setupdb__hint {
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-setupdb__radio-group {
    display: flex;
    gap: 0.375rem;
}

.ui-setupdb__radio-input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
}

.ui-setupdb__radio-label {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 160px;
    min-height: 3.4375rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-control);
    border: 1px solid var(--border-default);
    background-color: var(--surface-raised);
    color: var(--text-primary);
    font-size: 0.9375rem;
    font-weight: 600;
    text-align: center;
    cursor: pointer;
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-setupdb__radio-input:checked + .ui-setupdb__radio-label {
    background-color: var(--color-accent-500);
    border-color: var(--color-accent-500);
    color: white;
}

.ui-setupdb__radio-input:focus-visible + .ui-setupdb__radio-label {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-setupdb__socket-hint {
    color: var(--text-secondary);
    font-size: 0.8125rem;
}

.ui-setupdb__divider {
    width: 100%;
    max-width: 300px;
    border-color: var(--border-subtle);
}

.ui-setupdb__ssl-optional {
    font-weight: 400;
    color: var(--text-tertiary);
    font-size: 0.8125rem;
}

.ui-setupdb__ca {
    text-align: left;
}

.ui-setupdb__submit {
    margin-top: 0.5rem;
}
</style>
