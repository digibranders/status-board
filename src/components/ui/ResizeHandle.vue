<template>
    <div
        class="ui-resize-handle"
        :class="[`ui-resize-handle--${variant}`, { 'ui-resize-handle--active': isDragging }]"
        role="separator"
        aria-orientation="vertical"
        :aria-label="ariaLabel"
        :aria-valuemin="minWidth"
        :aria-valuemax="maxWidth"
        :aria-valuenow="modelValue"
        tabindex="0"
        :title="title"
        @pointerdown="onPointerDown"
        @dblclick="resetWidth"
        @keydown.left.prevent="onKeyNudge(-1, $event)"
        @keydown.right.prevent="onKeyNudge(1, $event)"
        @keydown.home.prevent="commitWidth(minWidth)"
        @keydown.end.prevent="commitWidth(resolveMaxWidth())"
    >
        <span class="ui-resize-handle__bar" aria-hidden="true" />
    </div>
</template>

<script>
import { clampSidebarWidth } from "../../util-frontend";

export default {
    name: "ResizeHandle",

    props: {
        /** Current width in pixels */
        modelValue: {
            type: Number,
            required: true,
        },
        /** Default width in pixels (restored on double-click) */
        defaultWidth: {
            type: Number,
            required: true,
        },
        /** Minimum width in pixels */
        minWidth: {
            type: Number,
            required: true,
        },
        /** Maximum width in pixels */
        maxWidth: {
            type: Number,
            required: true,
        },
        /** Optional callback returning a dynamic upper bound in pixels */
        getMaxWidth: {
            type: Function,
            default: null,
        },
        /** Visual presentation: "border" (edge divider) or "gutter" (gap pill) */
        variant: {
            type: String,
            default: "border",
            validator: (value) => ["border", "gutter"].includes(value),
        },
        /** Accessible label for the separator */
        ariaLabel: {
            type: String,
            default: "Resize sidebar",
        },
        /** Tooltip text */
        title: {
            type: String,
            default: "Drag to resize (double-click to reset)",
        },
    },

    emits: ["update:modelValue", "update:resizing", "commit"],

    data() {
        return {
            isDragging: false,
            activePointerId: null,
            startX: 0,
            startWidth: 0,
            dragMaxWidth: this.maxWidth,
            prevBodyCursor: "",
            prevBodyUserSelect: "",
        };
    },

    beforeUnmount() {
        this.cleanupDrag();
    },

    methods: {
        /**
         * Resolve the effective maximum width, taking dynamic bounds into account.
         * @returns {number} Maximum width in pixels
         */
        resolveMaxWidth() {
            const bound = this.getMaxWidth ? this.getMaxWidth() : this.maxWidth;
            return Math.max(this.minWidth, Math.round(bound));
        },

        /**
         * Return +1 for LTR and -1 for RTL so dragging/arrows grow toward the main area.
         * @returns {number} Direction multiplier
         */
        directionSign() {
            return document.documentElement.dir === "rtl" ? -1 : 1;
        },

        /**
         * Start pointer drag resizing.
         * @param {PointerEvent} event Pointer down event
         * @returns {void}
         */
        onPointerDown(event) {
            if (event.pointerType === "mouse" && event.button !== 0) {
                return;
            }
            event.preventDefault();

            this.isDragging = true;
            this.activePointerId = event.pointerId;
            this.startX = event.clientX;
            this.dragMaxWidth = this.resolveMaxWidth();
            const parentWidth = this.$el?.parentElement?.getBoundingClientRect().width;
            const visualWidth =
                Number.isFinite(parentWidth) && parentWidth > 0 ? Math.round(parentWidth) : this.modelValue;
            this.startWidth = clampSidebarWidth(visualWidth, this.minWidth, this.dragMaxWidth);

            this.prevBodyCursor = document.body.style.cursor;
            this.prevBodyUserSelect = document.body.style.userSelect;
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";

            this.$emit("update:resizing", true);

            window.addEventListener("pointermove", this.onPointerMove);
            window.addEventListener("pointerup", this.onPointerUp);
            window.addEventListener("pointercancel", this.onPointerUp);
        },

        /**
         * Update width smoothly while dragging.
         * @param {PointerEvent} event Pointer move event
         * @returns {void}
         */
        onPointerMove(event) {
            if (!this.isDragging || event.pointerId !== this.activePointerId) {
                return;
            }
            const delta = (event.clientX - this.startX) * this.directionSign();
            const next = clampSidebarWidth(this.startWidth + delta, this.minWidth, this.dragMaxWidth);
            if (next !== this.modelValue) {
                this.$emit("update:modelValue", next);
            }
        },

        /**
         * Finish dragging and commit the resulting width.
         * @param {PointerEvent} event Pointer up or cancel event
         * @returns {void}
         */
        onPointerUp(event) {
            if (!this.isDragging || event.pointerId !== this.activePointerId) {
                return;
            }
            this.cleanupDrag();
            this.$emit("commit", this.modelValue);
        },

        /**
         * Remove global pointer listeners and restore document styles.
         * @returns {void}
         */
        cleanupDrag() {
            if (!this.isDragging) {
                return;
            }
            this.isDragging = false;
            this.activePointerId = null;

            window.removeEventListener("pointermove", this.onPointerMove);
            window.removeEventListener("pointerup", this.onPointerUp);
            window.removeEventListener("pointercancel", this.onPointerUp);

            document.body.style.cursor = this.prevBodyCursor;
            document.body.style.userSelect = this.prevBodyUserSelect;

            this.$emit("update:resizing", false);
        },

        /**
         * Nudge width via keyboard arrow keys.
         * @param {number} direction -1 for left, +1 for right
         * @param {KeyboardEvent} event Keyboard event
         * @returns {void}
         */
        onKeyNudge(direction, event) {
            const step = event.shiftKey ? 32 : 16;
            const delta = direction * this.directionSign() * step;
            this.commitWidth(this.modelValue + delta);
        },

        /**
         * Reset width to default on double-click.
         * @returns {void}
         */
        resetWidth() {
            this.commitWidth(this.defaultWidth);
        },

        /**
         * Clamp, emit, and commit a new width.
         * @param {number} targetWidth Desired width in pixels
         * @returns {void}
         */
        commitWidth(targetWidth) {
            const next = clampSidebarWidth(targetWidth, this.minWidth, this.resolveMaxWidth());
            this.$emit("update:modelValue", next);
            this.$emit("commit", next);
        },
    },
};
</script>

<style scoped>
.ui-resize-handle {
    position: absolute;
    top: 0;
    bottom: 0;
    inset-inline-end: -5px;
    width: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: col-resize;
    z-index: 20;
    touch-action: none;
    outline: none;
}

.ui-resize-handle--gutter {
    inset-inline-end: -1rem;
    width: 0.75rem;
}

.ui-resize-handle__bar {
    display: block;
    width: 3px;
    height: 1.75rem;
    border-radius: var(--radius-pill);
    background-color: var(--border-strong);
    transition:
        background-color var(--duration-fast) var(--ease-out),
        width var(--duration-fast) var(--ease-out),
        height var(--duration-fast) var(--ease-out);
}

.ui-resize-handle--gutter .ui-resize-handle__bar {
    width: 3px;
    height: 2rem;
    background-color: var(--border-strong);
}

.ui-resize-handle:hover .ui-resize-handle__bar,
.ui-resize-handle:focus-visible .ui-resize-handle__bar,
.ui-resize-handle--active .ui-resize-handle__bar {
    width: 2px;
    height: 100%;
    background-color: var(--color-accent-500);
}

.ui-resize-handle--gutter:hover .ui-resize-handle__bar,
.ui-resize-handle--gutter:focus-visible .ui-resize-handle__bar,
.ui-resize-handle--gutter.ui-resize-handle--active .ui-resize-handle__bar {
    height: calc(100% - 0.5rem);
}
</style>
