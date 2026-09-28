<template>
    <PopoverRoot :open="open" @update:open="$emit('update:open', $event)">
        <PopoverTrigger as-child>
            <slot name="trigger" />
        </PopoverTrigger>
        <PopoverPortal>
            <PopoverContent class="ui-popover__content ui-shadow-panel" :side-offset="8" :align="align">
                <slot />
            </PopoverContent>
        </PopoverPortal>
    </PopoverRoot>
</template>

<script>
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from "reka-ui";

export default {
    name: "AppPopover",
    components: { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent },
    props: {
        open: {
            type: Boolean,
            default: undefined,
        },
        align: {
            type: String,
            default: "start",
        },
    },
    emits: [ "update:open" ],
};
</script>

<style>
.ui-popover__content {
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-panel);
    padding: 0.75rem;
    z-index: 75;
}
</style>
