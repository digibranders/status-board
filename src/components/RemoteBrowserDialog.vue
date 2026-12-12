<template>
    <AppDialog v-model="isOpen" size="sm">
        <template #title>
            {{ $t("Add a Remote Browser") }}
        </template>

        <form id="remote-browser-dialog-form" class="ui-remote-browser__body" @submit.prevent="submit">
            <AppInput
                v-model="remoteBrowser.name"
                type="text"
                :label="$t('Friendly Name')"
                required
            />

            <div class="ui-remote-browser__field">
                <AppInput
                    v-model="remoteBrowser.url"
                    type="text"
                    :label="$t('URL')"
                    required
                />

                <i18n-t tag="div" keypath="Example:" class="ui-remote-browser__help">
                    <code>ws://chrome.browserless.io/playwright?token=YOUR-API-TOKEN</code>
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
            <AppButton type="submit" form="remote-browser-dialog-form" variant="primary" :disabled="processing" :loading="processing">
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
        {{ $t("deleteRemoteBrowserMessage") }}
    </Confirm>
</template>

<script>
import Confirm from "./Confirm.vue";

export default {
    components: {
        Confirm,
    },
    props: {},
    emits: ["added"],
    data() {
        return {
            isOpen: false,
            processing: false,
            id: null,
            remoteBrowser: {
                name: "",
                url: "",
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
         * @param {number} remoteBrowserID ID of host to show
         * @returns {void}
         */
        show(remoteBrowserID) {
            if (remoteBrowserID) {
                let found = false;

                this.id = remoteBrowserID;

                for (let n of this.$root.remoteBrowserList) {
                    if (n.id === remoteBrowserID) {
                        this.remoteBrowser = n;
                        found = true;
                        break;
                    }
                }

                if (!found) {
                    this.$root.toastError(this.$t("Remote Browser not found!"));
                }
            } else {
                this.id = null;
                this.remoteBrowser = {
                    name: "",
                    url: "",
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
            this.$root.getSocket().emit("addRemoteBrowser", this.remoteBrowser, this.id, (res) => {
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
            this.$root.getSocket().emit("testRemoteBrowser", this.remoteBrowser, (res) => {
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
            this.$root.getSocket().emit("deleteRemoteBrowser", this.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.isOpen = false;
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-remote-browser__body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-remote-browser__field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.ui-remote-browser__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
    overflow-wrap: anywhere;
}

.ui-remote-browser__help code {
    overflow-wrap: anywhere;
    word-break: break-word;
}
</style>
