<template>
    <TooltipProvider :delay-duration="200">
        <TooltipRoot>
            <TooltipTrigger as-child>
                <slot name="trigger" />
            </TooltipTrigger>
            <TooltipPortal>
                <TooltipContent class="ui-tooltip__content" :side="side" :side-offset="6">
                    <slot>{{ text }}</slot>
                    <TooltipArrow class="ui-tooltip__arrow" />
                </TooltipContent>
            </TooltipPortal>
        </TooltipRoot>
    </TooltipProvider>
</template>

<script>
import { TooltipProvider, TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent, TooltipArrow } from "reka-ui";

export default {
    name: "AppTooltip",
    components: { TooltipProvider, TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent, TooltipArrow },
    props: {
        text: String,
        side: {
            type: String,
            default: "top",
        },
    },
};
</script>

<style>
.ui-tooltip__content {
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    color: var(--text-primary);
    font-size: 0.75rem;
    padding: 0.375rem 0.625rem;
    border-radius: calc(var(--radius-control) - 2px);
    max-width: 16rem;
    z-index: 80;
}

.ui-tooltip__arrow {
    fill: var(--surface-overlay);
}
</style>
