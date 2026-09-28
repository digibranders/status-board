<template>
    <AppInput
        ref="input"
        v-model="model"
        :type="visibility"
        :label="label"
        :help="help"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :autocomplete="autocomplete"
        :required="required"
        :readonly="readonly"
    >
        <template #suffix>
            <a v-if="visibility == 'password'" class="ui-hidden-input__toggle" @click="showInput()">
                <font-awesome-icon icon="eye" />
            </a>
            <a v-if="visibility == 'text'" class="ui-hidden-input__toggle" @click="hideInput()">
                <font-awesome-icon icon="eye-slash" />
            </a>
        </template>
    </AppInput>
</template>

<script>
export default {
    props: {
        /** The value of the input */
        modelValue: {
            type: String,
            default: "",
        },
        /** Optional label rendered above the field */
        label: {
            type: String,
            default: null,
        },
        /** Optional helper text rendered below the field */
        help: {
            type: String,
            default: null,
        },
        /** A placeholder to use */
        placeholder: {
            type: String,
            default: "",
        },
        /** Maximum length of the input */
        maxlength: {
            type: Number,
            default: 255,
        },
        /** Should the field auto complete */
        autocomplete: {
            type: String,
            default: "new-password",
        },
        /** Is the input required? */
        required: {
            type: Boolean,
        },
        /** Should the input be read only? */
        readonly: {
            type: String,
            default: undefined,
        },
    },
    emits: [ "update:modelValue" ],
    data() {
        return {
            visibility: "password",
        };
    },
    computed: {
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },
    methods: {
        /**
         * Show users input in plain text
         * @returns {void}
         */
        showInput() {
            this.visibility = "text";
        },
        /**
         * Censor users input
         * @returns {void}
         */
        hideInput() {
            this.visibility = "password";
        },
    },
};
</script>

<style scoped>
.ui-hidden-input__toggle {
    color: var(--text-tertiary);
    cursor: pointer;
}

.ui-hidden-input__toggle:hover {
    color: var(--text-primary);
}
</style>
