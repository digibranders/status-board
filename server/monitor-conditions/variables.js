/**
 * Represents a variable used in a condition and the set of operators that can be applied to this variable.
 *
 * A `ConditionVariable` holds the ID of the variable and a list of operators that define how this variable can be evaluated
 * in conditions. For example, if the variable is a request body or a specific field in a request, the operators can include
 * operations such as equality checks, comparisons, or other custom evaluations.
 */
class ConditionVariable {
    /**
     * @type {string}
     */
    id;

    /**
     * @type {import("./operators").ConditionOperator[]}
     */
    operators = {};

    /**
     * True when the condition also names which one, such as the name of a header
     * @type {boolean}
     */
    argument;

    /**
     * @param {string} id ID of variable
     * @param {import("./operators").ConditionOperator[]} operators Operators the condition supports
     * @param {boolean} argument Whether the condition also names which one
     */
    constructor(id, operators = [], argument = false) {
        this.argument = argument;
        this.id = id;
        this.operators = operators;
    }
}

module.exports = {
    ConditionVariable,
};
