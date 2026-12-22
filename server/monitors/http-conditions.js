const jsonata = require("jsonata");
const { ConditionVariable } = require("../monitor-conditions/variables");
const { defaultStringOperators, defaultNumberOperators } = require("../monitor-conditions/operators");
const { ConditionExpressionGroup } = require("../monitor-conditions/expression");
const { evaluateExpressionGroup } = require("../monitor-conditions/evaluator");

const anyOperator = [...defaultStringOperators, ...defaultNumberOperators];

const httpConditionVariables = [
    new ConditionVariable("status_code", defaultNumberOperators),
    new ConditionVariable("response_time", defaultNumberOperators),
    new ConditionVariable("header", anyOperator, true),
    new ConditionVariable("json", anyOperator, true),
    new ConditionVariable("body", defaultStringOperators),
];

/**
 * @param {object[]} conditions Raw conditions
 * @returns {object[]} Every expression in them, also inside groups
 */
function flatten(conditions) {
    return conditions.flatMap((entry) => (entry.type === "group" ? flatten(entry.children) : [entry]));
}

/**
 * @param {unknown} value Value
 * @returns {string} The value as text to compare
 */
function asText(value) {
    if (value === undefined || value === null) {
        return "";
    }
    return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Test a response against the conditions of its monitor.
 * @param {object} monitor Monitor
 * @param {{status: number, headers: object, data: unknown}} response Response
 * @param {number} responseTime Milliseconds
 * @returns {Promise<void>}
 * @throws {Error} Naming the values that were seen, when the conditions are not met
 */
async function checkHttpConditions(monitor, response, responseTime) {
    const group = monitor.conditions ? ConditionExpressionGroup.fromMonitor(monitor) : null;
    if (!group) {
        return;
    }
    const expressions = flatten(JSON.parse(monitor.conditions));
    const context = {
        status_code: response.status,
        response_time: responseTime,
        body: asText(response.data),
        header: {},
        json: {},
    };
    for (const { variable, argument } of expressions) {
        if (variable === "header") {
            context.header[argument] = asText(response.headers?.[String(argument).toLowerCase()]);
        } else if (variable === "json") {
            const data = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
            context.json[argument] = asText(await jsonata(argument).evaluate(data));
        }
    }
    if (!evaluateExpressionGroup(group, context)) {
        const seen = expressions
            .filter(({ variable }) => variable !== "body")
            .map(({ variable, argument }) =>
                argument ? `${variable} ${argument} = ${context[variable][argument].slice(0, 80) || "(none)"}` : `${variable} = ${context[variable]}`
            );
        throw new Error(["The response does not meet the conditions", ...new Set(seen)].join(", "));
    }
}

module.exports = { checkHttpConditions, httpConditionVariables };
