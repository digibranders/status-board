<template>
    <div class="my-3 py-3">
        <h5 @click="isOpen = !isOpen">
            <span>{{ heading }}</span>
            <font-awesome-icon icon="chevron-down" class="animated" :class="{ open: isOpen }" />
        </h5>
        <transition name="slide-fade-up">
            <div v-if="isOpen" class="mt-3">
                <slot></slot>
            </div>
        </transition>
    </div>
</template>

<script>
export default {
    props: {
        /** Heading of the section */
        heading: {
            type: String,
            default: "",
        },
        /** Should the section be open by default? */
        defaultOpen: {
            type: Boolean,
            default: false,
        },
    },
    data() {
        return {
            isOpen: this.defaultOpen,
        };
    },
};
</script>

<style scoped>
h5 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--border-default);
    cursor: pointer;
}

.open {
    transform: rotate(180deg);
}

.animated {
    font-size: 0.875rem;
    color: var(--text-tertiary);
    transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
</style>
