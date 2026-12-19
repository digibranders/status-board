import AppButton from "./AppButton.vue";
import AppInput from "./AppInput.vue";
import AppTextarea from "./AppTextarea.vue";
import AppSelect from "./AppSelect.vue";
import AppCombobox from "./AppCombobox.vue";
import AppDropdownMenu from "./AppDropdownMenu.vue";
import AppMenuItem from "./AppMenuItem.vue";
import AppPopover from "./AppPopover.vue";
import AppDialog from "./AppDialog.vue";
import AppSwitch from "./AppSwitch.vue";
import AppCheckbox from "./AppCheckbox.vue";
import AppBadge from "./AppBadge.vue";
import AppCard from "./AppCard.vue";
import AppTooltip from "./AppTooltip.vue";
import AppTabs from "./AppTabs.vue";
import StatusDot from "./StatusDot.vue";
import StatTile from "./StatTile.vue";
import PageHeader from "./PageHeader.vue";
import EmptyState from "./EmptyState.vue";
import Skeleton from "./Skeleton.vue";
import Kbd from "./Kbd.vue";
import ResizeHandle from "./ResizeHandle.vue";
import SegmentedControl from "./SegmentedControl.vue";
import FormSection from "./FormSection.vue";

export const uiComponents = {
    AppButton,
    AppInput,
    AppTextarea,
    AppSelect,
    AppCombobox,
    AppDropdownMenu,
    AppMenuItem,
    AppPopover,
    AppDialog,
    AppSwitch,
    AppCheckbox,
    AppBadge,
    AppCard,
    AppTooltip,
    AppTabs,
    StatusDot,
    StatTile,
    PageHeader,
    EmptyState,
    Skeleton,
    Kbd,
    ResizeHandle,
    SegmentedControl,
    FormSection,
};

/**
 * Registers every ui/ component globally so any .vue file can use
 * <AppSelect>, <AppDialog>, etc. without an explicit import during the
 * migration sweep.
 * @param {import("vue").App} app Vue app instance
 * @returns {void}
 */
export function registerUiComponents(app) {
    for (const [name, component] of Object.entries(uiComponents)) {
        app.component(name, component);
    }
}
