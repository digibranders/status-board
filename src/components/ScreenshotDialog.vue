<template>
    <AppDialog v-model="isOpen" size="lg">
        <template #title>
            {{ $t("Browser Screenshot") }}
        </template>
        <img class="ui-screenshot-dialog__image" :src="imageURL" :alt="$t('screenshot of the website')" />
    </AppDialog>
</template>

<script lang="ts">
export default {
    props: {
        imageURL: {
            type: String,
            required: true,
        },
    },
    data() {
        return {
            isOpen: false,
        };
    },
    methods: {
        show() {
            this.isOpen = true;
        },
    },
};
</script>

<style scoped>
.ui-screenshot-dialog__image {
    width: 100%;
    height: auto;
    border-radius: var(--radius-control);
}
</style>
