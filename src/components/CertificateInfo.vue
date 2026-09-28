<template>
    <div>
        <h4 class="ui-cert__title">{{ $t("Certificate Info") }}</h4>
        <span class="ui-cert__label">{{ $t("Certificate Chain:") }}</span>
        <AppBadge :variant="valid ? 'up' : 'down'" class="ui-cert__badge">
            {{ valid ? $t("Valid") : $t("Invalid") }}
        </AppBadge>
        <certificate-info-row :cert="certInfo" />
    </div>
</template>

<script>
import CertificateInfoRow from "./CertificateInfoRow.vue";
export default {
    components: {
        CertificateInfoRow,
    },
    props: {
        /** Object representing certificate */
        certInfo: {
            type: Object,
            required: true,
        },
        /** Is the TLS certificate valid? */
        valid: {
            type: Boolean,
            required: true,
        },
    },
};
</script>

<style scoped>
.ui-cert__title {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin-bottom: 0.375rem;
}

.ui-cert__label {
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-cert__badge {
    margin-left: 0.5rem;
}
</style>
