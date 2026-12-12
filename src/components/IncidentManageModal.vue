<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ $t("Edit Incident") }}
        </template>

        <form @submit.prevent="submit">
            <div class="ui-incident__field">
                <AppInput
                    id="incident-title"
                    v-model="form.title"
                    type="text"
                    :label="$t('Title')"
                    :placeholder="$t('Incident title')"
                    required
                />
            </div>

            <div class="ui-incident__field">
                <AppTextarea
                    id="incident-content"
                    v-model="form.content"
                    :label="$t('Content')"
                    rows="4"
                    :placeholder="$t('Incident description')"
                    required
                />
            </div>

            <div class="ui-incident__field">
                <AppSelect
                    id="incident-style"
                    v-model="form.style"
                    :label="$t('Style')"
                    :options="[
                        { value: 'info', label: $t('info') },
                        { value: 'warning', label: $t('warning') },
                        { value: 'danger', label: $t('danger') },
                        { value: 'primary', label: $t('primary') },
                        { value: 'light', label: $t('light') },
                        { value: 'dark', label: $t('dark') },
                    ]"
                />
            </div>

            <div class="ui-incident__field">
                <AppCheckbox v-model="form.pin">
                    {{ $t("Pin this incident") }}
                </AppCheckbox>
                <div class="ui-incident__help">
                    {{ $t("Pinned incidents are shown prominently on the status page") }}
                </div>
            </div>
        </form>

        <template #footer>
            <AppButton variant="secondary" @click="isOpen = false">
                {{ $t("Cancel") }}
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
        @yes="confirmDeleteIncident"
    >
        {{ $t("deleteIncidentMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "./Confirm.vue";

export default {
    name: "IncidentManageModal",
    components: {
        Confirm,
    },
    props: {
        slug: {
            type: String,
            required: true,
        },
    },
    emits: ["incident-updated"],
    data() {
        return {
            isOpen: false,
            processing: false,
            incidentId: null,
            pendingDeleteIncident: null,
            form: {
                title: "",
                content: "",
                style: "warning",
                pin: true,
            },
        };
    },
    methods: {
        /**
         * Show the modal for editing an existing incident
         * @param {object} incident - The incident to edit
         * @returns {void}
         */
        showEdit(incident) {
            this.incidentId = incident.id;
            this.form = {
                title: incident.title,
                content: incident.content,
                style: incident.style || "warning",
                pin: !!incident.pin,
            };
            this.isOpen = true;
        },

        /**
         * Show delete confirmation dialog
         * @param {object} incident - The incident to delete
         * @returns {void}
         */
        showDelete(incident) {
            this.pendingDeleteIncident = incident;
            this.$refs.confirmDelete.show();
        },

        /**
         * Submit the form to edit the incident
         * @returns {void}
         */
        submit() {
            if (!this.form.title || this.form.title.trim() === "") {
                this.$root.toastError(this.$t("Please input title"));
                return;
            }

            if (!this.form.content || this.form.content.trim() === "") {
                this.$root.toastError(this.$t("Please input content"));
                return;
            }

            this.processing = true;

            this.$root.getSocket().emit("editIncident", this.slug, this.incidentId, this.form, (res) => {
                this.processing = false;
                this.$root.toastRes(res);
                if (res.ok) {
                    this.isOpen = false;
                    this.$emit("incident-updated");
                }
            });
        },

        /**
         * Confirm and delete the incident
         * @returns {void}
         */
        confirmDeleteIncident() {
            if (!this.pendingDeleteIncident) {
                return;
            }

            this.$root.getSocket().emit("deleteIncident", this.slug, this.pendingDeleteIncident.id, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.$emit("incident-updated");
                }
                this.pendingDeleteIncident = null;
            });
        },
    },
};
</script>

<style scoped>
.ui-incident__field {
    margin-bottom: 1rem;
}

.ui-incident__help {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
    margin-top: 0.375rem;
}
</style>
