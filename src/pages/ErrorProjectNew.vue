<template>
    <transition name="slide-fade" appear>
        <div class="ui-enew">
            <PageHeader :title="$t('Create a project')" :subtitle="$t('errorCreateSubtitle')">
                <template #breadcrumb>
                    <router-link to="/errors">{{ $t("Errors") }}</router-link>
                    <span>/</span>
                    <router-link to="/errors/projects">{{ $t("Projects") }}</router-link>
                </template>
            </PageHeader>

            <form class="ui-enew__form" @submit.prevent="create">
                <section>
                    <h2>{{ $t("Choose your platform") }}</h2>
                    <AppInput
                        v-model="search"
                        type="text"
                        :placeholder="$t('Search platforms')"
                        :aria-label="$t('Search platforms')"
                    />
                    <div class="ui-enew__grid" role="radiogroup" :aria-label="$t('Platform')">
                        <label v-for="platform in platforms" :key="platform.id" class="ui-enew__platform">
                            <input v-model="form.platform" type="radio" :value="platform.id" @change="suggestName" />
                            <PlatformIcon :id="platform.id" />
                            <span>{{ platform.name }}</span>
                        </label>
                    </div>
                </section>

                <section>
                    <h2>{{ $t("Name and alerts") }}</h2>
                    <ProjectFields :form="form" />
                </section>

                <div class="ui-enew__actions">
                    <span v-if="!form.platform">{{ $t("errorPickPlatform") }}</span>
                    <AppButton variant="primary" type="submit" :disabled="!form.platform || saving" :loading="saving">
                        {{ $t("Create project") }}
                    </AppButton>
                </div>
            </form>
        </div>
    </transition>
</template>

<script>
import PlatformIcon from "../components/errors/PlatformIcon.vue";
import ProjectFields from "../components/errors/ProjectFields.vue";
import errors from "../mixins/errors";
import { PLATFORMS, platformOf } from "../util-error-platforms";

export default {
    components: { PlatformIcon, ProjectFields },
    mixins: [errors],
    data() {
        return {
            search: "",
            saving: false,
            suggested: "",
            form: {
                name: "",
                platform: "",
                githubRepo: "",
                monitorId: 0,
                alertMode: "new",
                notificationIds: [],
            },
        };
    },
    computed: {
        platforms() {
            const needle = this.search.trim().toLowerCase();
            return PLATFORMS.filter((platform) => platform.name.toLowerCase().includes(needle));
        },
    },
    watch: {
        // The channels arrive after the page on a fresh load
        "$root.notificationList": {
            immediate: true,
            handler(channels) {
                if (this.form.notificationIds.length === 0) {
                    this.form.notificationIds = channels.filter((channel) => channel.isDefault).map((c) => c.id);
                }
            },
        },
    },
    methods: {
        /**
         * Name the project after the platform, until the user types a name of their own.
         * @returns {void}
         */
        suggestName() {
            if (this.form.name === this.suggested) {
                this.suggested = platformOf(this.form.platform).name;
                this.form.name = this.suggested;
            }
        },
        create() {
            this.saving = true;
            this.callErrors("addErrorProject", this.form)
                .then((res) => this.$router.push(`/errors/projects/${res.project.id}/setup`))
                .finally(() => (this.saving = false));
        },
    },
};
</script>

<style scoped>
.ui-enew {
    max-width: 62rem;
}

.ui-enew__form {
    display: grid;
    gap: var(--space-5);
}

.ui-enew section {
    display: grid;
    gap: var(--space-3);
    padding: 1.25rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-enew h2 {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-enew__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: var(--space-2);
}

.ui-enew__platform {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 0.625rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    font-size: var(--text-size-body-sm);
    cursor: pointer;
}

.ui-enew__platform input {
    position: absolute;
    opacity: 0;
}

.ui-enew__platform:hover {
    background-color: var(--surface-hover);
}

.ui-enew__platform:has(input:checked) {
    border-color: var(--color-accent-500);
    background-color: color-mix(in srgb, var(--color-accent-500) 12%, transparent);
}

.ui-enew__platform:has(input:focus-visible) {
    outline: 2px solid var(--color-accent-400);
    outline-offset: 2px;
}

.ui-enew__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}
</style>
