const { setAlertFields } = require("../outages/fields");
const { cleanOptions } = require("./options");

/**
 * @param {?object} options Clean options
 * @returns {?string} Value of the column
 */
const toColumn = (options) => (options ? JSON.stringify(options) : null);

/**
 * Fill a new monitor row with what the form sent.
 * @param {object} bean New monitor row
 * @param {object} monitor Monitor as the browser sent it. It is changed.
 * @returns {void}
 * @throws {Error} When a value is not valid
 */
function fillMonitor(bean, monitor) {
    // Ensure status code ranges are strings
    if (!monitor.accepted_statuscodes.every((code) => typeof code === "string")) {
        throw new Error("Accepted status codes are not all strings");
    }
    monitor.accepted_statuscodes_json = JSON.stringify(monitor.accepted_statuscodes);
    delete monitor.accepted_statuscodes;

    monitor.kafkaProducerBrokers = JSON.stringify(monitor.kafkaProducerBrokers);
    monitor.kafkaProducerSaslOptions = JSON.stringify(monitor.kafkaProducerSaslOptions);

    monitor.conditions = JSON.stringify(monitor.conditions);

    monitor.rabbitmqNodes = JSON.stringify(monitor.rabbitmqNodes);

    /*
     * List of frontend-only properties that should not be saved to the database.
     * Should clean up before saving to the database.
     */
    const frontendOnlyProperties = [
        "humanReadableInterval",
        "globalpingdnsresolvetypeoptions",
        "responsecheck",
    ];
    for (const prop of frontendOnlyProperties) {
        if (prop in monitor) {
            delete monitor[prop];
        }
    }

    setAlertFields(bean, monitor);
    bean.check_options = toColumn(cleanOptions(monitor.type, monitor.options));
    for (const name of ["escalationPolicyId", "recoveryThreshold", "slowThreshold", "runbook", "options"]) {
        delete monitor[name];
    }
    bean.import(monitor);
    // Map camelCase frontend property to snake_case database column
    if (monitor.retryOnlyOnStatusCodeFailure !== undefined) {
        bean.retry_only_on_status_code_failure = monitor.retryOnlyOnStatusCodeFailure;
    }
}

/**
 * Copy an edited monitor from the form onto its row.
 * @param {object} bean Monitor row
 * @param {object} monitor Monitor as the browser sent it
 * @returns {void}
 * @throws {Error} When a value is not valid
 */
function applyMonitorForm(bean, monitor) {
    // Ensure status code ranges are strings
    if (!monitor.accepted_statuscodes.every((code) => typeof code === "string")) {
        throw new Error("Accepted status codes are not all strings");
    }

    // An app that does not know the options leaves them as they are
    if (monitor.options !== undefined || monitor.type !== bean.type) {
        bean.check_options = toColumn(cleanOptions(monitor.type, monitor.options));
    }
    bean.name = monitor.name;
    bean.description = monitor.description;
    bean.parent = monitor.parent;
    bean.type = monitor.type;
    bean.subtype = monitor.subtype;
    bean.url = monitor.url;
    bean.wsIgnoreSecWebsocketAcceptHeader = monitor.wsIgnoreSecWebsocketAcceptHeader;
    bean.wsSubprotocol = monitor.wsSubprotocol;
    bean.method = monitor.method;
    bean.body = monitor.body;
    bean.ipFamily = monitor.ipFamily;
    bean.headers = monitor.headers;
    bean.basic_auth_user = monitor.basic_auth_user;
    bean.basic_auth_pass = monitor.basic_auth_pass;
    bean.bearer_token = monitor.bearer_token;
    bean.timeout = monitor.timeout;
    bean.oauth_client_id = monitor.oauth_client_id;
    bean.oauth_client_secret = monitor.oauth_client_secret;
    bean.oauth_auth_method = monitor.oauth_auth_method;
    bean.oauth_token_url = monitor.oauth_token_url;
    bean.oauth_scopes = monitor.oauth_scopes;
    bean.oauth_audience = monitor.oauth_audience;
    bean.tlsCa = monitor.tlsCa;
    bean.tlsCert = monitor.tlsCert;
    bean.tlsKey = monitor.tlsKey;
    bean.interval = monitor.interval;
    bean.retryInterval = monitor.retryInterval;
    bean.resendInterval = monitor.resendInterval;
    bean.severity = monitor.severity ?? bean.severity;
    setAlertFields(bean, monitor);
    bean.hostname = monitor.hostname;
    bean.game = monitor.game;
    bean.maxretries = monitor.maxretries;
    bean.port = parseInt(monitor.port);
    bean.location = monitor.location;
    bean.protocol = monitor.protocol;

    if (isNaN(bean.port)) {
        bean.port = null;
    }

    bean.keyword = monitor.keyword;
    bean.invertKeyword = monitor.invertKeyword;
    bean.ignoreTls = monitor.ignoreTls;
    bean.expiryNotification = monitor.expiryNotification;
    bean.domainExpiryNotification = monitor.domainExpiryNotification;
    bean.upsideDown = monitor.upsideDown;
    bean.packetSize = monitor.packetSize;
    bean.maxredirects = monitor.maxredirects;
    bean.accepted_statuscodes_json = JSON.stringify(monitor.accepted_statuscodes);
    bean.save_response = monitor.saveResponse;
    bean.save_error_response = monitor.saveErrorResponse;
    bean.response_max_length = monitor.responseMaxLength;
    bean.dns_resolve_type = monitor.dns_resolve_type;
    bean.dns_resolve_server = monitor.dns_resolve_server;
    bean.pushToken = monitor.pushToken;
    bean.docker_container = monitor.docker_container;
    bean.docker_host = monitor.docker_host;
    bean.proxyId = Number.isInteger(monitor.proxyId) ? monitor.proxyId : null;
    bean.mqttUsername = monitor.mqttUsername;
    bean.mqttPassword = monitor.mqttPassword;
    bean.mqttTopic = monitor.mqttTopic;
    bean.mqttSuccessMessage = monitor.mqttSuccessMessage;
    bean.mqttCheckType = monitor.mqttCheckType;
    bean.mqttWebsocketPath = monitor.mqttWebsocketPath;
    bean.databaseConnectionString = monitor.databaseConnectionString;
    bean.databaseQuery = monitor.databaseQuery;
    bean.authMethod = monitor.authMethod;
    bean.authWorkstation = monitor.authWorkstation;
    bean.authDomain = monitor.authDomain;
    bean.grpcUrl = monitor.grpcUrl;
    bean.grpcProtobuf = monitor.grpcProtobuf;
    bean.grpcServiceName = monitor.grpcServiceName;
    bean.grpcMethod = monitor.grpcMethod;
    bean.grpcBody = monitor.grpcBody;
    bean.grpcMetadata = monitor.grpcMetadata;
    bean.grpcEnableTls = monitor.grpcEnableTls;
    bean.radiusUsername = monitor.radiusUsername;
    bean.radiusPassword = monitor.radiusPassword;
    bean.radiusCalledStationId = monitor.radiusCalledStationId;
    bean.radiusCallingStationId = monitor.radiusCallingStationId;
    bean.radiusSecret = monitor.radiusSecret;
    bean.httpBodyEncoding = monitor.httpBodyEncoding;
    bean.expectedValue = monitor.expectedValue;
    bean.jsonPath = monitor.jsonPath;
    bean.kafkaProducerTopic = monitor.kafkaProducerTopic;
    bean.kafkaProducerBrokers = JSON.stringify(monitor.kafkaProducerBrokers);
    bean.kafkaProducerAllowAutoTopicCreation = monitor.kafkaProducerAllowAutoTopicCreation;
    bean.kafkaProducerSaslOptions = JSON.stringify(monitor.kafkaProducerSaslOptions);
    bean.kafkaProducerMessage = monitor.kafkaProducerMessage;
    bean.cacheBust = monitor.cacheBust;
    bean.kafkaProducerSsl = monitor.kafkaProducerSsl;
    bean.kafkaProducerAllowAutoTopicCreation = monitor.kafkaProducerAllowAutoTopicCreation;
    bean.gamedigGivenPortOnly = monitor.gamedigGivenPortOnly;
    bean.gamedigToken = monitor.gamedigToken;
    bean.remote_browser = monitor.remote_browser;
    bean.screenshot_delay = monitor.screenshot_delay;
    bean.smtpSecurity = monitor.smtpSecurity;
    bean.snmpVersion = monitor.snmpVersion;
    bean.snmpOid = monitor.snmpOid;
    bean.jsonPathOperator = monitor.jsonPathOperator;
    bean.retry_only_on_status_code_failure = Boolean(monitor.retryOnlyOnStatusCodeFailure);
    bean.timeout = monitor.timeout;
    bean.rabbitmqNodes = JSON.stringify(monitor.rabbitmqNodes);
    bean.rabbitmqUsername = monitor.rabbitmqUsername;
    bean.rabbitmqPassword = monitor.rabbitmqPassword;
    bean.conditions = JSON.stringify(monitor.conditions);
    bean.manual_status = monitor.manual_status;
    bean.system_service_name = monitor.system_service_name;
    bean.expected_tls_alert = monitor.expectedTlsAlert;
    bean.sshUsername = monitor.sshUsername;
    bean.sshPassword = monitor.sshPassword;
    bean.sftpPath = monitor.sftpPath;
    bean.sshPrivateKey = monitor.sshPrivateKey;
    bean.sshPassphrase = monitor.sshPassphrase;
    bean.sshAuthMethod = monitor.sshAuthMethod;
    bean.ntp_stratum_threshold = monitor.ntpStratumThreshold;
    bean.ntp_time_offset_threshold = monitor.ntpTimeOffsetThreshold;
    bean.ntp_root_dispersion_threshold = monitor.ntpRootDispersionThreshold;

    // ping advanced options
    bean.ping_numeric = monitor.ping_numeric;
    bean.ping_count = monitor.ping_count;
    bean.ping_per_request_timeout = monitor.ping_per_request_timeout;
}

module.exports = { applyMonitorForm, fillMonitor };
