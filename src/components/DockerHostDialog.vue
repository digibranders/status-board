<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ $t("Setup Docker Host") }}
        </template>

        <form @submit.prevent="submit">
            <div class="ui-docker-host__field">
                <AppInput id="docker-name" v-model="dockerHost.name" type="text" :label="$t('Friendly Name')" required />
            </div>

            <div class="ui-docker-host__field">
                <AppSelect
                    id="docker-type"
                    v-model="dockerHost.dockerType"
                    :label="$t('Connection Type')"
                    :options="connectionTypes.map((type) => ({ value: type, label: $t(type) }))"
                />
            </div>

            <div class="ui-docker-host__field">
                <AppInput
                    id="docker-daemon"
                    v-model="dockerHost.dockerDaemon"
                    type="text"
                    :label="$t('Docker Daemon')"
                    required
                />

                <i18n-t tag="div" keypath="Examples:" class="ui-docker-host__help">
                    <ul class="ui-docker-host__examples">
                        <li><code>/var/run/docker.sock</code></li>
                        <li><code>http://localhost:2375</code></li>
                        <li><code>https://localhost:2376 (TLS)</code></li>
                    </ul>
                </i18n-t>
            </div>
        </form>

        <template #footer>
            <AppButton v-if="id" variant="danger" :disabled="processing" @click="deleteConfirm">
                {{ $t("Delete") }}
            </AppButton>
            <AppButton variant="secondary" :disabled="processing" @click="test">
                {{ $t("Test") }}
            </AppButton>
            <AppButton variant="primary" :loading="processing" :disabled="processing" @click="submit">
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>

    <Confirm
        ref="confirmDelete"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="deleteDockerHost"
    >
        {{ $t("deleteDockerHostMsg") }}
    </Confirm>
</template>

<script lang="ts">
import Confirm from "./Confirm.vue";

export default {
    components: {
        Confirm,
    },
    props: {},
    emits: ["added", "deleted"],
    data() {
        return {
            isOpen: false,
            processing: false,
            id: null,
            connectionTypes: ["socket", "tcp"],
            dockerHost: {
                name: "",
                dockerDaemon: "",
                dockerType: "",
                // Do not set default value here, please scroll to show()
            },
        };
    },

    methods: {
        /**
         * Confirm deletion of docker host
         * @returns {void}
         */
        deleteConfirm() {
            this.isOpen = false;
            this.$refs.confirmDelete.show();
        },

        /**
         * Show specified docker host
         * @param {number} dockerHostID ID of host to show
         * @returns {void}
         */
        show(dockerHostID) {
            if (dockerHostID) {
                let found = false;

                this.id = dockerHostID;

                for (let n of this.$root.dockerHostList) {
                    if (n.id === dockerHostID) {
                        this.dockerHost = n;
                        found = true;
                        break;
                    }
                }

                if (!found) {
                    this.$root.toastError("Docker Host not found!");
                }
            } else {
                this.id = null;
                this.dockerHost = {
                    name: "",
                    dockerType: "socket",
                    dockerDaemon: "/var/run/docker.sock",
                };
            }

            this.isOpen = true;
        },

        /**
         * Add docker host
         * @returns {void}
         */
        submit() {
            this.processing = true;
            this.$root.getSocket().emit("addDockerHost", this.dockerHost, this.id, (res) => {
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
         * Test the docker host
         * @returns {void}
         */
        test() {
            this.processing = true;
            this.$root.getSocket().emit("testDockerHost", this.dockerHost, (res) => {
                this.$root.toastRes(res);
                this.processing = false;
            });
        },

        /**
         * Delete this docker host
         * @returns {void}
         */
        deleteDockerHost() {
            this.processing = true;
            this.$root.getSocket().emit("deleteDockerHost", this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.$emit("deleted", this.id);
                    this.isOpen = false;
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-docker-host__field {
    margin-bottom: 1rem;
}

.ui-docker-host__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    margin-top: 0.375rem;
}

.ui-docker-host__examples {
    margin: 0.25rem 0 0;
    padding-left: 1.25rem;
}
</style>
