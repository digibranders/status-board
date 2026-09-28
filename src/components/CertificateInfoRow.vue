<template>
    <div>
        <div class="ui-certrow">
            <div class="ui-certrow__icon-wrap">
                <div class="ui-certrow__icon">
                    <font-awesome-icon icon="file" />
                    <font-awesome-icon class="ui-certrow__award" icon="award" />
                </div>
            </div>
            <table class="ui-certrow__table">
                <tbody>
                    <tr>
                        <td>{{ $t("Subject:") }}</td>
                        <td>{{ formatSubject(cert.subject) }}</td>
                    </tr>
                    <tr>
                        <td>{{ $t("Valid To:") }}</td>
                        <td><Datetime :value="cert.validTo" /></td>
                    </tr>
                    <tr>
                        <td>{{ $t("Days Remaining:") }}</td>
                        <td>{{ cert.daysRemaining }}</td>
                    </tr>
                    <tr>
                        <td>{{ $t("Issuer:") }}</td>
                        <td>{{ formatSubject(cert.issuer) }}</td>
                    </tr>
                    <tr>
                        <td>{{ $t("Fingerprint:") }}</td>
                        <td>{{ cert.fingerprint }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <div v-if="cert.issuerCertificate" class="ui-certrow__link-wrap">
            <font-awesome-icon class="ui-certrow__link-icon" icon="link" />
        </div>
        <certificate-info-row v-if="cert.issuerCertificate" :cert="cert.issuerCertificate" />
    </div>
</template>

<script>
import Datetime from "../components/Datetime.vue";
export default {
    name: "CertificateInfoRow",
    components: {
        Datetime,
    },
    props: {
        /** Object representing certificate */
        cert: {
            type: Object,
            required: true,
        },
    },
    methods: {
        /**
         * Format the subject of the certificate
         * @param {object} subject Object representing the certificates
         * subject
         * @returns {string} Certificate subject
         */
        formatSubject(subject) {
            if (subject.O && subject.CN && subject.C) {
                return `${subject.CN} - ${subject.O} (${subject.C})`;
            } else if (subject.O && subject.CN) {
                return `${subject.CN} - ${subject.O}`;
            } else if (subject.CN) {
                return subject.CN;
            } else {
                return "no info";
            }
        },
    },
};
</script>

<style scoped>
.ui-certrow {
    display: flex;
    align-items: center;
    gap: 1.25rem;
    padding: 0.5rem 0;
    overflow: hidden;
}

.ui-certrow__table {
    overflow: hidden;
    font-size: 0.875rem;
}

.ui-certrow__table td {
    padding: 0.25rem 0.75rem 0.25rem 0;
    color: var(--text-primary);
}

.ui-certrow__table td:first-child {
    color: var(--text-secondary);
    white-space: nowrap;
}

.ui-certrow__icon {
    position: relative;
    font-size: 2.75rem;
    color: var(--text-tertiary);
    opacity: 0.6;
}

.ui-certrow__award {
    position: absolute;
    font-size: 0.5em;
    bottom: 20%;
    left: 12%;
    color: var(--surface-raised);
}

.ui-certrow__link-wrap {
    display: flex;
}

.ui-certrow__link-icon {
    margin: 0.5rem 0 0.5rem 3.5rem;
    font-size: 1.25rem;
    color: var(--text-tertiary);
    opacity: 0.6;
}
</style>
