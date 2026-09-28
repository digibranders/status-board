<template>
    <AppDialog v-model="isOpen" size="md">
        <template #title>
            {{ tag && tag.id !== null ? $t("Edit Tag") : $t("Add New Tag") }}
        </template>

        <form @submit.prevent="submit">
            <div class="ui-tag-edit__field">
                <AppInput
                    id="tag-name"
                    v-model="tag.name"
                    type="text"
                    :label="$t('Name')"
                    required
                    :error="nameInvalid ? $t('Tag with this name already exist.') : ''"
                />
            </div>

            <div class="ui-tag-edit__field">
                <label class="ui-tag-edit__label">{{ $t("color") }}</label>
                <div class="ui-tag-edit__color-row">
                    <AppCombobox
                        class="ui-tag-edit__color-select"
                        :model-value="selectedColor ? selectedColor.color : null"
                        :options="colorOptions.map((opt) => ({ value: opt.color, label: opt.name }))"
                        :placeholder="$t('color')"
                        @update:model-value="selectedColor = colorOptions.find((opt) => opt.color === $event) ?? { name: $t('Custom'), color: $event }"
                    />
                    <AppInput id="tag-color-hex" v-model="tag.color" type="text" class="ui-tag-edit__color-hex" />
                </div>
            </div>

            <div class="ui-tag-edit__field">
                <label class="ui-tag-edit__label">
                    {{ $t("Monitors", selectedMonitors.length) }}
                </label>
                <div class="ui-tag-edit__monitors-list">
                    <router-link
                        v-for="monitor in selectedMonitors"
                        :key="monitor.id"
                        class="ui-tag-edit__monitor-row"
                        :to="monitorURL(monitor.id)"
                        @click="isOpen = false"
                    >
                        <span>{{ monitor.name }}</span>
                        <AppButton
                            variant="danger"
                            size="sm"
                            class="ui-tag-edit__monitor-remove"
                            @click.stop.prevent="removeMonitor(monitor.id)"
                        >
                            <template #icon>
                                <font-awesome-icon icon="times" />
                            </template>
                        </AppButton>
                    </router-link>
                </div>
                <div v-if="allMonitorList.length > 0" class="ui-tag-edit__add-monitor">
                    <label class="ui-tag-edit__label">{{ $t("Add a monitor") }}:</label>
                    <AppCombobox
                        :model-value="selectedAddMonitor ? selectedAddMonitor.id : null"
                        :options="allMonitorList.map((monitor) => ({ value: monitor.id, label: monitor.name }))"
                        :placeholder="$t('Add a monitor')"
                        @update:model-value="selectedAddMonitor = allMonitorList.find((monitor) => monitor.id === $event) ?? null"
                    />
                </div>
            </div>
        </form>

        <template #footer>
            <AppButton
                v-if="tag && tag.id !== null"
                variant="danger"
                :disabled="processing"
                @click="deleteConfirm"
            >
                {{ $t("Delete") }}
            </AppButton>
            <AppButton variant="primary" :loading="processing" :disabled="processing" @click="submit">
                {{ $t("Save") }}
            </AppButton>
        </template>
    </AppDialog>

    <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteTag">
        {{ $t("confirmDeleteTagMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "./Confirm.vue";
import { colorOptions } from "../util-frontend";
import { getMonitorRelativeURL } from "../util.ts";

export default {
    components: {
        Confirm,
    },
    props: {
        updated: {
            type: Function,
            default: () => {},
        },
        existingTags: {
            type: Array,
            default: () => [],
        },
    },
    data() {
        return {
            isOpen: false,
            processing: false,
            selectedColor: {
                name: null,
                color: null,
            },
            tag: {
                id: null,
                name: "",
                color: "",
                // Do not set default value here, please scroll to show()
            },
            monitors: [],
            removingMonitor: [],
            addingMonitor: [],
            selectedAddMonitor: null,
            nameInvalid: false,
        };
    },

    computed: {
        colorOptions() {
            if (!colorOptions(this).find((option) => option.color === this.tag.color)) {
                return colorOptions(this).concat({
                    name: "custom",
                    color: this.tag.color,
                });
            } else {
                return colorOptions(this);
            }
        },
        selectedMonitors() {
            return this.monitors
                .concat(
                    Object.values(this.$root.monitorList).filter((monitor) => this.addingMonitor.includes(monitor.id))
                )
                .filter((monitor) => !this.removingMonitor.includes(monitor.id));
        },
        allMonitorList() {
            return Object.values(this.$root.monitorList).filter((monitor) => !this.selectedMonitors.includes(monitor));
        },
    },

    watch: {
        // Set color option to "Custom" when a unknown color is entered
        "tag.color"(to, from) {
            if (to !== "" && colorOptions(this).find((x) => x.color === to) == null) {
                this.selectedColor.name = this.$t("Custom");
                this.selectedColor.color = to;
            }
        },
        "tag.name"(to, from) {
            if (to != null) {
                this.validate();
            }
        },
        selectedColor(to, from) {
            if (to != null) {
                this.tag.color = to.color;
            }
        },
        /**
         * Selected a monitor and add to the list.
         * @param {object} monitor Monitor to add
         * @returns {void}
         */
        selectedAddMonitor(monitor) {
            if (monitor) {
                if (this.removingMonitor.includes(monitor.id)) {
                    this.removingMonitor = this.removingMonitor.filter((id) => id !== monitor.id);
                } else {
                    this.addingMonitor.push(monitor.id);
                }
                this.selectedAddMonitor = null;
            }
        },
    },

    methods: {
        /**
         * Show confirmation for deleting a tag
         * @returns {void}
         */
        deleteConfirm() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Reset the editTag form
         * @returns {void}
         */
        reset() {
            this.selectedColor = null;
            this.tag = {
                id: null,
                name: "",
                color: "",
            };
            this.monitors = [];
            this.removingMonitor = [];
            this.addingMonitor = [];
        },

        /**
         * Check for existing tags of the same name, set invalid input
         * @returns {boolean} True if editing tag is valid
         */
        validate() {
            this.nameInvalid = false;
            const sameName = this.existingTags.find((existingTag) => existingTag.name === this.tag.name);
            if (sameName != null && sameName.id !== this.tag.id) {
                this.nameInvalid = true;
                return false;
            }
            return true;
        },

        /**
         * Load tag information for display in the edit dialog
         * @param {object} tag tag object to edit
         * @returns {void}
         */
        show(tag) {
            if (tag) {
                this.selectedColor = this.colorOptions.find((x) => x.color === tag.color) ?? {
                    name: this.$t("Custom"),
                    color: tag.color,
                };
                this.tag.id = tag.id;
                this.tag.name = tag.name;
                this.tag.color = tag.color;
                this.monitors = this.monitorsByTag(tag.id);
                this.removingMonitor = [];
                this.addingMonitor = [];
                this.selectedAddMonitor = null;
            }

            this.isOpen = true;
        },

        /**
         * Submit tag and monitorTag changes to server
         * @returns {Promise<void>}
         */
        async submit() {
            this.processing = true;
            let editResult = true;

            if (!this.validate()) {
                this.processing = false;
                return;
            }

            if (this.tag.id == null) {
                await this.addTagAsync(this.tag).then((res) => {
                    if (!res.ok) {
                        this.$root.toastRes(res.msg);
                        editResult = false;
                    } else {
                        this.tag.id = res.tag.id;
                        this.updated();
                    }
                });
            }

            if (!editResult) {
                return;
            }

            for (let addId of this.addingMonitor) {
                await this.addMonitorTagAsync(this.tag.id, addId, "").then((res) => {
                    if (!res.ok) {
                        this.$root.toastError(res.msg);
                        editResult = false;
                    }
                });
            }

            for (let removeId of this.removingMonitor) {
                this.monitors
                    .find((monitor) => monitor.id === removeId)
                    ?.tags.forEach(async (monitorTag) => {
                        await this.deleteMonitorTagAsync(this.tag.id, removeId, monitorTag.value).then((res) => {
                            if (!res.ok) {
                                this.$root.toastError(res.msg);
                                editResult = false;
                            }
                        });
                    });
            }

            this.$root.getSocket().emit("editTag", this.tag, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok && editResult) {
                    this.updated();
                    this.isOpen = false;
                }
            });
        },

        /**
         * Delete the editing tag from server
         * @returns {Promise<void>}
         */
        async deleteTag() {
            this.processing = true;
            await this.deleteTagAsync(this.tag.id).then((res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.updated();
                    this.isOpen = false;
                }
            });
        },

        /**
         * Remove a monitor from the monitors list locally
         * @param {number} id id of the tag to remove
         * @returns {void}
         */
        removeMonitor(id) {
            if (this.addingMonitor.includes(id)) {
                this.addingMonitor = this.addingMonitor.filter((x) => x !== id);
            } else {
                this.removingMonitor.push(id);
            }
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

        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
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
         * Delete a tag asynchronously
         * @param {number} tagId ID of tag to delete
         * @returns {Promise<void>}
         */
        deleteTagAsync(tagId) {
            return new Promise((resolve) => {
                this.$root.getSocket().emit("deleteTag", tagId, resolve);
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
    },
};
</script>

<style scoped>
.ui-tag-edit__field {
    margin-bottom: 1rem;
}

.ui-tag-edit__label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}

.ui-tag-edit__color-row {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
}

.ui-tag-edit__color-select {
    flex: 2;
}

.ui-tag-edit__color-hex {
    flex: 1;
}

.ui-tag-edit__monitors-list {
    max-height: 40vh;
    overflow-y: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
}

.ui-tag-edit__monitor-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-decoration: none;
    color: var(--text-primary);
    cursor: pointer;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-tag-edit__monitor-row:last-child {
    border-bottom: none;
}

.ui-tag-edit__monitor-row:hover {
    background-color: var(--surface-hover);
}

.ui-tag-edit__monitor-remove {
    margin-left: 0.5rem;
}

.ui-tag-edit__add-monitor {
    padding-top: 0.75rem;
}
</style>
