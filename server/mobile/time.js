/**
 * @param {Date} date Moment in time
 * @returns {string} UTC time in the format the database stores, which also sorts as text
 */
function toSqlDateTime(date) {
    return date.toISOString().slice(0, 19).replace("T", " ");
}

module.exports = {
    toSqlDateTime,
};
