<template>
    <div>
        <h4 class="mt-5 mb-3">{{ $t("Tags") }}</h4>
        <div v-if="selectedTags.length > 0" class="mb-2 p-1">
            <tag
                v-for="item in selectedTags"
                :key="`${item.tag_id || item.id}-${item.value || ''}`"
                :item="item"
                :remove="deleteTag"
                :title="item.name"
                :scrollable="true"
                :constrained="true"
            />
        </div>
        <div class="p-1">
            <AppButton
                variant="secondary"
                class="ui-tags-manager__add-btn"
                :disabled="processing"
                data-testid="add-tag-button"
                @click.stop="showAddDialog"
            >
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add") }}
            </AppButton>
        </div>

        <AppDialog v-model="isOpen" size="md">
            <template #title>
                {{ stagedForBatchAdd.length > 0 ? $t("Add Tags") : $t("Add") }}
            </template>

            <div
                v-if="stagedForBatchAdd.length > 0"
                class="ui-tags-manager__staging-area"
            >
                <Tag
                    v-for="stagedTag in stagedForBatchAdd"
                    :key="stagedTag.keyForList"
                    :item="mapStagedTagToDisplayItem(stagedTag)"
                    :remove="() => unstageTag(stagedTag)"
                />
            </div>

            <AppCombobox
                class="ui-tags-manager__field"
                :model-value="newDraftTag.select ? newDraftTag.select.id : null"
                :options="tagOptions.map((opt) => ({ value: opt.id, label: opt.name }))"
                :placeholder="$t('Add New below or Select...')"
                @update:model-value="newDraftTag.select = tagOptions.find((opt) => opt.id === $event) ?? null"
            />

            <div v-if="newDraftTag.select?.name == null" class="ui-tags-manager__row">
                <AppInput
                    v-model="newDraftTag.name"
                    class="ui-tags-manager__row-field"
                    :placeholder="$t('Name')"
                    data-testid="tag-name-input"
                    :error="
                        validateDraftTag.invalid &&
                            (validateDraftTag.messageKey === 'tagNameColorRequired' ||
                                validateDraftTag.messageKey === 'tagNameExists')
                            ? ' '
                            : ''
                    "
                    @keydown.enter.prevent="onEnter"
                />
                <AppCombobox
                    class="ui-tags-manager__row-field"
                    data-testid="tag-color-select"
                    :model-value="newDraftTag.color ? newDraftTag.color.color : null"
                    :options="colorOptions.map((opt) => ({ value: opt.color, label: opt.name }))"
                    :placeholder="$t('color')"
                    @update:model-value="newDraftTag.color = colorOptions.find((opt) => opt.color === $event) ?? null"
                />
            </div>

            <AppInput
                v-model="newDraftTag.value"
                class="ui-tags-manager__field"
                :placeholder="$t('value (optional)')"
                data-testid="tag-value-input"
                :error="validateDraftTag.invalid && validateDraftTag.messageKey === 'tagAlreadyOnMonitor' ? ' ' : ''"
                @keydown.enter.prevent="onEnter"
            />

            <div
                v-if="validateDraftTag.invalid && validateDraftTag.messageKey"
                class="ui-tags-manager__error"
            >
                {{ $t(validateDraftTag.messageKey, validateDraftTag.messageParams) }}
            </div>

            <template #footer>
                <AppButton variant="secondary" @click.stop="clearStagingAndCloseModal">
                    {{ $t("Cancel") }}
                </AppButton>
                <AppButton
                    variant="secondary"
                    :disabled="processing || validateDraftTag.invalid"
                    @click.stop="stageCurrentTag"
                >
                    {{ $t("Add Another Tag") }}
                </AppButton>
                <AppButton
                    variant="primary"
                    :disabled="processing || (stagedForBatchAdd.length === 0 && validateDraftTag.invalid)"
                    data-testid="add-tags-final-button"
                    @click.stop="confirmAndCommitStagedTags"
                >
                    {{ $t("Done") }}
                </AppButton>
            </template>
        </AppDialog>
    </div>
</template>

<script>
import { colorOptions } from "../util-frontend";
import Tag from "../components/Tag.vue";

/**
 * @typedef Tag
 * @type {object}
 * @property {number | undefined} id ID of tag assignment
 * @property {number | undefined} monitor_id ID of monitor tag is
 * assigned to
 * @property {number | undefined} tag_id ID of tag
 * @property {string} value Value given to tag
 * @property {string} name Name of tag
 * @property {string} color Colour of tag
 * @property {boolean | undefined} new Should a new tag be created?
 */

export default {
    components: {
        Tag,
    },
    props: {
        /**
         * Array of tags to be pre-selected
         * @type {Tag[]}
         */
        preSelectedTags: {
            type: Array,
            default: () => [],
        },
    },
    data() {
        return {
            isOpen: false,
            /** @type {Tag[]} */
            existingTags: [],
            processing: false,
            /** @type {Tag[]} */
            newTags: [],
            /** @type {Tag[]} */
            deleteTags: [],
            /**
             * @type {Array<object>} Holds tag objects staged for addition.
             * Each object: { name, color, value, isNewSystemTag, systemTagId, keyForList }
             */
            stagedForBatchAdd: [],
            newDraftTag: {
                name: null,
                select: null,
                color: null,
                value: "",
            },
        };
    },
    computed: {
        tagOptions() {
            const tagOptions = [...this.existingTags]; // Create a copy

            // Add tags from newTags
            for (const tag of this.newTags) {
                if (!tagOptions.find((t) => t.name === tag.name && t.color === tag.color)) {
                    tagOptions.push(tag);
                }
            }

            // Add newly created system tags from staging area
            for (const stagedTag of this.stagedForBatchAdd) {
                if (stagedTag.isNewSystemTag) {
                    // Check if this system tag is already in the options
                    if (!tagOptions.find((t) => t.name === stagedTag.name && t.color === stagedTag.color)) {
                        // Create a tag option object for the dropdown
                        tagOptions.push({
                            id: null, // Will be assigned when actually created
                            name: stagedTag.name,
                            color: stagedTag.color,
                        });
                    }
                }
            }

            return tagOptions;
        },
        selectedTags() {
            // Helper function to normalize tag values for comparison
            const normalizeValue = (value) => {
                if (value === null || value === undefined) {
                    return "";
                }
                return String(value).trim();
            };

            // Helper function to get tag ID from different structures
            const getTagId = (tag) => tag.tag_id || tag.id;

            return this.preSelectedTags.concat(this.newTags).filter(
                (tag) =>
                    !this.deleteTags.find((monitorTag) => {
                        const tagIdMatch = getTagId(monitorTag) === getTagId(tag);
                        const valueMatch = normalizeValue(monitorTag.value) === normalizeValue(tag.value);
                        return tagIdMatch && valueMatch;
                    })
            );
        },
        /**
         * @returns {boolean} True if more new system tags can be staged, false otherwise.
         */
        canStageMoreNewSystemTags() {
            return true; // Always allow adding more tags, no limit
        },
        /**
         * Provides the color options for the tag color selector.
         * @returns {Array<object>} Array of color options.
         */
        colorOptions() {
            return colorOptions(this);
        },
        /**
         * Validates the current draft tag based on several conditions.
         * @returns {{invalid: boolean, messageKey: string|null, messageParams: object|null}} Object indicating validity, and a message key/params if invalid.
         */
        validateDraftTag() {
            // If defining a new system tag (newDraftTag.select == null)
            if (this.newDraftTag.select == null) {
                if (!this.newDraftTag.name || this.newDraftTag.name.trim() === "" || !this.newDraftTag.color) {
                    // Keep button disabled, but don't show the explicit message for this case
                    return {
                        invalid: true,
                        messageKey: null,
                        messageParams: null,
                    };
                }
                if (
                    this.tagOptions.find((opt) => opt.name.toLowerCase() === this.newDraftTag.name.trim().toLowerCase())
                ) {
                    return {
                        invalid: true,
                        messageKey: "tagNameExists",
                        messageParams: null,
                    };
                }
            }

            // For any tag definition (new or existing system tag + value)
            const draftTagName = this.newDraftTag.select ? this.newDraftTag.select.name : this.newDraftTag.name.trim();
            const draftTagValue = this.newDraftTag.value ? this.newDraftTag.value.trim() : ""; // Treat null/undefined value as empty string for comparison

            // Check if (name + value) combination already exists in this.stagedForBatchAdd
            if (
                this.stagedForBatchAdd.find((staged) => staged.name === draftTagName && staged.value === draftTagValue)
            ) {
                return {
                    invalid: true,
                    messageKey: "tagAlreadyStaged",
                    messageParams: null,
                };
            }

            // Check if (name + value) combination already exists in this.selectedTags (final list on monitor)
            // AND it's NOT an "undo delete"
            const isUndoDelete = this.deleteTags.find(
                (dTag) =>
                    dTag.tag_id === (this.newDraftTag.select ? this.newDraftTag.select.id : null) &&
                    dTag.value === draftTagValue
            );

            if (
                !isUndoDelete &&
                this.selectedTags.find((sTag) => sTag.name === draftTagName && sTag.value === draftTagValue)
            ) {
                return {
                    invalid: true,
                    messageKey: "tagAlreadyOnMonitor",
                    messageParams: null,
                };
            }
            // If an existing tag is selected at this point, it has passed all relevant checks
            if (this.newDraftTag.select != null) {
                return {
                    invalid: false,
                    messageKey: null,
                    messageParams: null,
                };
            }

            // If it's a new tag definition, and it passed its specific checks, it's valid.
            // (This also serves as a final default to valid if other logic paths were missed, though ideally covered above)
            return {
                invalid: false,
                messageKey: null,
                messageParams: null,
            };
        },
    },
    mounted() {
        this.getExistingTags();
    },
    beforeUnmount() {
        this.cleanupModal();
    },
    methods: {
        /**
         * Show the add tag dialog
         * @returns {void}
         */
        showAddDialog() {
            this.stagedForBatchAdd = [];
            this.clearDraftTag();
            this.getExistingTags();
            this.isOpen = true;
        },
        /**
         * Get all existing tags
         * @returns {void}
         */
        getExistingTags() {
            this.$root.getSocket().emit("getTags", (res) => {
                if (res.ok) {
                    this.existingTags = res.tags;
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
        /**
         * Delete the specified tag
         * @param {object} item Object representing tag to delete
         * @returns {void}
         */
        deleteTag(item) {
            if (item.new) {
                // Undo Adding a new Tag
                this.newTags = this.newTags.filter((tag) => !(tag.name === item.name && tag.value === item.value));
            } else {
                // Remove an Existing Tag
                this.deleteTags.push(item);
            }
        },
        /**
         * Get colour of text inside the tag
         * @param {object} option The tag that needs to be displayed.
         * Defaults to "white" unless the tag has no color, which will
         * then return the body color (based on application theme)
         * @returns {string} Text color
         */
        textColor(option) {
            if (option.color) {
                return "white";
            } else {
                return this.$root.theme === "light" ? "var(--bs-body-color)" : "inherit";
            }
        },
        /**
         * Remove a draft tag
         * @returns {void}
         */
        clearDraftTag() {
            this.newDraftTag = {
                name: null,
                select: null,
                color: null,
                value: "",
                // invalid: true, // Initial validation will be handled by computed prop
            };
        },
        /**
         * Add a tag asynchronously
         * @param {object} newTag Object representing new tag to add
         * @returns {Promise<void>}
         */
        addTagAsync(newTag) {
            return new Promise((resolve) => {
                this.$root.getSocket().emit("addTag", newTag, resolve);
            });
        },
        /**
         * Add a tag to a monitor asynchronously
         * @param {number} tagId ID of tag to add
         * @param {number} monitorId ID of monitor to add tag to
         * @param {string} value Value of tag
         * @returns {Promise<void>}
         */
        addMonitorTagAsync(tagId, monitorId, value) {
            return new Promise((resolve) => {
                this.$root.getSocket().emit("addMonitorTag", tagId, monitorId, value, resolve);
            });
        },
        /**
         * Delete a tag from a monitor asynchronously
         * @param {number} tagId ID of tag to remove
         * @param {number} monitorId ID of monitor to remove tag from
         * @param {string} value Value of tag
         * @returns {Promise<void>}
         */
        deleteMonitorTagAsync(tagId, monitorId, value) {
            return new Promise((resolve) => {
                this.$root.getSocket().emit("deleteMonitorTag", tagId, monitorId, value, resolve);
            });
        },
        /**
         * Handle pressing Enter key when inside the modal
         * @returns {void}
         */
        onEnter() {
            if (!this.validateDraftTag.invalid) {
                this.stageCurrentTag();
            }
        },
        /**
         * Submit the form data
         * @param {number} monitorId ID of monitor this change affects
         * @returns {Promise<void>}
         */
        async submit(monitorId) {
            console.log(`Submitting tag changes for monitor ${monitorId}...`);
            this.processing = true;

            for (const newTag of this.newTags) {
                let tagId;
                if (newTag.id == null) {
                    // Create a New Tag
                    let newTagResult;
                    await this.addTagAsync(newTag).then((res) => {
                        if (!res.ok) {
                            this.$root.toastError(res.msg);
                            newTagResult = false;
                        }
                        newTagResult = res.tag;
                    });
                    if (!newTagResult) {
                        // abort
                        this.processing = false;
                        return;
                    }
                    tagId = newTagResult.id;
                    // Assign the new ID to the tags of the same name & color
                    this.newTags.map((tag) => {
                        if (tag.name === newTag.name && tag.color === newTag.color) {
                            tag.id = newTagResult.id;
                        }
                    });
                } else {
                    tagId = newTag.id;
                }

                let newMonitorTagResult;
                // Assign tag to monitor
                await this.addMonitorTagAsync(tagId, monitorId, newTag.value).then((res) => {
                    if (!res.ok) {
                        this.$root.toastError(res.msg);
                        newMonitorTagResult = false;
                    }
                    newMonitorTagResult = true;
                });
                if (!newMonitorTagResult) {
                    // abort
                    this.processing = false;
                    return;
                }
            }

            for (const deleteTag of this.deleteTags) {
                let deleteMonitorTagResult;
                await this.deleteMonitorTagAsync(deleteTag.tag_id, deleteTag.monitor_id, deleteTag.value).then(
                    (res) => {
                        if (!res.ok) {
                            this.$root.toastError(res.msg);
                            deleteMonitorTagResult = false;
                        }
                        deleteMonitorTagResult = true;
                    }
                );
                if (!deleteMonitorTagResult) {
                    // abort
                    this.processing = false;
                    return;
                }
            }

            this.getExistingTags();
            this.newTags = [];
            this.deleteTags = [];
            this.processing = false;
        },
        /**
         * Clean up modal and restore scroll behavior
         * @returns {void}
         */
        cleanupModal() {
            this.isOpen = false;
            this.stagedForBatchAdd = [];
        },
        /**
         * Stages the current draft tag for batch addition.
         * @returns {void}
         */
        stageCurrentTag() {
            if (this.validateDraftTag.invalid) {
                return;
            }

            const isNew = this.newDraftTag.select == null;
            const name = isNew ? this.newDraftTag.name.trim() : this.newDraftTag.select.name;
            const color = isNew ? this.newDraftTag.color.color : this.newDraftTag.select.color;
            const value = this.newDraftTag.value ? this.newDraftTag.value.trim() : "";

            const stagedTagObject = {
                name: name,
                color: color,
                value: value,
                isNewSystemTag: isNew,
                systemTagId: isNew ? null : this.newDraftTag.select.id,
                keyForList: `staged-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`, // Unique key
            };

            this.stagedForBatchAdd.push(stagedTagObject);
            this.clearDraftTag(); // Reset input fields for the next tag
        },
        /**
         * Removes a tag from the staged list.
         * @param {object} tagToUnstage The tag object to remove from staging.
         * @returns {void}
         */
        unstageTag(tagToUnstage) {
            this.stagedForBatchAdd = this.stagedForBatchAdd.filter((tag) => tag.keyForList !== tagToUnstage.keyForList);
        },
        /**
         * Maps a staged tag object to the structure expected by the Tag component.
         * @param {object} stagedTag The staged tag object.
         * @returns {object} Object with name, color, value for the Tag component.
         */
        mapStagedTagToDisplayItem(stagedTag) {
            return {
                name: stagedTag.name,
                color: stagedTag.color,
                value: stagedTag.value,
                // id: stagedTag.keyForList, // Pass keyForList as id for the Tag component if it expects an id for display/keying internally beyond v-for key
            };
        },
        /**
         * Clears the staging list, draft inputs, and closes the modal.
         * @returns {void}
         */
        clearStagingAndCloseModal() {
            this.stagedForBatchAdd = [];
            this.clearDraftTag(); // Clears input fields
            this.isOpen = false;
        },
        /**
         * Processes all staged tags, adds them to the monitor, and closes the modal.
         * @returns {void}
         */
        confirmAndCommitStagedTags() {
            // Phase 1: If there's a currently valid newDraftTag that hasn't been staged yet,
            // (e.g. user typed a full tag and directly clicked the footer "Add"), then stage it now.
            // stageCurrentTag has its own check for validateDraftTag.invalid and will clear the draft.
            if (!this.validateDraftTag.invalid) {
                // Check if newDraftTag actually has content, to avoid staging an empty cleared draft.
                // A valid draft implies it has content, but double-checking select or name is safer.
                if (this.newDraftTag.select || (this.newDraftTag.name && this.newDraftTag.color)) {
                    this.stageCurrentTag();
                }
            }

            // Phase 2: Process everything that is now in stagedForBatchAdd.
            if (this.stagedForBatchAdd.length === 0) {
                this.clearDraftTag(); // Ensure draft is clear even if nothing was committed
                this.isOpen = false;
                return;
            }

            for (const sTag of this.stagedForBatchAdd) {
                let isAnUndo = false; // Flag to track if this was an undo
                // Check if it's an "undo delete"
                if (sTag.systemTagId) {
                    // Only existing system tags can be an undo delete
                    const undoDeleteIndex = this.deleteTags.findIndex(
                        (dTag) => dTag.tag_id === sTag.systemTagId && dTag.value === sTag.value
                    );
                    if (undoDeleteIndex > -1) {
                        this.deleteTags.splice(undoDeleteIndex, 1);
                        isAnUndo = true;
                    }
                }

                // Only add to newTags if it's not an "undo delete" operation.
                // An "undo delete" means the tag is now considered active again from its previous state.
                if (!isAnUndo) {
                    const tagObjectForNewTags = {
                        id: sTag.systemTagId, // This will be null for brand new system tags
                        color: sTag.color,
                        name: sTag.name,
                        value: sTag.value,
                        new: true, // As per plan, signals new to this monitor transaction
                    };
                    this.newTags.push(tagObjectForNewTags);
                }
            }

            // newDraftTag should have been cleared if stageCurrentTag ran in Phase 1, or earlier.
            // Call clearDraftTag again to be certain the form is reset before closing.
            this.clearDraftTag();
            this.isOpen = false;
        },
    },
};
</script>

<style scoped>
.ui-tags-manager__add-btn {
    width: 100%;
}

.ui-tags-manager__staging-area {
    max-height: 150px;
    overflow-y: auto;
    margin-bottom: 0.75rem;
}

.ui-tags-manager__field {
    margin-bottom: 0.5rem;
}

.ui-tags-manager__row {
    display: flex;
    gap: 0.75rem;
    margin-bottom: 0.5rem;
}

.ui-tags-manager__row-field {
    flex: 1;
}

.ui-tags-manager__error {
    font-size: 0.8125rem;
    color: var(--color-down);
    margin-bottom: 0.5rem;
}
</style>
