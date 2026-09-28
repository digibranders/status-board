<template>
    <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
            <slot name="trigger" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
            <DropdownMenuContent class="ui-menu__content ui-shadow-panel" :side-offset="6" :align="align">
                <slot />
            </DropdownMenuContent>
        </DropdownMenuPortal>
    </DropdownMenuRoot>
</template>

<script>
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent } from "reka-ui";

export default {
    name: "AppDropdownMenu",
    components: { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent },
    props: {
        align: {
            type: String,
            default: "end",
        },
    },
};
</script>

<style>
.ui-menu__content {
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-panel);
    padding: 0.25rem;
    min-width: 12rem;
    z-index: 75;
}
</style>
