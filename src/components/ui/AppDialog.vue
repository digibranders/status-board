<template>
    <DialogRoot :open="modelValue" @update:open="$emit('update:modelValue', $event)">
        <DialogPortal>
            <DialogOverlay class="ui-dialog__overlay" />
            <DialogContent class="ui-dialog__content ui-shadow-panel" :class="`ui-dialog__content--${size}`">
                <div class="ui-dialog__header">
                    <DialogTitle class="ui-dialog__title">
                        <slot name="title" />
                    </DialogTitle>
                    <DialogClose class="ui-dialog__close" aria-label="Close">
                        <font-awesome-icon icon="times" />
                    </DialogClose>
                </div>
                <DialogDescription v-if="$slots.description" class="ui-dialog__description">
                    <slot name="description" />
                </DialogDescription>
                <div class="ui-dialog__body">
                    <slot />
                </div>
                <div v-if="$slots.footer" class="ui-dialog__footer">
                    <slot name="footer" />
                </div>
            </DialogContent>
        </DialogPortal>
    </DialogRoot>
</template>

<script>
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from "reka-ui";

export default {
    name: "AppDialog",
    components: { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose },
    props: {
        modelValue: Boolean,
        size: {
            type: String,
            default: "md", // sm | md | lg
        },
    },
    emits: [ "update:modelValue" ],
};
</script>

<style>
.ui-dialog__overlay {
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.55);
    z-index: 70;
    animation: ui-fade-in 150ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-dialog__content {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: calc(100vw - 2rem);
    max-height: 85vh;
    overflow-y: auto;
    background-color: var(--surface-overlay);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    padding: 1.25rem;
    z-index: 71;
    animation: ui-dialog-in 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ui-dialog__content--sm { max-width: 24rem; }
.ui-dialog__content--md { max-width: 32rem; }
.ui-dialog__content--lg { max-width: 48rem; }

.ui-dialog__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.75rem;
}

.ui-dialog__title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-dialog__close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-control);
    color: var(--text-tertiary);
    cursor: pointer;
}

.ui-dialog__close:hover {
    background-color: var(--surface-hover);
    color: var(--text-primary);
}

.ui-dialog__description {
    font-size: 0.8125rem;
    color: var(--text-secondary);
    margin-bottom: 0.75rem;
}

.ui-dialog__footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 1.25rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border-subtle);
}

@keyframes ui-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
}

@keyframes ui-dialog-in {
    from { opacity: 0; transform: translate(-50%, -48%) scale(0.98); }
    to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}
</style>
