<template>
    <div class="ui-tags">
        <div v-if="tagsList.length > 0" class="ui-tags__add">
            <AppButton variant="primary" @click.stop="addTag">
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add New Tag") }}
            </AppButton>
        </div>

        <EmptyState
            v-if="tagsList.length === 0"
            icon="cog"
            :title="$t('No tags found.')"
        >
            <AppButton variant="primary" @click.stop="addTag">
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add New Tag") }}
            </AppButton>
        </EmptyState>

        <AppCard v-else class="ui-tags__list">
            <div
                v-for="(tag, index) in tagsList"
                :key="tag.id"
                class="ui-tags__row"
                :disabled="processing"
                @click="editTag(index)"
            >
                <div class="ui-tags__name">
                    <Tag :item="tag" :title="tag.name" :scrollable="true" :constrained="true" />
                </div>

                <div class="ui-tags__count">
                    <span class="ui-tags__count-full">{{ $t("Monitors", monitorsByTag(tag.id).length) }}</span>
                    <span class="ui-tags__count-short">{{ monitorsByTag(tag.id).length }} M</span>
                </div>

                <div class="ui-tags__actions">
                    <AppButton
                        type="button"
                        variant="danger"
                        size="sm"
                        icon-only
                        :disabled="processing"
                        @click.stop="deleteConfirm(index)"
                    >
                        <template #icon>
                            <font-awesome-icon icon="trash" />
                        </template>
                    </AppButton>
                </div>
            </div>
        </AppCard>

        <TagEditDialog ref="tagEditDialog" :updated="tagsUpdated" :existing-tags="tagsList" />
        <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteTag">
            {{ $t("confirmDeleteTagMsg") }}
        </Confirm>
    </div>
</template>

<script>
import TagEditDialog from "../../components/TagEditDialog.vue";
import Tag from "../Tag.vue";
import Confirm from "../Confirm.vue";

export default {
    components: {
        Confirm,
        TagEditDialog,
        Tag,
    },
    inject: [ "settingsPage" ],

    data() {
        return {
            processing: false,
            tagsList: null,
            deletingTag: null,
        };
    },

    computed: {
        settings() {
            return this.settingsPage.settings;
        },
        saveSettings() {
            return this.settingsPage.saveSettings;
        },
        settingsLoaded() {
            return this.settingsPage.settingsLoaded;
        },
    },

    mounted() {
        this.getExistingTags();
    },

    methods: {
        /**
         * Reflect tag changes in the UI by fetching data. Callback for the edit tag dialog.
         * @returns {void}
         */
        tagsUpdated() {
            this.getExistingTags();
            this.$root.getMonitorList();
        },

        /**
         * Get list of tags from server
         * @returns {void}
         */
        getExistingTags() {
            this.processing = true;
            this.$root.getSocket().emit("getTags", (res) => {
                this.processing = false;
                if (res.ok) {
                    this.tagsList = res.tags;
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Show confirmation for deleting a tag
         * @param {number} index index of the tag to delete in the local tagsList
         * @returns {void}
         */
        deleteConfirm(index) {
            this.deletingTag = this.tagsList[index];
            this.$refs.confirmDelete.show();
        },

        /**
         * Show dialog for adding a new tag
         * @returns {void}
         */
        addTag() {
            this.$refs.tagEditDialog.reset();
            this.$refs.tagEditDialog.show();
        },

        /**
         * Show dialog for editing a tag
         * @param {number} index index of the tag to edit in the local tagsList
         * @returns {void}
         */
        editTag(index) {
            this.$refs.tagEditDialog.show(this.tagsList[index]);
        },

        /**
         * Delete the tag "deletingTag" from server
         * @returns {void}
         */
        deleteTag() {
            this.processing = true;
            this.$root.getSocket().emit("deleteTag", this.deletingTag.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.tagsUpdated();
                }
            });
        },

        /**
         * Get monitors which has a specific tag locally
         * @param {number} tagId id of the tag to filter
         * @returns {object[]} list of monitors which has a specific tag
         */
        monitorsByTag(tagId) {
            return Object.values(this.$root.monitorList).filter((monitor) => {
                return monitor.tags.find((monitorTag) => monitorTag.tag_id === tagId);
            });
        },
    },
};
</script>

<style scoped>
.ui-tags__add {
    margin-bottom: 1rem;
}

.ui-tags__list :deep(.ui-card__body) {
    padding: 0;
}

.ui-tags__row {
    display: flex;
    align-items: center;
    padding: 0.625rem 1.25rem;
    cursor: pointer;
    border-bottom: 1px solid var(--border-subtle);
    transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-tags__row:last-child {
    border-bottom: none;
}

.ui-tags__row:hover {
    background-color: var(--surface-hover);
}

.ui-tags__name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    padding-right: 0.75rem;
}

.ui-tags__count {
    flex-shrink: 0;
    padding: 0 0.25rem;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-tags__count-full {
    display: inline;
}

.ui-tags__count-short {
    display: none;
}

.ui-tags__actions {
    flex-shrink: 0;
    padding-left: 0.75rem;
}

@media (max-width: 991px) {
    .ui-tags__count-full {
        display: none;
    }

    .ui-tags__count-short {
        display: inline;
    }
}
</style>
