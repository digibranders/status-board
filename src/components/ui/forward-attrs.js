/**
 * Form primitives are wrapped in a root element (label, help text, ...), but attributes and listeners that a parent
 * puts on them (id, name, aria-*, data-testid, @blur, ...) belong on the actual form control.
 * Only class and style stay on the root, so layout classes keep working.
 */
export default {
    inheritAttrs: false,
    computed: {
        rootAttrs() {
            return {
                class: this.$attrs.class,
                style: this.$attrs.style,
            };
        },
        controlAttrs() {
            // eslint-disable-next-line no-unused-vars
            const { class: _class, style: _style, ...rest } = this.$attrs;
            return rest;
        },
    },
};
