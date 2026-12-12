<template>
    <transition name="slide-fade" appear>
        <div>
            <PageHeader :title="$t('Add New Status Page')">
                <template #breadcrumb>
                    <router-link to="/manage-status-page">{{ $t("Status Pages") }}</router-link>
                </template>
            </PageHeader>

            <form class="ui-add-status-page__form" @submit.prevent="submit">
                <AppCard>
                    <div class="ui-add-status-page__field">
                        <AppInput
                            id="name"
                            v-model="title"
                            type="text"
                            :label="$t('Name')"
                            required
                            data-testid="name-input"
                        />
                    </div>

                    <div class="ui-add-status-page__field">
                        <AppInput
                            id="slug"
                            v-model="slug"
                            type="text"
                            class="ui-add-status-page__slug-input"
                            :label="$t('Slug')"
                            autocapitalize="none"
                            required
                            data-testid="slug-input"
                        >
                            <template #prefix>/status/</template>
                        </AppInput>
                        <div class="ui-add-status-page__help">
                            <ul>
                                <li>
                                    {{ $t("Accept characters:") }}
                                    <mark>a-z</mark>
                                    <mark>0-9</mark>
                                    <mark>-</mark>
                                </li>
                                <li>
                                    {{ $t("No consecutive dashes") }}
                                    <mark>--</mark>
                                </li>
                                <i18n-t tag="li" keypath="statusPageSpecialSlugDesc">
                                    <mark class="ui-add-status-page__default-mark">default</mark>
                                </i18n-t>
                            </ul>
                        </div>
                    </div>

                    <div class="ui-add-status-page__submit">
                        <AppButton
                            id="monitor-submit-btn"
                            variant="primary"
                            type="submit"
                            class="ui-add-status-page__submit-btn"
                            :disabled="processing"
                            :loading="processing"
                            data-testid="submit-button"
                        >
                            {{ $t("Next") }}
                        </AppButton>
                    </div>
                </AppCard>
            </form>
        </div>
    </transition>
</template>

<script>
export default {
    components: {},
    data() {
        return {
            title: "",
            slug: "",
            processing: false,
        };
    },
    methods: {
        /**
         * Submit form data to add new status page
         * @returns {Promise<void>}
         */
        async submit() {
            this.processing = true;

            this.$root.getSocket().emit("addStatusPage", this.title, this.slug, (res) => {
                this.processing = false;

                if (res.ok) {
                    location.href = "/status/" + res.slug + "?edit";
                } else {
                    if (res.msg.includes("UNIQUE constraint")) {
                        this.$root.toastError("The slug is already taken. Please choose another slug.");
                    } else {
                        this.$root.toastRes(res);
                    }
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-add-status-page__form {
    max-width: 42rem;
}

.ui-add-status-page__field {
    margin-bottom: 1.25rem;
}

.ui-add-status-page__slug-input :deep(.ui-field__control) {
    text-transform: lowercase;
}

.ui-add-status-page__help {
    margin-top: 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-add-status-page__help ul {
    margin: 0;
    padding-left: 1.25rem;
    line-height: 1.75;
}

.ui-add-status-page__help mark {
    margin: 0 0.125rem;
    padding: 0.0625rem 0.375rem;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--text-primary);
    background-color: var(--surface-hover);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
}

.ui-add-status-page__default-mark {
    margin-right: 0.25rem;
}

.ui-add-status-page__submit {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.5rem;
}

.ui-add-status-page__submit-btn {
    min-width: 7rem;
}
</style>
