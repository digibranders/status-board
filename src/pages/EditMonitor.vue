<template>
    <transition name="slide-fade" appear>
        <div class="ui-edit-monitor">
            <PageHeader :title="pageName">
                <template #breadcrumb>
                    <router-link to="/dashboard">{{ $t("Overview") }}</router-link>
                    <span aria-hidden="true">/</span>
                    <span>{{ pageName }}</span>
                </template>
            </PageHeader>
            <form @submit.prevent="submit" @invalid.capture="advancedOpen = true">
                <div class="ui-monitor-form">
                    <FormSection :title="$t('What to monitor')" :help="$t('whatToMonitorHelp')">
                            <div v-if="isAdd" class="ui-monitor-form__kinds" role="group" :aria-label="$t('monitorKind')">
                                <button
                                    v-for="kind in monitorKinds"
                                    :key="kind.type"
                                    type="button"
                                    class="ui-monitor-form__kind"
                                    :aria-pressed="!showTypes && monitor.type === kind.type"
                                    @click="chooseKind(kind.type)"
                                >
                                    <font-awesome-icon :icon="kind.icon" />
                                    <span class="ui-monitor-form__kind-name">{{ $t(kind.name) }}</span>
                                    <span class="ui-monitor-form__kind-help">{{ $t(kind.help) }}</span>
                                </button>
                                <button
                                    type="button"
                                    class="ui-monitor-form__kind"
                                    :aria-pressed="showTypes"
                                    data-testid="monitor-type-other"
                                    @click="otherType = true"
                                >
                                    <font-awesome-icon icon="list" />
                                    <span class="ui-monitor-form__kind-name">{{ $t("monitorKindOther") }}</span>
                                    <span class="ui-monitor-form__kind-help">{{ $t("monitorKindOtherHelp") }}</span>
                                </button>
                            </div>
                            <p v-if="isAdd" class="form-text">
                                <router-link to="/add-websites">{{ $t("addWebsitesLink") }}</router-link>
                            </p>

                            <i18n-t
                                v-if="monitor.type === 'globalping'"
                                keypath="GlobalpingMonitorDescription"
                                tag="p"
                                class="form-text"
                            >
                                <template #accountSettings>
                                    <router-link to="/settings/general">{{ $t("account settings") }}</router-link>
                                </template>
                                <template #docs>
                                    <a
                                        href="https://github.com/jsdelivr/globalping?tab=readme-ov-file#uptime-monitoring-use-cases"
                                        target="_blank"
                                    >
                                        {{ $t("documentation") }}
                                    </a>
                                </template>
                            </i18n-t>

                            <div class="my-3">
                                <!-- Unsorted, since HTTP is commonly used -->
                                <AppSelect
                                    v-if="showTypes"
                                    v-model="monitor.type"
                                    :label="$t('Monitor Type')"
                                    data-testid="monitor-type-select"
                                    :options="[
                                        { group: $t('General Monitor Type'), options: [
                                            { value: 'http', label: 'HTTP(s)' },
                                            { value: 'keyword', label: 'HTTP(s) - ' + $t('Keyword') },
                                            { value: 'port', label: 'TCP Port' },
                                            { value: 'ping', label: 'Ping' },
                                            { value: 'dns', label: 'DNS' },
                                            { value: 'docker', label: $t('Docker Container') },
                                            ...(['linux', 'win32'].includes($root.info.runtime.platform) && !$root.info.isContainer
                                                ? [{ value: 'system-service', label: $t('systemService') }]
                                                : []),
                                            { value: 'pm2', label: $t('PM2 Process') },
                                            { value: 'real-browser', label: 'HTTP(s) - Browser Engine (Chrome/Chromium) (Beta)' },
                                            { value: 'websocket-upgrade', label: 'Websocket Upgrade' },
                                            { value: 'sftp', label: 'SFTP' },
                                        ] },
                                        { group: $t('monitorTypeSpecial'), options: [
                                            { value: 'group', label: $t('Group') },
                                        ] },
                                        { group: $t('Passive Monitor Type'), options: [
                                            { value: 'push', label: $t('monitorKindJob') },
                                            { value: 'vendor', label: $t('monitorKindVendor') },
                                            { value: 'server-metric', label: $t('monitorKindServer') },
                                            { value: 'manual', label: $t('Manual') },
                                        ] },
                                        { group: $t('Specific Monitor Type'), options: [
                                            { value: 'globalping', label: $t('Globalping - Access global monitoring probes') },
                                            { value: 'grpc-keyword', label: 'gRPC(s) - ' + $t('Keyword') },
                                            { value: 'json-query', label: 'HTTP(s) - ' + $t('Json Query') },
                                            { value: 'kafka-producer', label: 'Kafka Producer' },
                                            { value: 'mqtt', label: 'MQTT' },
                                            { value: 'ntp', label: 'NTP' },
                                            { value: 'rabbitmq', label: 'RabbitMQ' },
                                            ...(!$root.info.isContainer ? [{ value: 'sip-options', label: 'SIP Options Ping' }] : []),
                                            { value: 'smtp', label: 'SMTP' },
                                            { value: 'snmp', label: 'SNMP' },
                                            ...(!$root.info.isContainer ? [{ value: 'tailscale-ping', label: 'Tailscale Ping' }] : []),
                                        ] },
                                        { group: $t('monitorTypeDatabase'), options: [
                                            { value: 'sqlserver', label: 'Microsoft SQL Server' },
                                            { value: 'mongodb', label: 'MongoDB' },
                                            { value: 'mysql', label: 'MySQL/MariaDB' },
                                            { value: 'oracledb', label: 'Oracle Database' },
                                            { value: 'postgres', label: 'PostgreSQL' },
                                            { value: 'radius', label: 'Radius' },
                                            { value: 'redis', label: 'Redis' },
                                        ] },
                                        { group: $t('monitorTypeGameServer'), options: [
                                            { value: 'gamedig', label: 'GameDig' },
                                            { value: 'steam', label: $t('Steam Game Server') },
                                        ] },
                                    ]"
                                />
                                <i18n-t
                                    v-if="monitor.type === 'rabbitmq'"
                                    keypath="rabbitmqHelpText"
                                    tag="div"
                                    class="form-text"
                                >
                                    <template #rabitmq_documentation>
                                        <a
                                            href="https://www.rabbitmq.com/docs/manage-rabbitmq"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            RabbitMQ documentation
                                        </a>
                                    </template>
                                </i18n-t>
                            </div>

                            <div v-if="monitor.type === 'tailscale-ping'" class="alert alert-warning" role="alert">
                                {{ $t("tailscalePingWarning") }}
                            </div>

                            <div v-if="monitor.type === 'globalping'" class="my-3">
                                <AppSelect
                                    v-model="monitor.subtype"
                                    :label="$t('Monitor Subtype')"
                                    data-testid="monitor-subtype-select"
                                    :options="[
                                        { value: 'ping', label: 'Ping' },
                                        { value: 'http', label: 'HTTP(s)' },
                                        { value: 'dns', label: 'DNS' },
                                    ]"
                                />
                            </div>

                            <div v-if="monitor.type === 'sip-options'" class="alert alert-warning" role="alert">
                                {{ $t("sipsakPingWarning") }}
                            </div>

                            <!-- Friendly Name -->
                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.name"
                                    type="text"
                                    :label="$t('Friendly Name')"
                                    data-testid="friendly-name-input"
                                    :placeholder="defaultFriendlyName"
                                />
                            </div>

                            <!-- Manual Status switcher -->
                            <div v-if="monitor.type === 'manual'" class="mb-3">
                                <div class="ui-editmonitor__btn-group mb-3">
                                    <AppButton variant="primary" @click="monitor.manual_status = 1">
                                        <template #icon>
                                            <font-awesome-icon icon="check" />
                                        </template>
                                        {{ $t("Up") }}
                                    </AppButton>
                                    <AppButton variant="danger" @click="monitor.manual_status = 0">
                                        <template #icon>
                                            <font-awesome-icon icon="times" />
                                        </template>
                                        {{ $t("Down") }}
                                    </AppButton>
                                </div>
                            </div>

                            <!-- URL -->
                            <div
                                v-if="
                                    monitor.type === 'websocket-upgrade' ||
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'real-browser'
                                "
                                class="my-3"
                            >
                                <AppInput
                                    v-model="monitor.url"
                                    type="url"
                                    :label="$t('URL')"
                                    required
                                    data-testid="url-input"
                                />
                            </div>

                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <h4 class="ui-monitor-form__subheading">{{ $t("WebSocket Options") }}</h4>

                                <!-- Websocket Subprotocol Docs: https://www.iana.org/assignments/websocket/websocket.xml#subprotocol-name -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.wsSubprotocol"
                                        type="text"
                                        :label="$t('Subprotocol(s)')"
                                        placeholder="mielecloudconnect,soap"
                                    />
                                    <i18n-t tag="div" class="form-text" keypath="wsSubprotocolDescription">
                                        <template #documentation>
                                            <a
                                                href="https://www.iana.org/assignments/websocket/websocket.xml#subprotocol-name"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("documentationOf", ["IANA"]) }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>

                                <!-- Custom Headers -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="ws-headers"
                                        v-model="monitor.headers"
                                        :rows="5"
                                        :label="$t('Headers')"
                                        :placeholder="headersPlaceholder"
                                    />
                                </div>
                            </template>

                            <!-- gRPC URL -->
                            <div v-if="monitor.type === 'grpc-keyword'" class="my-3">
                                <AppInput v-model="monitor.grpcUrl" type="text" :label="$t('URL')" required />
                            </div>

                            <!-- Push URL -->
                            <div v-if="monitor.type === 'push'" class="my-3">
                                <label for="push-url" class="form-label">{{ $t("PushUrl") }}</label>
                                <CopyableInput id="push-url" v-model="pushURL" type="url" disabled="disabled" />
                                <div class="form-text">
                                    {{ $t("needPushEvery", [monitor.interval]) }}
                                    <br />
                                    {{ $t("pushOptionalParams", ["status, msg, ping"]) }}
                                </div>
                                <AppButton variant="primary" @click="resetToken">
                                    {{ $t("Reset Token") }}
                                </AppButton>
                                <HeartbeatOptions v-model="monitor.options" :push-url="pushURL" />
                            </div>

                            <VendorOptions
                                v-if="monitor.type === 'vendor'"
                                v-model="monitor.options"
                                v-model:url="monitor.url"
                                @named="monitor.name ||= $event"
                            />

                            <ServerMetricOptions
                                v-if="monitor.type === 'server-metric' && monitor.options.metric"
                                v-model="monitor.options"
                                @named="monitor.name ||= $event"
                            />

                            <BrowserSteps
                                v-if="monitor.type === 'real-browser'"
                                :model-value="monitor.options.steps"
                                @update:model-value="monitor.options = { ...monitor.options, steps: $event }"
                            />

                            <!-- Keyword -->
                            <div v-if="monitor.type === 'keyword' || monitor.type === 'grpc-keyword'" class="my-3">
                                <AppInput v-model="monitor.keyword" type="text" :label="$t('Keyword')" required />
                                <div class="form-text">
                                    {{ $t("keywordDescription") }}
                                </div>
                            </div>

                            <!-- Invert keyword -->
                            <div v-if="monitor.type === 'keyword' || monitor.type === 'grpc-keyword'" class="my-3">
                                <AppCheckbox v-model="monitor.invertKeyword">
                                    {{ $t("Invert Keyword") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("invertKeywordDescription") }}
                                </div>
                            </div>

                            <!-- Remote Browser -->
                            <div v-if="monitor.type === 'real-browser'" class="my-3">
                                <!-- Toggle -->
                                <div class="my-3">
                                    <AppCheckbox v-model="remoteBrowsersToggle">
                                        {{ $t("useRemoteBrowser") }}
                                    </AppCheckbox>
                                    <div class="form-text">
                                        {{ $t("remoteBrowserToggle") }}
                                    </div>
                                </div>

                                <div v-if="remoteBrowsersToggle">
                                    <label for="remote-browser" class="form-label">{{ $t("Remote Browser") }}</label>
                                    <ActionSelect
                                        v-model="monitor.remote_browser"
                                        :options="remoteBrowsersOptions"
                                        icon="plus"
                                        :action="() => $refs.remoteBrowserDialog.show()"
                                    />
                                </div>
                            </div>

                            <!-- Game -->
                            <!-- GameDig only -->
                            <div v-if="monitor.type === 'gamedig'" class="my-3">
                                <AppSelect
                                    v-model="monitor.game"
                                    :label="$t('Game')"
                                    required
                                    :options="gameList.map((game) => ({ value: game.keys[0], label: game.pretty }))"
                                />
                            </div>

                            <template v-if="monitor.type === 'kafka-producer'">
                                <!-- Kafka Brokers List -->
                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.kafkaProducerBrokers"
                                        multiple
                                        :label="$t('Kafka Brokers')"
                                        :options="[]"
                                        :placeholder="$t('Enter the list of brokers')"
                                        @tag="addKafkaProducerBroker"
                                    />
                                </div>

                                <!-- Kafka Topic Name -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.kafkaProducerTopic"
                                        type="text"
                                        :label="$t('Kafka Topic Name')"
                                        required
                                    />
                                </div>

                                <!-- Kafka Producer Message -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.kafkaProducerMessage"
                                        type="text"
                                        :label="$t('Kafka Producer Message')"
                                        required
                                    />
                                </div>

                                <!-- Kafka SSL -->
                                <div class="my-3">
                                    <AppCheckbox v-model="monitor.kafkaProducerSsl">
                                        {{ $t("Enable Kafka SSL") }}
                                    </AppCheckbox>
                                </div>

                                <!-- Kafka SSL -->
                                <div class="my-3">
                                    <AppCheckbox v-model="monitor.kafkaProducerAllowAutoTopicCreation">
                                        {{ $t("Enable Kafka Producer Auto Topic Creation") }}
                                    </AppCheckbox>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'rabbitmq'">
                                <!-- RabbitMQ Nodes List -->
                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.rabbitmqNodes"
                                        multiple
                                        required
                                        :label="$t('RabbitMQ Nodes')"
                                        :options="[]"
                                        :placeholder="$t('Enter the list of nodes')"
                                        @tag="addRabbitmqNode"
                                    />
                                    <div class="form-text">
                                        {{ $t("rabbitmqNodesDescription", ["https://node1.rabbitmq.com:15672"]) }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.rabbitmqUsername"
                                        type="text"
                                        required
                                        :label="'RabbitMQ ' + $t('RabbitMQ Username')"
                                    />
                                </div>

                                <div class="my-3">
                                    <label for="rabbitmqPassword" class="form-label">
                                        {{ $t("RabbitMQ Password") }}
                                    </label>
                                    <HiddenInput
                                        id="rabbitmqPassword"
                                        v-model="monitor.rabbitmqPassword"
                                        autocomplete="false"
                                        required="true"
                                    ></HiddenInput>
                                </div>
                            </template>

                            <!-- Hostname -->
                            <!-- TCP Port / Ping / DNS / Steam / MQTT / Radius / Tailscale Ping / SNMP / SMTP / SIP Options / NTP only -->
                            <div
                                v-if="
                                    monitor.type === 'port' ||
                                    monitor.type === 'ping' ||
                                    monitor.type === 'dns' ||
                                    monitor.type === 'steam' ||
                                    monitor.type === 'gamedig' ||
                                    monitor.type === 'mqtt' ||
                                    monitor.type === 'radius' ||
                                    monitor.type === 'tailscale-ping' ||
                                    monitor.type === 'smtp' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'sip-options' ||
                                    monitor.type === 'sftp' ||
                                    monitor.type === 'ntp'
                                "
                                class="my-3"
                            >
                                <AppInput
                                    v-model="monitor.hostname"
                                    type="text"
                                    :label="$t('Hostname')"
                                    required
                                    data-testid="hostname-input"
                                />
                                <div v-if="monitor.type === 'mqtt'" class="form-text">
                                    <i18n-t tag="p" keypath="mqttHostnameTip">
                                        <template #hostnameFormat>
                                            <code>[mqtt,mqtts,ws,wss]://hostname</code>
                                        </template>
                                    </i18n-t>
                                </div>
                            </div>

                            <!-- Globalping -->
                            <template v-if="monitor.type === 'globalping'">
                                <!-- Hostname -->
                                <div v-if="monitor.subtype === 'ping' || monitor.subtype === 'dns'" class="my-3">
                                    <AppInput
                                        v-model="monitor.hostname"
                                        type="text"
                                        :label="$t('Hostname')"
                                        required
                                        data-testid="hostname-input"
                                    />
                                    <div class="form-text">
                                        {{ $t("GlobalpingHostname") }}
                                    </div>
                                </div>

                                <div v-if="monitor.subtype === 'http'" class="my-3">
                                    <AppInput
                                        v-model="monitor.url"
                                        type="url"
                                        :label="$t('URL')"
                                        required
                                        data-testid="url-input"
                                    />
                                    <div class="form-text">
                                        {{ $t("GlobalpingHostname") }}
                                    </div>
                                </div>

                                <!-- Location -->
                                <div class="my-3">
                                    <AppInput v-model="monitor.location" type="text" :label="$t('Location')" required />
                                    <i18n-t keypath="GlobalpingLocationDescription" tag="div" class="form-text">
                                        <template #plus>
                                            <code>+</code>
                                        </template>
                                        <template #amazonPlusGermany>
                                            <code>amazon+germany</code>
                                        </template>
                                        <template #comcastPlusCalifornia>
                                            <code>comcast+california</code>
                                        </template>
                                        <template #datacenter>
                                            <code>+datacenter</code>
                                        </template>
                                        <template #fullDocs>
                                            <a
                                                href="https://github.com/jsdelivr/globalping?tab=readme-ov-file#basic-location-targeting-"
                                                target="_blank"
                                            >
                                                {{ $t("GlobalpingLocationDocs") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>

                                <!-- IP Family -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.ipFamily"
                                        :label="$t('Ip Family')"
                                        :options="[
                                            { value: null, label: $t('auto-select') },
                                            { value: 'ipv4', label: 'IPv4' },
                                            { value: 'ipv6', label: 'IPv6' },
                                        ]"
                                    />
                                    <div class="form-text">
                                        {{ $t("GlobalpingIpFamilyInfo") }}
                                    </div>
                                </div>

                                <div v-if="monitor.subtype === 'http' || monitor.subtype === 'dns'" class="my-3">
                                    <AppInput
                                        v-model="monitor.dns_resolve_server"
                                        type="text"
                                        :label="$t('Resolver Server')"
                                    />
                                    <div class="form-text">
                                        {{ $t("GlobalpingResolverInfo") }}
                                    </div>
                                </div>

                                <!-- DNS -->
                                <template v-if="monitor.subtype === 'dns'">
                                    <!-- Port -->
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.port"
                                            type="number"
                                            :label="$t('Port')"
                                            required
                                            min="0"
                                            max="65535"
                                            step="1"
                                        />
                                        <div class="form-text">
                                            {{ $t("dnsPortDescription") }}
                                        </div>
                                    </div>

                                    <div class="my-3">
                                        <AppCombobox
                                            v-model="monitor.dns_resolve_type"
                                            :label="$t('Resource Record Type')"
                                            :options="globalpingdnsresolvetypeoptions"
                                            :placeholder="$t('Pick a RR-Type...')"
                                            data-testid="resolve-type-select"
                                        />

                                        <div class="form-text">
                                            {{ $t("rrtypeDescription") }}
                                        </div>
                                    </div>

                                    <div class="my-3">
                                        <AppInput v-model="monitor.keyword" type="text" :label="$t('RecordMatch')" />
                                        <div class="form-text">
                                            {{ $t("RegexMatch") }}
                                        </div>
                                    </div>
                                </template>

                                <!-- Protocol -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.protocol"
                                        :label="$t('Protocol')"
                                        required
                                        :options="
                                            monitor.subtype === 'ping'
                                                ? [
                                                    { value: 'ICMP', label: 'ICMP' },
                                                    { value: 'TCP', label: 'TCP' },
                                                ]
                                                : monitor.subtype === 'http'
                                                    ? [
                                                        { value: null, label: $t('auto-select') },
                                                        { value: 'HTTP2', label: 'HTTP2' },
                                                    ]
                                                    : monitor.subtype === 'dns'
                                                        ? [
                                                            { value: 'UDP', label: 'UDP' },
                                                            { value: 'TCP', label: 'TCP' },
                                                        ]
                                                        : []
                                        "
                                    />
                                </div>
                            </template>

                            <!-- Port -->
                            <!-- For TCP Port / Steam / MQTT / Radius Type / SNMP / SIP Options / NTP -->
                            <div
                                v-if="
                                    monitor.type === 'port' ||
                                    monitor.type === 'steam' ||
                                    monitor.type === 'gamedig' ||
                                    monitor.type === 'mqtt' ||
                                    monitor.type === 'radius' ||
                                    monitor.type === 'smtp' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'sip-options' ||
                                    monitor.type === 'sftp' ||
                                    monitor.type === 'ntp' ||
                                    (monitor.type === 'globalping' &&
                                        monitor.subtype === 'ping' &&
                                        monitor.protocol === 'TCP')
                                "
                                class="my-3"
                            >
                                <AppInput
                                    v-model="monitor.port"
                                    type="number"
                                    :label="$t('Port')"
                                    required
                                    min="0"
                                    max="65535"
                                    step="1"
                                />
                            </div>

                            <!-- Gamedig Token -->
                            <div v-if="monitor.type === 'gamedig'" class="my-3">
                                <AppInput
                                    v-model="monitor.gamedigToken"
                                    type="password"
                                    :label="$t('gamedigToken')"
                                    :placeholder="$t('gamedigToken')"
                                />
                                <div class="form-text">
                                    {{ $t("gamedigTokenDescription") }}
                                </div>
                            </div>

                            <!-- SNMP Monitor Type -->
                            <div v-if="monitor.type === 'snmp'" class="my-3">
                                <label for="snmp_community_string" class="form-label">
                                    {{ $t("Community String") }}
                                </label>
                                <!-- TODO: Rename monitor.radiusPassword to monitor.password for general use -->
                                <HiddenInput
                                    id="snmp_community_string"
                                    v-model="monitor.radiusPassword"
                                    autocomplete="false"
                                    required="true"
                                    placeholder="public"
                                ></HiddenInput>

                                <div class="form-text">{{ $t("snmpCommunityStringHelptext") }}</div>
                            </div>

                            <div v-if="monitor.type === 'snmp'" class="my-3">
                                <AppInput
                                    v-model="monitor.snmpOid"
                                    :title="
                                        $t('Please enter a valid OID.') +
                                        ' ' +
                                        $t('Example:', ['1.3.6.1.4.1.9.6.1.101'])
                                    "
                                    type="text"
                                    :label="$t('OID (Object Identifier)')"
                                    placeholder="1.3.6.1.4.1.9.6.1.101"
                                    required
                                />
                                <div class="form-text">{{ $t("snmpOIDHelptext") }}</div>
                            </div>

                            <div v-if="monitor.type === 'snmp'" class="my-3">
                                <AppSelect
                                    v-model="monitor.snmpVersion"
                                    :label="$t('SNMP Version')"
                                    :options="[
                                        { value: '1', label: 'SNMPv1' },
                                        { value: '2c', label: 'SNMPv2c' },
                                        { value: '3', label: 'SNMPv3' },
                                    ]"
                                />
                            </div>
                            <div v-if="monitor.type === 'snmp' && monitor.snmpVersion === '3'" class="my-3">
                                <AppInput
                                    v-model="monitor.snmpV3Username"
                                    type="text"
                                    :label="$t('snmpV3Username')"
                                    placeholder="SNMPv3 username"
                                    required
                                />
                            </div>

                            <div v-if="monitor.type === 'smtp'" class="my-3">
                                <AppSelect
                                    v-model="monitor.smtpSecurity"
                                    :label="$t('SMTP Security')"
                                    :options="[
                                        { value: 'secure', label: 'SMTPS' },
                                        { value: 'nostarttls', label: $t('Ignore STARTTLS') },
                                        { value: 'starttls', label: $t('Use STARTTLS') },
                                    ]"
                                />
                                <div class="form-text">
                                    {{ $t("smtpHelpText") }}
                                </div>
                            </div>

                            <div v-if="monitor.type === 'port'" class="my-3">
                                <AppSelect
                                    v-model="monitor.smtpSecurity"
                                    :label="$t('SSL/TLS')"
                                    :options="[
                                        { value: 'nostarttls', label: $t('None') },
                                        { value: 'secure', label: 'SSL' },
                                        { value: 'starttls', label: 'STARTTLS' },
                                    ]"
                                />
                            </div>

                            <!-- SFTP Monitor Fields -->
                            <template v-if="monitor.type === 'sftp'">
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.sshUsername"
                                        type="text"
                                        :label="$t('Username')"
                                        required
                                        autocomplete="username"
                                    />
                                </div>

                                <!-- Auth Method -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.sshAuthMethod"
                                        :label="$t('Authentication Method')"
                                        :options="[
                                            { value: 'password', label: $t('Password') },
                                            { value: 'privateKey', label: $t('SSH Private Key') },
                                        ]"
                                    />
                                </div>

                                <!-- Password auth -->
                                <div v-if="monitor.sshAuthMethod !== 'privateKey'" class="my-3">
                                    <label for="ssh_password" class="form-label">{{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="ssh_password"
                                        v-model="monitor.sshPassword"
                                        autocomplete="current-password"
                                        required="true"
                                    ></HiddenInput>
                                </div>

                                <!-- SSH Key auth -->
                                <template v-if="monitor.sshAuthMethod === 'privateKey'">
                                    <div class="my-3">
                                        <AppTextarea
                                            id="ssh_private_key"
                                            v-model="monitor.sshPrivateKey"
                                            :label="$t('SSH Private Key')"
                                            rows="6"
                                            :placeholder="$t('sshPrivateKeyPlaceholder')"
                                            required
                                            autocomplete="off"
                                            :help="$t('sshPrivateKeyHelpText')"
                                        />
                                    </div>
                                    <div class="my-3">
                                        <label for="ssh_passphrase" class="form-label">
                                            {{ $t("Passphrase") }}
                                            <span class="text-muted small">({{ $t("optional") }})</span>
                                        </label>
                                        <HiddenInput
                                            id="ssh_passphrase"
                                            v-model="monitor.sshPassphrase"
                                            autocomplete="off"
                                        ></HiddenInput>
                                        <div class="form-text">{{ $t("sshPassphraseHelpText") }}</div>
                                    </div>
                                </template>

                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.sftpPath"
                                        type="text"
                                        :label="$t('SFTP Path to Check')"
                                        placeholder="/path/to/check (optional)"
                                    />
                                    <div class="form-text">{{ $t("sftpPathHelpText") }}</div>
                                </div>
                            </template>

                            <!-- Expected TLS Alert (for TCP monitor mTLS verification) -->
                            <template v-if="monitor.type === 'port'">
                                <div class="my-3">
                                    <!-- TLS alert names are from RFC 8446 spec and should NOT be translated -->
                                    <AppSelect
                                        v-model="monitor.expectedTlsAlert"
                                        :label="$t('Expected TLS Alert')"
                                        :options="[
                                            { value: 'none', label: $t('None (Successful Connection)') },
                                            { group: $t('TLS Alerts'), options: [
                                                { value: 'certificate_required', label: 'certificate_required (116)' },
                                                { value: 'bad_certificate', label: 'bad_certificate (42)' },
                                                { value: 'certificate_unknown', label: 'certificate_unknown (46)' },
                                                { value: 'unknown_ca', label: 'unknown_ca (48)' },
                                                { value: 'access_denied', label: 'access_denied (49)' },
                                                { value: 'handshake_failure', label: 'handshake_failure (40)' },
                                                { value: 'certificate_expired', label: 'certificate_expired (45)' },
                                                { value: 'certificate_revoked', label: 'certificate_revoked (44)' },
                                            ] },
                                        ]"
                                    />
                                    <i18n-t tag="div" class="form-text" keypath="expectedTlsAlertDescription">
                                        <template #code>
                                            <code>certificate_required</code>
                                        </template>
                                        <template #link>
                                            <a
                                                href="https://www.rfc-editor.org/rfc/rfc8446#section-6.2"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("TLS Alert Spec") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- NTP Configuration -->
                            <template v-if="monitor.type === 'ntp'">
                                <h4 class="mt-4">{{ $t("ntpThresholdsTitle") }}</h4>

                                <div class="my-3">
                                    <AppInput
                                        v-model.number="monitor.ntpStratumThreshold"
                                        type="number"
                                        :label="$t('ntpStratumThreshold')"
                                        min="1"
                                        max="15"
                                        placeholder="5"
                                    />
                                    <div class="form-text">
                                        {{ $t("ntpStratumThresholdHelp") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-model.number="monitor.ntpTimeOffsetThreshold"
                                        type="number"
                                        :label="$t('ntpOffsetThreshold')"
                                        min="1"
                                        placeholder="1000"
                                    />
                                    <div class="form-text">
                                        {{ $t("ntpOffsetThresholdHelp") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-model.number="monitor.ntpRootDispersionThreshold"
                                        type="number"
                                        :label="$t('ntpDispersionThreshold')"
                                        min="1"
                                        placeholder="500"
                                    />
                                    <div class="form-text">
                                        {{ $t("ntpDispersionThresholdHelp") }}
                                    </div>
                                </div>
                            </template>

                            <!-- Json Query -->
                            <!-- For Json Query / SNMP -->
                            <div v-if="monitor.type === 'json-query' || monitor.type === 'snmp'" class="my-3">
                                <div class="my-2">
                                    <label for="jsonPath" class="form-label mb-0">
                                        {{ $t("Json Query Expression") }}
                                    </label>
                                    <i18n-t tag="div" class="form-text mb-2" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("playground") }}
                                        </a>
                                    </i18n-t>
                                    <AppInput
                                        v-model="monitor.jsonPath"
                                        type="text"
                                        placeholder="$"
                                        required
                                    />
                                </div>

                                <div class="d-flex align-items-start">
                                    <div class="me-2">
                                        <AppSelect
                                            v-model="monitor.jsonPathOperator"
                                            :label="$t('Condition')"
                                            required
                                            :options="[
                                                { value: '>', label: '>' },
                                                { value: '>=', label: '>=' },
                                                { value: '<', label: '<' },
                                                { value: '<=', label: '<=' },
                                                { value: '!=', label: '!=' },
                                                { value: '==', label: '==' },
                                                { value: 'contains', label: 'contains' },
                                            ]"
                                        />
                                    </div>
                                    <div class="flex-grow-1">
                                        <AppInput
                                            v-if="
                                                monitor.jsonPathOperator !== 'contains' &&
                                                monitor.jsonPathOperator !== '==' &&
                                                monitor.jsonPathOperator !== '!='
                                            "
                                            v-model="monitor.expectedValue"
                                            type="number"
                                            :label="$t('Expected Value')"
                                            required
                                            step=".01"
                                        />
                                        <AppInput
                                            v-else
                                            v-model="monitor.expectedValue"
                                            type="text"
                                            :label="$t('Expected Value')"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            <!-- DNS Resolver Server -->
                            <!-- For DNS Type -->
                            <template v-if="monitor.type === 'dns'">
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.dns_resolve_server"
                                        type="text"
                                        :label="$t('Resolver Server(s)')"
                                        required
                                    />
                                    <div class="form-text">
                                        {{ $t("resolverserverDescription") }}
                                    </div>
                                </div>

                                <!-- Port -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.port"
                                        type="number"
                                        :label="$t('Port')"
                                        required
                                        min="0"
                                        max="65535"
                                        step="1"
                                    />
                                    <div class="form-text">
                                        {{ $t("dnsPortDescription") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.dns_resolve_type"
                                        :label="$t('Resource Record Type')"
                                        :options="dnsresolvetypeOptions"
                                        :placeholder="$t('Pick a RR-Type...')"
                                        data-testid="resolve-type-select"
                                    />

                                    <div class="form-text">
                                        {{ $t("rrtypeDescription") }}
                                    </div>
                                </div>
                            </template>

                            <!-- Docker Container Name / ID -->
                            <!-- For Docker Type -->
                            <div v-if="monitor.type === 'docker'" class="my-3">
                                <AppInput
                                    v-model="monitor.docker_container"
                                    type="text"
                                    :label="$t('Container Name / ID')"
                                    required
                                />
                            </div>

                            <!-- Docker Host -->
                            <!-- For Docker Type -->
                            <div v-if="monitor.type === 'docker'" class="my-3">
                                <div class="mb-3">
                                    <label for="docker-host" class="form-label">{{ $t("Docker Host") }}</label>
                                    <ActionSelect
                                        id="docker-host"
                                        v-model="monitor.docker_host"
                                        :action-aria-label="$t('openModalTo', $t('Setup Docker Host'))"
                                        :options="dockerHostOptionsList"
                                        :disabled="$root.dockerHostList == null || $root.dockerHostList.length === 0"
                                        :icon="'plus'"
                                        :action="() => $refs.dockerHostDialog.show()"
                                        :required="true"
                                    />
                                </div>
                            </div>

                            <!-- MQTT -->
                            <!-- For MQTT Type -->
                            <template v-if="monitor.type === 'mqtt'">
                                <div class="my-3">
                                    <AppInput v-model="monitor.mqttUsername" type="text" :label="'MQTT ' + $t('Username')" />
                                </div>

                                <div class="my-3">
                                    <label for="mqttPassword" class="form-label">MQTT {{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="mqttPassword"
                                        v-model="monitor.mqttPassword"
                                        autocomplete="new-password"
                                    />
                                </div>

                                <div class="my-3">
                                    <AppInput v-model="monitor.mqttTopic" type="text" :label="'MQTT ' + $t('Topic')" required />
                                    <div class="form-text">
                                        {{ $t("topicExplanation") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-if="/(mqtts?|wss?):\/\/.+/.test(monitor.hostname)"
                                        v-model="monitor.mqttWebsocketPath"
                                        type="text"
                                        :label="$t('mqttWebSocketPath')"
                                    />
                                    <AppInput v-else type="text" :label="$t('mqttWebSocketPath')" disabled />
                                    <div class="form-text">
                                        {{ $t("mqttWebsocketPathExplanation") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.mqttCheckType"
                                        :label="'MQTT ' + $t('Check Type')"
                                        required
                                        :options="[
                                            { value: 'keyword', label: $t('Keyword') },
                                            { value: 'json-query', label: $t('Json Query') },
                                        ]"
                                    />
                                </div>

                                <div v-if="monitor.mqttCheckType === 'keyword'" class="my-3">
                                    <AppInput
                                        v-model="monitor.mqttSuccessMessage"
                                        type="text"
                                        :label="'MQTT ' + $t('successKeyword')"
                                    />
                                    <div class="form-text">
                                        {{ $t("successKeywordExplanation") }}
                                    </div>
                                </div>

                                <!-- Json Query -->
                                <div v-if="monitor.mqttCheckType === 'json-query'" class="my-3">
                                    <AppInput v-model="monitor.jsonPath" type="text" :label="$t('Json Query')" required />

                                    <i18n-t tag="div" class="form-text" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("here") }}
                                        </a>
                                    </i18n-t>
                                    <br />

                                    <AppInput v-model="monitor.expectedValue" type="text" :label="$t('Expected Value')" required />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'radius'">
                                <div class="my-3">
                                    <AppInput v-model="monitor.radiusUsername" type="text" :label="'Radius ' + $t('Username')" required />
                                </div>

                                <div class="my-3">
                                    <label for="radius_password" class="form-label">Radius {{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="radius_password"
                                        v-model="monitor.radiusPassword"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                </div>

                                <div class="my-3">
                                    <label for="radius_secret" class="form-label">{{ $t("RadiusSecret") }}</label>
                                    <HiddenInput
                                        id="radius_secret"
                                        v-model="monitor.radiusSecret"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                    <div class="form-text">{{ $t("RadiusSecretDescription") }}</div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.radiusCalledStationId"
                                        type="text"
                                        :label="$t('RadiusCalledStationId')"
                                        required
                                    />
                                    <div class="form-text">{{ $t("RadiusCalledStationIdDescription") }}</div>
                                </div>

                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.radiusCallingStationId"
                                        type="text"
                                        :label="$t('RadiusCallingStationId')"
                                        required
                                    />
                                    <div class="form-text">{{ $t("RadiusCallingStationIdDescription") }}</div>
                                </div>
                            </template>

                            <!-- SQL Server / PostgreSQL / MySQL / Oracle / Redis / MongoDB -->
                            <template
                                v-if="
                                    monitor.type === 'sqlserver' ||
                                    monitor.type === 'postgres' ||
                                    monitor.type === 'mysql' ||
                                    monitor.type === 'oracledb' ||
                                    monitor.type === 'redis' ||
                                    monitor.type === 'mongodb'
                                "
                            >
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.databaseConnectionString"
                                        type="text"
                                        :label="$t('Connection String')"
                                        required
                                    />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'oracledb'">
                                <div class="my-3">
                                    <AppInput v-model="monitor.basic_auth_user" type="text" :label="$t('Username')" required />
                                </div>

                                <div class="my-3">
                                    <label for="oracledb-pass" class="form-label">{{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="oracledb-pass"
                                        v-model="monitor.basic_auth_pass"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'system-service'">
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.system_service_name"
                                        type="text"
                                        :label="$t('systemServiceName')"
                                        required
                                        :placeholder="$root.info.runtime.platform === 'win32' ? 'Dnscache' : 'nginx'"
                                    />

                                    <div class="form-text">
                                        <template v-if="$root.info.runtime.platform === 'linux'">
                                            {{
                                                $t("systemServiceDescriptionLinux", {
                                                    service_name: monitor.system_service_name || "nginx",
                                                })
                                            }}
                                        </template>
                                        <template v-else-if="$root.info.runtime.platform === 'win32'">
                                            {{
                                                $t("systemServiceDescriptionWindows", {
                                                    service_name: monitor.system_service_name || "Dnscache",
                                                })
                                            }}
                                        </template>
                                        <template v-else>
                                            {{
                                                $t("systemServiceDescription", {
                                                    service_name: monitor.system_service_name || "nginx",
                                                })
                                            }}
                                        </template>

                                        <template
                                            v-if="
                                                !monitor.system_service_name ||
                                                /^[a-zA-Z0-9_\-\.\@\ ]+$/.test(monitor.system_service_name)
                                            "
                                        >
                                            <div v-if="$root.info.runtime.platform === 'linux'" class="mt-2">
                                                <div>
                                                    <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                        <template #command>
                                                            <code>
                                                                systemctl is-active
                                                                {{ monitor.system_service_name || "nginx" }}
                                                            </code>
                                                        </template>
                                                    </i18n-t>
                                                </div>
                                                <div class="text-secondary small">
                                                    {{ $t("systemServiceExpectedOutput", ["active"]) }}
                                                </div>
                                            </div>
                                            <div v-else-if="$root.info.runtime.platform === 'win32'" class="mt-2">
                                                <div>
                                                    <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                        <template #command>
                                                            <code>
                                                                (Get-Service -Name '{{
                                                                    (
                                                                        monitor.system_service_name || "Dnscache"
                                                                    ).replaceAll("'", "''")
                                                                }}').Status
                                                            </code>
                                                        </template>
                                                    </i18n-t>
                                                </div>
                                                <div class="text-secondary small">
                                                    {{ $t("systemServiceExpectedOutput", ["Running"]) }}
                                                </div>
                                            </div>
                                        </template>
                                    </div>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'pm2'">
                                <div class="my-3">
                                    <div class="d-flex justify-content-between align-items-center">
                                        <label for="pm2-process-name" class="form-label mb-0">
                                            {{ $t("PM2 Process") }}
                                        </label>
                                        <AppButton
                                            variant="secondary"
                                            size="sm"
                                            :disabled="pm2ProcessLoading"
                                            @click="loadPM2ProcessList"
                                        >
                                            {{ pm2ProcessLoading ? $t("Loading...") : $t("Refresh") }}
                                        </AppButton>
                                    </div>
                                    <!-- Save the PM2 name because PM2 can reassign numeric IDs after delete/recreate. -->
                                    <AppSelect
                                        v-if="pm2ProcessOptions.length > 0"
                                        v-model="monitor.system_service_name"
                                        class="mt-2"
                                        required
                                        :placeholder="$t('Select PM2 process')"
                                        :options="
                                            pm2ProcessOptions.map((item) => ({
                                                value: item.name,
                                                label: `${item.name} (#${item.id}) - ${item.status}`,
                                            }))
                                        "
                                    />
                                    <AppInput
                                        v-else
                                        v-model="monitor.system_service_name"
                                        type="text"
                                        class="mt-2"
                                        placeholder="api"
                                        required
                                    />
                                    <div v-if="pm2ProcessError" class="text-danger small mt-2">
                                        {{ pm2ProcessError }}
                                    </div>

                                    <div class="form-text">
                                        {{
                                            $t("pm2Description", {
                                                service_name: monitor.system_service_name || "api",
                                            })
                                        }}
                                        <div class="mt-2">
                                            <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                <template #command>
                                                    <code>pm2 jlist</code>
                                                </template>
                                            </i18n-t>
                                        </div>
                                        <div class="text-secondary small">
                                            {{ $t("pm2ExpectedStates") }}
                                        </div>
                                    </div>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'mysql'">
                                <div class="my-3">
                                    <label for="mysql-password" class="form-label">{{ $t("Password") }}</label>
                                    <!-- TODO: Rename monitor.radiusPassword to monitor.password for general use -->
                                    <HiddenInput
                                        id="mysql-password"
                                        v-model="monitor.radiusPassword"
                                        autocomplete="false"
                                    ></HiddenInput>
                                </div>
                            </template>

                            <!-- SQL Server / PostgreSQL / MySQL / Oracle -->
                            <template
                                v-if="
                                    monitor.type === 'sqlserver' ||
                                    monitor.type === 'postgres' ||
                                    monitor.type === 'mysql' ||
                                    monitor.type === 'oracledb'
                                "
                            >
                                <div class="my-3">
                                    <AppTextarea
                                        id="sqlQuery"
                                        v-model="monitor.databaseQuery"
                                        :label="$t('Query')"
                                        :placeholder="
                                            $t('Example:', [
                                                monitor.type === 'oracledb' ? 'SELECT 1 FROM DUAL' : 'SELECT 1',
                                            ])
                                        "
                                    />
                                </div>
                            </template>

                            <!-- MongoDB -->
                            <template v-if="monitor.type === 'mongodb'">
                                <div class="my-3">
                                    <AppTextarea
                                        id="mongodbCommand"
                                        v-model="monitor.databaseQuery"
                                        :label="$t('Command')"
                                        :placeholder="$t('Example:', ['{ &quot;ping&quot;: 1 }'])"
                                    />
                                    <i18n-t tag="div" class="form-text" keypath="mongodbCommandDescription">
                                        <template #documentation>
                                            <a
                                                href="https://www.mongodb.com/docs/manual/reference/command/"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("documentationOf", ["MongoDB"]) }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                                <div class="my-3">
                                    <AppInput v-model="monitor.jsonPath" type="text" :label="$t('Json Query')" />

                                    <i18n-t tag="div" class="form-text" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("here") }}
                                        </a>
                                    </i18n-t>
                                </div>
                                <div class="my-3">
                                    <AppInput v-model="monitor.expectedValue" type="text" :label="$t('Expected Value')" />
                                </div>
                            </template>

                            <!-- Conditions -->
                            <EditMonitorConditions
                                v-if="supportsConditions && conditionVariables.length > 0"
                                v-model="monitor.conditions"
                                :condition-variables="conditionVariables"
                                class="my-3"
                            />

                            <div v-if="isHttp" class="my-3">
                                <AppCheckbox v-model="monitor.options.trace">{{ $t("monitorTrace") }}</AppCheckbox>
                                <div class="form-text">{{ $t("monitorTraceHelp") }}</div>
                                <AppCheckbox v-model="monitor.options.regions" class="mt-3">
                                    {{ $t("monitorRegions") }}
                                </AppCheckbox>
                                <div class="form-text">{{ $t("monitorRegionsHelp") }}</div>
                            </div>
                    </FormSection>

                    <FormSection :title="$t('How often to check')" :help="$t('howOftenHelp')">
                            <!-- Interval -->
                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.interval"
                                    type="number"
                                    :label="`${$t('Heartbeat Interval')} (${$t('checkEverySecond', [monitor.interval])})`"
                                    required
                                    :min="minInterval"
                                    step="1"
                                    @focus="lowIntervalConfirmation.editedValue = true"
                                    @blur="finishUpdateInterval"
                                />
                                <div class="ui-monitor-form__presets" role="group" :aria-label="$t('Heartbeat Interval')">
                                    <button
                                        v-for="preset in intervalPresets"
                                        :key="preset.seconds"
                                        type="button"
                                        class="ui-monitor-form__preset"
                                        :class="{ 'ui-monitor-form__preset--active': Number(monitor.interval) === preset.seconds }"
                                        @click="monitor.interval = preset.seconds"
                                    >
                                        {{ preset.label }}
                                    </button>
                                </div>

                                <div class="form-text">
                                    {{ monitor.humanReadableInterval }}
                                </div>

                                <div v-if="monitor.interval < 20" class="form-text">
                                    {{ $t("minimumIntervalWarning") }}
                                </div>
                            </div>

                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.maxretries"
                                    type="number"
                                    :label="$t('Retries')"
                                    required
                                    min="0"
                                    step="1"
                                />
                                <div class="form-text">
                                    {{ $t("retriesDescription") }}
                                </div>
                            </div>

                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.recoveryThreshold"
                                    type="number"
                                    :label="$t('recoveryThreshold')"
                                    :help="$t('recoveryThresholdHelp')"
                                    required
                                    min="1"
                                    max="20"
                                    step="1"
                                />
                            </div>

                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.slowThreshold"
                                    type="number"
                                    :label="$t('slowThreshold')"
                                    :help="slowHelp"
                                    min="0"
                                    max="600000"
                                    step="1"
                                />
                            </div>

                            <div v-if="monitor.maxretries" class="my-3">
                                <AppInput
                                    v-model="monitor.retryInterval"
                                    type="number"
                                    :label="`${$t('Heartbeat Retry Interval')} (${$t('retryCheckEverySecond', [monitor.retryInterval])})`"
                                    required
                                    :min="minInterval"
                                    step="1"
                                    @focus="lowIntervalConfirmation.editedValue = true"
                                />
                                <div v-if="monitor.retryInterval < 20" class="form-text">
                                    {{ $t("minimumIntervalWarning") }}
                                </div>
                            </div>

                    </FormSection>

                    <FormSection :title="$t('Who to notify')" :help="$t('whoToNotifyHelp')">
                            <div class="my-3">
                                <span class="form-label">{{ $t("alertSeverity") }}</span>
                                <SegmentedControl
                                    v-model="monitor.severity"
                                    :label="$t('alertSeverity')"
                                    :options="[
                                        { value: 'critical', label: $t('severityCritical') },
                                        { value: 'normal', label: $t('severityNormal') },
                                        { value: 'low', label: $t('severityLow') },
                                    ]"
                                />
                                <div class="form-text">
                                    {{ $t("alertSeverityHelp") }}
                                </div>
                            </div>

                            <div v-if="escalationPolicies.length > 0" class="my-3">
                                <AppSelect
                                    v-model="monitor.escalationPolicyId"
                                    :label="$t('Escalation policy')"
                                    :options="escalationOptions"
                                />
                                <div class="form-text">
                                    {{ $t("escalationPolicyHelp") }}
                                </div>
                            </div>

                            <div class="my-3">
                                <AppTextarea
                                    v-model="monitor.runbook"
                                    :label="$t('Runbook')"
                                    :help="$t('runbookHelp')"
                                    maxlength="10000"
                                />
                            </div>

                            <p v-if="$root.notificationList.length === 0">
                                {{ $t("Not available, please setup.") }}
                            </p>

                            <div v-for="notification in $root.notificationList" :key="notification.id" class="ui-monitor-form__switch-row my-3">
                                <AppSwitch v-model="monitor.notificationIDList[notification.id]">
                                    {{ notification.name }}
                                </AppSwitch>

                                <a
                                    href="#"
                                    class="ui-monitor-form__inline-link"
                                    @click.prevent="$refs.notificationDialog.show(notification.id)"
                                >
                                    {{ $t("Edit") }}
                                </a>

                                <AppBadge v-if="notification.isDefault == true" variant="accent">
                                    {{ $t("Default") }}
                                </AppBadge>
                            </div>

                            <AppButton variant="primary" class="me-2" @click="$refs.notificationDialog.show()">
                                {{ $t("Setup Notification") }}
                            </AppButton>

                    </FormSection>

                    <FormSection
                        v-model:open="advancedOpen"
                        collapsible
                        :title="$t('Advanced')"
                        :help="$t('advancedHelp')"
                    >
                            <!-- Retry only on status code failure: JSON Query only -->
                            <div v-if="monitor.type === 'json-query' && monitor.maxretries > 0" class="my-3">
                                <AppCheckbox v-model="monitor.retryOnlyOnStatusCodeFailure">
                                    {{ $t("Only retry if status code check fails") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("retryOnlyOnStatusCodeFailureDescription") }}
                                </div>
                            </div>

                            <!-- Timeout: HTTP / JSON query / Keyword / Ping / RabbitMQ / SNMP / Websocket Upgrade only -->
                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'ping' ||
                                    monitor.type === 'rabbitmq' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'websocket-upgrade' ||
                                    monitor.type === 'kafka-producer'
                                "
                                class="my-3"
                            >
                                <AppInput
                                    v-model="monitor.timeout"
                                    type="number"
                                    :min="timeoutMin"
                                    :max="timeoutMax"
                                    :step="timeoutStep"
                                    required
                                    :label="
                                        (monitor.type === 'ping'
                                            ? $t('pingGlobalTimeoutLabel')
                                            : monitor.type === 'kafka-producer'
                                                ? $t('Connection Timeout')
                                                : $t('Request Timeout')) +
                                        (monitor.type !== 'ping'
                                            ? ' (' + $t('timeoutAfter', [monitor.timeout || clampTimeout(monitor.interval)]) + ')'
                                            : '')
                                    "
                                />
                                <div v-if="monitor.type === 'ping'" class="form-text">
                                    {{ $t("pingGlobalTimeoutDescription") }}
                                </div>
                            </div>

                            <div class="my-3">
                                <AppInput
                                    v-model="monitor.resendInterval"
                                    type="number"
                                    required
                                    min="0"
                                    step="1"
                                    :label="
                                        $t('Resend Notification if Down X times consecutively') + ' (' +
                                        (monitor.resendInterval > 0
                                            ? $t('resendEveryXTimes', [monitor.resendInterval])
                                            : $t('resendDisabled')) + ')'
                                    "
                                />
                            </div>


                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    (monitor.type === 'port' &&
                                        ['starttls', 'secure'].includes(monitor.smtpSecurity)) ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="my-3"
                                :title="monitor.ignoreTls ? $t('ignoredTLSError') : ''"
                            >
                                <AppCheckbox v-model="monitor.expiryNotification" :disabled="monitor.ignoreTls">
                                    {{ $t("Certificate Expiry Notification") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("certificateExpiryNotificationHelp") }}
                                </div>
                            </div>

                            <!-- Screenshot Delay - Real Browser only -->
                            <div v-if="monitor.type === 'real-browser'" class="my-3">
                                <AppInput
                                    v-model="monitor.screenshot_delay"
                                    type="number"
                                    :label="
                                        $t('Screenshot Delay', {
                                            milliseconds: $t('milliseconds', monitor.screenshot_delay),
                                        })
                                    "
                                    min="0"
                                    :max="Math.floor(monitor.interval * 1000 * 0.5)"
                                    step="100"
                                />
                                <div class="form-text">
                                    {{
                                        $t("screenshotDelayDescription", {
                                            maxValueMs: Math.floor(monitor.interval * 1000 * 0.5),
                                        })
                                    }}
                                </div>
                                <div v-if="monitor.screenshot_delay" class="form-text text-warning">
                                    {{ $t("screenshotDelayWarning") }}
                                </div>
                            </div>

                            <div v-if="showDomainExpiryNotification" class="my-3">
                                <AppCheckbox v-model="monitor.domainExpiryNotification">
                                    {{ $t("labelDomainNameExpiryNotification") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("domainExpiryNotificationHelp") }}
                                </div>
                                <div
                                    v-if="monitor.domainExpiryNotification && domainExpiryUnsupportedReason && hasMonitorTarget"
                                    class="form-text"
                                >
                                    {{ domainExpiryUnsupportedReason }}
                                </div>
                            </div>
                            <div v-if="monitor.type === 'websocket-upgrade'" class="my-3">
                                <AppCheckbox v-model="monitor.wsIgnoreSecWebsocketAcceptHeader">
                                    <i18n-t tag="span" keypath="Ignore Sec-WebSocket-Accept header">
                                        <code>Sec-Websocket-Accept</code>
                                    </i18n-t>
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("ignoreSecWebsocketAcceptHeaderDescription") }}
                                </div>
                            </div>

                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'redis' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="my-3"
                            >
                                <AppCheckbox v-model="monitor.ignoreTls">
                                    {{ monitor.type === "redis" ? $t("ignoreTLSErrorGeneral") : $t("ignoreTLSError") }}
                                </AppCheckbox>
                            </div>

                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="my-3"
                            >
                                <AppCheckbox v-model="monitor.cacheBust">
                                    <i18n-t tag="span" keypath="cacheBusterParam">
                                        <code>statusboard_cachebuster</code>
                                    </i18n-t>
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("cacheBusterParamDescription") }}
                                </div>
                            </div>

                            <div class="my-3">
                                <AppCheckbox v-model="monitor.upsideDown">
                                    {{ $t("Upside Down Mode") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("upsideDownModeDescription") }}
                                </div>
                            </div>

                            <div v-if="monitor.type === 'gamedig'" class="my-3">
                                <AppCheckbox
                                    :model-value="!monitor.gamedigGivenPortOnly"
                                    @update:model-value="monitor.gamedigGivenPortOnly = !$event"
                                >
                                    {{ $t("gamedigGuessPort") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("gamedigGuessPortDescription") }}
                                </div>
                            </div>

                            <!-- Max Packets / Count -->
                            <div
                                v-if="
                                    monitor.type === 'ping' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'ping')
                                "
                                class="my-3"
                            >
                                <AppInput
                                    v-model="monitor.ping_count"
                                    type="number"
                                    :label="$t('pingCountLabel')"
                                    required
                                    min="1"
                                    max="100"
                                    step="1"
                                />
                                <div class="form-text">
                                    {{ $t("pingCountDescription") }}
                                </div>
                            </div>

                            <!-- Numeric Output -->
                            <div v-if="monitor.type === 'ping'" class="my-3">
                                <AppCheckbox v-model="monitor.ping_numeric">
                                    {{ $t("pingNumericLabel") }}
                                </AppCheckbox>
                                <div class="form-text">
                                    {{ $t("pingNumericDescription") }}
                                </div>
                            </div>

                            <!-- Packet size -->
                            <div v-if="monitor.type === 'ping'" class="my-3">
                                <AppInput
                                    v-model="monitor.packetSize"
                                    type="number"
                                    :label="$t('Packet Size')"
                                    required
                                    min="1"
                                    :max="65500"
                                    step="1"
                                />
                                <div
                                    v-if="$root.info.runtime.platform === 'linux' && monitor.packetSize < 16"
                                    class="form-text text-warning"
                                >
                                    {{ $t("pingPacketSizeWarning") }}
                                </div>
                            </div>

                            <!-- per-request timeout -->
                            <div v-if="monitor.type === 'ping'" class="my-3">
                                <AppInput
                                    v-model="monitor.ping_per_request_timeout"
                                    type="number"
                                    :label="$t('pingPerRequestTimeoutLabel')"
                                    required
                                    min="0"
                                    :max="pingPerRequestTimeoutMax"
                                    step="1"
                                />
                                <div class="form-text">
                                    {{ $t("pingPerRequestTimeoutDescription") }}
                                </div>
                            </div>

                            <!-- Websocket Upgrade only -->
                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.accepted_statuscodes"
                                        multiple
                                        :label="$t('Accepted Status Codes')"
                                        :options="acceptedWebsocketCodeOptions"
                                        :placeholder="$t('Pick Accepted Status Codes...')"
                                        @tag="addAcceptedStatusCode"
                                    />

                                    <div class="form-text">
                                        {{ $t("acceptedStatusCodesDescription") }}
                                    </div>
                                    <i18n-t tag="div" class="form-text" keypath="wsCodeDescription">
                                        <template #rfc6455>
                                            <a
                                                href="https://datatracker.ietf.org/doc/html/rfc6455#section-7.4"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                RFC 6455
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- HTTP / Keyword only -->
                            <template
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'grpc-keyword'
                                "
                            >
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.maxredirects"
                                        type="number"
                                        :label="$t('Max. Redirects')"
                                        required
                                        min="0"
                                        step="1"
                                    />
                                    <div class="form-text">
                                        {{ $t("maxRedirectDescription") }}
                                    </div>
                                </div>

                                <div
                                    v-if="
                                        monitor.type === 'http' ||
                                        monitor.type === 'keyword' ||
                                        monitor.type === 'json-query'
                                    "
                                    class="my-3"
                                >
                                    <AppCheckbox v-model="monitor.saveErrorResponse">
                                        {{ $t("saveErrorResponseForNotifications") }}
                                    </AppCheckbox>
                                    <div class="form-text">
                                        <i18n-t keypath="saveResponseDescription" tag="div" class="form-text">
                                            <template #templateVariable>
                                                <code>heartbeatJSON.response</code>
                                            </template>
                                        </i18n-t>
                                    </div>
                                </div>

                                <div
                                    v-if="
                                        (monitor.type === 'http' ||
                                            monitor.type === 'keyword' ||
                                            monitor.type === 'json-query') &&
                                        monitor.saveErrorResponse
                                    "
                                    class="my-3"
                                >
                                    <AppCheckbox v-model="monitor.saveResponse">
                                        {{ $t("saveResponseForNotifications") }}
                                    </AppCheckbox>
                                    <div class="form-text">
                                        <i18n-t keypath="saveResponseDescription" tag="div" class="form-text">
                                            <template #templateVariable>
                                                <code>heartbeatJSON.response</code>
                                            </template>
                                        </i18n-t>
                                    </div>
                                </div>

                                <div
                                    v-if="
                                        (monitor.type === 'http' ||
                                            monitor.type === 'keyword' ||
                                            monitor.type === 'json-query') &&
                                        (monitor.saveResponse || monitor.saveErrorResponse)
                                    "
                                    class="my-3"
                                >
                                    <AppInput
                                        v-model="monitor.responseMaxLength"
                                        type="number"
                                        :label="$t('responseMaxLength')"
                                        required
                                        min="0"
                                        step="1"
                                    />
                                    <div class="form-text">
                                        {{ $t("responseMaxLengthDescription") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.accepted_statuscodes"
                                        multiple
                                        :label="$t('Accepted Status Codes')"
                                        :options="acceptedStatusCodeOptions"
                                        :placeholder="$t('Pick Accepted Status Codes...')"
                                        @tag="addAcceptedStatusCode"
                                    />

                                    <div class="form-text">
                                        {{ $t("acceptedStatusCodesDescription") }}
                                    </div>
                                </div>

                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.ipFamily"
                                        :label="$t('Ip Family')"
                                        :options="[
                                            { value: null, label: $t('auto-select') },
                                            { value: 'ipv4', label: 'IPv4' },
                                            { value: 'ipv6', label: 'IPv6' },
                                        ]"
                                    />
                                    <i18n-t
                                        v-if="monitor.ipFamily == null"
                                        keypath="ipFamilyDescriptionAutoSelect"
                                        tag="div"
                                        class="form-text"
                                    >
                                        <template #happyEyeballs>
                                            <a href="https://en.wikipedia.org/wiki/Happy_Eyeballs" target="_blank">
                                                {{ $t("Happy Eyeballs algorithm") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- Globalping Accepted Status Codes -->
                            <div v-if="monitor.type === 'globalping' && monitor.subtype === 'http'" class="my-3">
                                <AppCombobox
                                    v-model="monitor.accepted_statuscodes"
                                    multiple
                                    :label="$t('Accepted Status Codes')"
                                    :options="acceptedStatusCodeOptions"
                                    :placeholder="$t('Pick Accepted Status Codes...')"
                                    @tag="addAcceptedStatusCode"
                                />

                                <div class="form-text">
                                    {{ $t("acceptedStatusCodesDescription") }}
                                </div>
                            </div>

                            <!-- Parent Monitor -->
                            <div class="my-3">
                                <label for="monitorGroupSelector" class="form-label">{{ $t("Monitor Group") }}</label>
                                <ActionSelect
                                    id="monitorGroupSelector"
                                    v-model="monitor.parent"
                                    :action-aria-label="$t('openModalTo', ['setup a new monitor group'])"
                                    :options="parentMonitorOptionsList"
                                    :disabled="sortedGroupMonitorList.length === 0 && draftGroupName == null"
                                    :icon="'plus'"
                                    :action="() => $refs.createGroupDialog.show()"
                                />
                            </div>

                            <!-- Description -->
                            <div class="my-3">
                                <AppTextarea v-model="monitor.description" :rows="2" :label="$t('Description')" />
                                <div class="form-text">{{ $t("descriptionHelpText") }}</div>
                            </div>

                            <div class="my-3">
                                <tags-manager ref="tagsManager" :pre-selected-tags="monitor.tags"></tags-manager>
                            </div>
                            <!-- WebSocket Authentication -->
                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <h4 class="ui-monitor-form__subheading">{{ $t("Authentication") }}</h4>

                                <!-- Auth Method -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.authMethod"
                                        :label="$t('Method')"
                                        :options="[
                                            { value: null, label: $t('None') },
                                            { value: 'basic', label: $t('HTTP Basic Auth') },
                                            { value: 'bearer', label: $t('Bearer Token') },
                                            { value: 'oauth2-cc', label: $t('OAuth2: Client Credentials') },
                                            { value: 'mtls', label: 'mTLS' },
                                        ]"
                                    />
                                </div>

                                <template v-if="monitor.authMethod === 'basic'">
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.basic_auth_user"
                                            type="text"
                                            :label="$t('Username')"
                                            :placeholder="$t('Username')"
                                        />
                                    </div>
                                    <div class="my-3">
                                        <label for="ws-basicauth-pass" class="form-label">{{ $t("Password") }}</label>
                                        <HiddenInput
                                            id="ws-basicauth-pass"
                                            v-model="monitor.basic_auth_pass"
                                            autocomplete="new-password"
                                            :placeholder="$t('Password')"
                                        />
                                    </div>
                                </template>

                                <template v-else-if="monitor.authMethod === 'bearer'">
                                    <div class="my-3">
                                        <label for="ws-bearer-token" class="form-label">{{ $t("Token") }}</label>
                                        <HiddenInput
                                            id="ws-bearer-token"
                                            v-model="monitor.bearer_token"
                                            autocomplete="new-password"
                                            :placeholder="$t('Token')"
                                        />
                                    </div>
                                </template>

                                <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                    <div class="my-3">
                                        <AppSelect
                                            v-model="monitor.oauth_auth_method"
                                            :label="$t('Authentication Method')"
                                            :options="[
                                                { value: 'client_secret_basic', label: $t('Authorization Header') },
                                                { value: 'client_secret_post', label: $t('Form Data Body') },
                                            ]"
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.oauth_token_url"
                                            type="text"
                                            :label="$t('OAuth Token URL')"
                                            :placeholder="$t('OAuth Token URL')"
                                            required
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.oauth_client_id"
                                            type="text"
                                            :label="$t('Client ID')"
                                            :placeholder="$t('Client ID')"
                                            required
                                        />
                                    </div>
                                    <template
                                        v-if="
                                            monitor.oauth_auth_method === 'client_secret_post' ||
                                            monitor.oauth_auth_method === 'client_secret_basic'
                                        "
                                    >
                                        <div class="my-3">
                                            <label for="ws-oauth-client-secret" class="form-label">
                                                {{ $t("Client Secret") }}
                                            </label>
                                            <HiddenInput
                                                id="ws-oauth-client-secret"
                                                v-model="monitor.oauth_client_secret"
                                                :placeholder="$t('Client Secret')"
                                                :required="true"
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_scopes"
                                                type="text"
                                                :label="$t('OAuth Scope')"
                                                :placeholder="$t('Optional: Space separated list of scopes')"
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_audience"
                                                type="text"
                                                :label="$t('OAuth Audience')"
                                                :placeholder="$t('Optional: The audience to request the JWT for')"
                                            />
                                        </div>
                                    </template>
                                </template>

                                <template v-else-if="monitor.authMethod === 'mtls'">
                                    <div class="my-3">
                                        <AppTextarea
                                            id="ws-tls-cert"
                                            v-model="monitor.tlsCert"
                                            :label="$t('mtls-auth-server-cert-label')"
                                            :placeholder="$t('mtls-auth-server-cert-placeholder')"
                                            required
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppTextarea
                                            id="ws-tls-key"
                                            v-model="monitor.tlsKey"
                                            :label="$t('mtls-auth-server-key-label')"
                                            :placeholder="$t('mtls-auth-server-key-placeholder')"
                                            required
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppTextarea
                                            id="ws-tls-ca"
                                            v-model="monitor.tlsCa"
                                            :label="$t('mtls-auth-server-ca-label')"
                                            :placeholder="$t('mtls-auth-server-ca-placeholder')"
                                        />
                                    </div>
                                </template>
                            </template>

                            <!-- Proxies -->
                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query'
                                "
                            >
                                <h4 class="ui-monitor-form__subheading">{{ $t("Proxy") }}</h4>
                                <p v-if="$root.proxyList.length === 0">
                                    {{ $t("Not available, please setup.") }}
                                </p>

                                <div v-if="$root.proxyList.length > 0" class="form-check my-3">
                                    <input
                                        id="proxy-disable"
                                        v-model="monitor.proxyId"
                                        :value="null"
                                        name="proxy"
                                        class="form-check-input"
                                        type="radio"
                                    />
                                    <label class="form-check-label" for="proxy-disable">{{ $t("No Proxy") }}</label>
                                </div>

                                <div v-for="proxy in $root.proxyList" :key="proxy.id" class="form-check my-3">
                                    <input
                                        :id="`proxy-${proxy.id}`"
                                        v-model="monitor.proxyId"
                                        :value="proxy.id"
                                        name="proxy"
                                        class="form-check-input"
                                        type="radio"
                                    />

                                    <label class="form-check-label" :for="`proxy-${proxy.id}`">
                                        {{ proxy.host }}:{{ proxy.port }} ({{ proxy.protocol }})
                                        <a href="#" class="ui-monitor-form__inline-link" @click.prevent="$refs.proxyDialog.show(proxy.id)">{{ $t("Edit") }}</a>
                                    </label>

                                    <AppBadge v-if="proxy.default === true" variant="accent">
                                        {{ $t("default") }}
                                    </AppBadge>
                                </div>

                                <AppButton variant="primary" class="me-2" @click="$refs.proxyDialog.show()">
                                    {{ $t("Setup Proxy") }}
                                </AppButton>
                            </div>

                            <!-- Kafka SASL Options -->
                            <!-- Kafka Producer only -->
                            <template v-if="monitor.type === 'kafka-producer'">
                                <h4 class="ui-monitor-form__subheading">{{ $t("Kafka SASL Options") }}</h4>
                                <div class="my-3">
                                    <AppCombobox
                                        v-model="monitor.kafkaProducerSaslOptions.mechanism"
                                        :label="$t('Mechanism')"
                                        :options="kafkaSaslMechanismOptions"
                                        :placeholder="$t('Pick a SASL Mechanism...')"
                                    />
                                </div>
                                <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'None'">
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'aws'" class="my-3">
                                        <AppInput
                                            v-model="monitor.kafkaProducerSaslOptions.username"
                                            type="text"
                                            :label="$t('Username')"
                                            autocomplete="kafkaProducerSaslUsername"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'aws'" class="my-3">
                                        <label for="kafkaProducerSaslPassword" class="form-label">
                                            {{ $t("Password") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslPassword"
                                            v-model="monitor.kafkaProducerSaslOptions.password"
                                            autocomplete="kafkaProducerSaslPassword"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="my-3">
                                        <AppInput
                                            v-model="monitor.kafkaProducerSaslOptions.authorizationIdentity"
                                            type="text"
                                            :label="$t('Authorization Identity')"
                                            autocomplete="kafkaProducerSaslAuthorizationIdentity"
                                            required
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="my-3">
                                        <AppInput
                                            v-model="monitor.kafkaProducerSaslOptions.accessKeyId"
                                            type="text"
                                            :label="$t('AccessKey Id')"
                                            autocomplete="kafkaProducerSaslAccessKeyId"
                                            required
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="my-3">
                                        <label for="kafkaProducerSaslSecretAccessKey" class="form-label">
                                            {{ $t("Secret AccessKey") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslSecretAccessKey"
                                            v-model="monitor.kafkaProducerSaslOptions.secretAccessKey"
                                            autocomplete="kafkaProducerSaslSecretAccessKey"
                                            :required="true"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="my-3">
                                        <label for="kafkaProducerSaslSessionToken" class="form-label">
                                            {{ $t("Session Token") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslSessionToken"
                                            v-model="monitor.kafkaProducerSaslOptions.sessionToken"
                                            autocomplete="kafkaProducerSaslSessionToken"
                                        />
                                    </div>
                                </div>
                            </template>

                            <!-- HTTP Options -->
                            <template
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query'
                                "
                            >
                                <h4 class="ui-monitor-form__subheading">{{ $t("HTTP Options") }}</h4>

                                <!-- Method -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.method"
                                        :label="$t('Method')"
                                        :options="['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']"
                                    />
                                </div>

                                <!-- Encoding -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.httpBodyEncoding"
                                        :label="$t('Body Encoding')"
                                        :options="[
                                            { value: 'json', label: 'JSON' },
                                            { value: 'form', label: 'x-www-form-urlencoded' },
                                            { value: 'xml', label: 'XML' },
                                        ]"
                                    />
                                </div>

                                <!-- Body -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="body"
                                        v-model="monitor.body"
                                        :rows="5"
                                        :label="$t('Body')"
                                        :placeholder="bodyPlaceholder"
                                    />
                                </div>

                                <!-- Headers -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="headers"
                                        v-model="monitor.headers"
                                        :rows="5"
                                        :label="$t('Headers')"
                                        :placeholder="headersPlaceholder"
                                    />
                                </div>

                                <!-- HTTP Auth -->
                                <h4 class="mt-5 mb-2">{{ $t("Authentication") }}</h4>

                                <!-- Method -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.authMethod"
                                        :label="$t('Method')"
                                        :options="[
                                            { value: null, label: $t('None') },
                                            { value: 'basic', label: $t('HTTP Basic Auth') },
                                            { value: 'bearer', label: $t('Bearer Token') },
                                            { value: 'oauth2-cc', label: $t('OAuth2: Client Credentials') },
                                            { value: 'ntlm', label: 'NTLM' },
                                            { value: 'mtls', label: 'mTLS' },
                                        ]"
                                    />
                                </div>
                                <template v-if="monitor.authMethod && monitor.authMethod !== null">
                                    <template v-if="monitor.authMethod === 'mtls'">
                                        <div class="my-3">
                                            <AppTextarea
                                                id="tls-cert"
                                                v-model="monitor.tlsCert"
                                                :label="$t('mtls-auth-server-cert-label')"
                                                :placeholder="$t('mtls-auth-server-cert-placeholder')"
                                                required
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppTextarea
                                                id="tls-key"
                                                v-model="monitor.tlsKey"
                                                :label="$t('mtls-auth-server-key-label')"
                                                :placeholder="$t('mtls-auth-server-key-placeholder')"
                                                required
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppTextarea
                                                id="tls-ca"
                                                v-model="monitor.tlsCa"
                                                :label="$t('mtls-auth-server-ca-label')"
                                                :placeholder="$t('mtls-auth-server-ca-placeholder')"
                                            />
                                        </div>
                                    </template>
                                    <template v-else-if="monitor.authMethod === 'bearer'">
                                        <div class="my-3">
                                            <label for="bearer-token" class="form-label">{{ $t("Token") }}</label>
                                            <HiddenInput
                                                id="bearer-token"
                                                v-model="monitor.bearer_token"
                                                autocomplete="new-password"
                                                :placeholder="$t('Token')"
                                            />
                                        </div>
                                    </template>
                                    <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                        <div class="my-3">
                                            <AppSelect
                                                v-model="monitor.oauth_auth_method"
                                                :label="$t('Authentication Method')"
                                                :options="[
                                                    { value: 'client_secret_basic', label: $t('Authorization Header') },
                                                    { value: 'client_secret_post', label: $t('Form Data Body') },
                                                ]"
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_token_url"
                                                type="text"
                                                :label="$t('OAuth Token URL')"
                                                :placeholder="$t('OAuth Token URL')"
                                                required
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_client_id"
                                                type="text"
                                                :label="$t('Client ID')"
                                                :placeholder="$t('Client ID')"
                                                required
                                            />
                                        </div>
                                        <template
                                            v-if="
                                                monitor.oauth_auth_method === 'client_secret_post' ||
                                                monitor.oauth_auth_method === 'client_secret_basic'
                                            "
                                        >
                                            <div class="my-3">
                                                <label for="oauth_client_secret" class="form-label">
                                                    {{ $t("Client Secret") }}
                                                </label>
                                                <HiddenInput
                                                    id="oauth_client_secret"
                                                    v-model="monitor.oauth_client_secret"
                                                    :placeholder="$t('Client Secret')"
                                                    :required="true"
                                                />
                                            </div>
                                            <div class="my-3">
                                                <AppInput
                                                    v-model="monitor.oauth_scopes"
                                                    type="text"
                                                    :label="$t('OAuth Scope')"
                                                    :placeholder="$t('Optional: Space separated list of scopes')"
                                                />
                                            </div>
                                            <div class="my-3">
                                                <AppInput
                                                    v-model="monitor.oauth_audience"
                                                    type="text"
                                                    :label="$t('OAuth Audience')"
                                                    :placeholder="$t('Optional: The audience to request the JWT for')"
                                                />
                                            </div>
                                        </template>
                                    </template>
                                    <template v-else>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.basic_auth_user"
                                                type="text"
                                                :label="$t('Username')"
                                                :placeholder="$t('Username')"
                                            />
                                        </div>

                                        <div class="my-3">
                                            <label for="basicauth-pass" class="form-label">{{ $t("Password") }}</label>
                                            <HiddenInput
                                                id="basicauth-pass"
                                                v-model="monitor.basic_auth_pass"
                                                autocomplete="new-password"
                                                :placeholder="$t('Password')"
                                            />
                                        </div>
                                        <template v-if="monitor.authMethod === 'ntlm'">
                                            <div class="my-3">
                                                <AppInput
                                                    v-model="monitor.authDomain"
                                                    type="text"
                                                    :label="$t('Domain')"
                                                    :placeholder="$t('Domain')"
                                                />
                                            </div>

                                            <div class="my-3">
                                                <AppInput
                                                    v-model="monitor.authWorkstation"
                                                    type="text"
                                                    :label="$t('Workstation')"
                                                    :placeholder="$t('Workstation')"
                                                />
                                            </div>
                                        </template>
                                    </template>
                                </template>
                            </template>

                            <!-- Globalping HTTP Options -->
                            <template v-if="monitor.type === 'globalping' && monitor.subtype === 'http'">
                                <h4 class="ui-monitor-form__subheading">{{ $t("HTTP Options") }}</h4>

                                <!-- Method -->
                                <div class="my-3">
                                    <AppSelect v-model="monitor.method" :label="$t('Method')" :options="['HEAD', 'GET', 'OPTIONS']" />
                                </div>

                                <!-- Headers -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="headers"
                                        v-model="monitor.headers"
                                        :rows="5"
                                        :label="$t('Headers')"
                                        :placeholder="headersPlaceholder"
                                    />
                                </div>

                                <!-- HTTP Auth -->
                                <h4 class="mt-5 mb-2">{{ $t("Authentication") }}</h4>

                                <!-- Method -->
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.authMethod"
                                        :label="$t('Method')"
                                        :options="[
                                            { value: null, label: $t('None') },
                                            { value: 'basic', label: $t('HTTP Basic Auth') },
                                            { value: 'bearer', label: $t('Bearer Token') },
                                            { value: 'oauth2-cc', label: $t('OAuth2: Client Credentials') },
                                        ]"
                                    />
                                </div>

                                <template v-if="monitor.authMethod === 'basic'">
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.basic_auth_user"
                                            type="text"
                                            :label="$t('Username')"
                                            :placeholder="$t('Username')"
                                        />
                                    </div>

                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.basic_auth_pass"
                                            type="password"
                                            autocomplete="new-password"
                                            :label="$t('Password')"
                                            :placeholder="$t('Password')"
                                        />
                                    </div>
                                </template>
                                <template v-else-if="monitor.authMethod === 'bearer'">
                                    <div class="my-3">
                                        <label for="bearer-token-globalping" class="form-label">
                                            {{ $t("Token") }}
                                        </label>
                                        <HiddenInput
                                            id="bearer-token-globalping"
                                            v-model="monitor.bearer_token"
                                            autocomplete="new-password"
                                            :placeholder="$t('Token')"
                                        />
                                    </div>
                                </template>
                                <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                    <div class="my-3">
                                        <AppSelect
                                            v-model="monitor.oauth_auth_method"
                                            :label="$t('Authentication Method')"
                                            :options="[
                                                { value: 'client_secret_basic', label: $t('Authorization Header') },
                                                { value: 'client_secret_post', label: $t('Form Data Body') },
                                            ]"
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.oauth_token_url"
                                            type="text"
                                            :label="$t('OAuth Token URL')"
                                            :placeholder="$t('OAuth Token URL')"
                                            required
                                        />
                                    </div>
                                    <div class="my-3">
                                        <AppInput
                                            v-model="monitor.oauth_client_id"
                                            type="text"
                                            :label="$t('Client ID')"
                                            :placeholder="$t('Client ID')"
                                            required
                                        />
                                    </div>
                                    <template
                                        v-if="
                                            monitor.oauth_auth_method === 'client_secret_post' ||
                                            monitor.oauth_auth_method === 'client_secret_basic'
                                        "
                                    >
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_client_secret"
                                                type="password"
                                                :label="$t('Client Secret')"
                                                :placeholder="$t('Client Secret')"
                                                required
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_scopes"
                                                type="text"
                                                :label="$t('OAuth Scope')"
                                                :placeholder="$t('Optional: Space separated list of scopes')"
                                            />
                                        </div>
                                        <div class="my-3">
                                            <AppInput
                                                v-model="monitor.oauth_audience"
                                                type="text"
                                                :label="$t('OAuth Audience')"
                                                :placeholder="$t('Optional: The audience to request the JWT for')"
                                            />
                                        </div>
                                    </template>
                                </template>

                                <!-- Response -->
                                <h4 class="ui-monitor-form__subheading">{{ $t("Response") }}</h4>
                                <div class="my-3">
                                    <AppSelect
                                        v-model="monitor.responsecheck"
                                        :label="$t('Check for')"
                                        :options="[
                                            { value: null, label: $t('None') },
                                            { value: 'keyword', label: $t('Keyword') },
                                            { value: 'json-query', label: $t('Json Query Expression') },
                                        ]"
                                    />
                                </div>

                                <!-- Keyword -->
                                <template v-if="monitor.responsecheck === 'keyword'">
                                    <div class="my-3">
                                        <AppInput v-model="monitor.keyword" type="text" :label="$t('Keyword')" />
                                        <div class="form-text">
                                            {{ $t("keywordDescription") }}
                                        </div>
                                    </div>

                                    <!-- Invert keyword -->
                                    <div class="my-3">
                                        <AppCheckbox v-model="monitor.invertKeyword">
                                            {{ $t("Invert Keyword") }}
                                        </AppCheckbox>
                                        <div class="form-text">
                                            {{ $t("invertKeywordDescription") }}
                                        </div>
                                    </div>
                                </template>

                                <!-- Json Query -->
                                <template v-if="monitor.responsecheck === 'json-query'">
                                    <div class="my-3">
                                        <div class="my-2">
                                            <label for="jsonPath" class="form-label mb-0">
                                                {{ $t("Json Query Expression") }}
                                            </label>
                                            <i18n-t tag="div" class="form-text mb-2" keypath="jsonQueryDescription">
                                                <a href="https://jsonata.org/">jsonata.org</a>
                                                <a href="https://try.jsonata.org/">{{ $t("playground") }}</a>
                                            </i18n-t>
                                            <AppInput
                                                v-model="monitor.jsonPath"
                                                type="text"
                                                placeholder="$"
                                                required
                                            />
                                        </div>

                                        <div class="d-flex align-items-start">
                                            <div class="me-2">
                                                <AppSelect
                                                    v-model="monitor.jsonPathOperator"
                                                    class="me-3"
                                                    :label="$t('Condition')"
                                                    required
                                                    :options="[
                                                        { value: '>', label: '>' },
                                                        { value: '>=', label: '>=' },
                                                        { value: '<', label: '<' },
                                                        { value: '<=', label: '<=' },
                                                        { value: '!=', label: '!=' },
                                                        { value: '==', label: '==' },
                                                        { value: 'contains', label: 'contains' },
                                                    ]"
                                                />
                                            </div>
                                            <div class="flex-grow-1">
                                                <AppInput
                                                    v-if="
                                                        monitor.jsonPathOperator !== 'contains' &&
                                                        monitor.jsonPathOperator !== '==' &&
                                                        monitor.jsonPathOperator !== '!='
                                                    "
                                                    v-model="monitor.expectedValue"
                                                    type="number"
                                                    :label="$t('Expected Value')"
                                                    required
                                                    step=".01"
                                                />
                                                <AppInput
                                                    v-else
                                                    v-model="monitor.expectedValue"
                                                    type="text"
                                                    :label="$t('Expected Value')"
                                                    required
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </template>
                            </template>

                            <!-- gRPC Options -->
                            <template v-if="monitor.type === 'grpc-keyword'">
                                <!-- Proto service enable TLS -->
                                <h4 class="ui-monitor-form__subheading">{{ $t("GRPC Options") }}</h4>
                                <div class="my-3">
                                    <AppCheckbox v-model="monitor.grpcEnableTls">
                                        {{ $t("Enable TLS") }}
                                    </AppCheckbox>
                                    <div class="form-text">
                                        {{ $t("enableGRPCTls") }}
                                    </div>
                                </div>
                                <!-- Proto service name data -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.grpcServiceName"
                                        type="text"
                                        :label="$t('Proto Service Name')"
                                        :placeholder="protoServicePlaceholder"
                                        required
                                    />
                                </div>

                                <!-- Proto method data -->
                                <div class="my-3">
                                    <AppInput
                                        v-model="monitor.grpcMethod"
                                        type="text"
                                        :label="$t('Proto Method')"
                                        :placeholder="protoMethodPlaceholder"
                                        required
                                    />
                                    <div class="form-text">
                                        {{ $t("grpcMethodDescription") }}
                                    </div>
                                </div>

                                <!-- Proto data -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="protobuf"
                                        v-model="monitor.grpcProtobuf"
                                        :rows="5"
                                        :label="$t('Proto Content')"
                                        :placeholder="protoBufDataPlaceholder"
                                    />
                                </div>

                                <!-- Body -->
                                <div class="my-3">
                                    <AppTextarea
                                        id="body"
                                        v-model="monitor.grpcBody"
                                        :rows="5"
                                        :label="$t('Body')"
                                        :placeholder="bodyPlaceholder"
                                    />
                                </div>
                            </template>
                    </FormSection>

                    <p class="ui-monitor-form__summary" data-testid="monitor-summary">{{ summary }}</p>
                    <p
                        v-if="testResult"
                        class="ui-monitor-form__result"
                        :class="{ 'ui-monitor-form__result--down': !testResult.up }"
                        role="status"
                    >
                        <font-awesome-icon :icon="testResult.up ? 'check-circle' : 'times-circle'" />
                        <span>
                            <strong>{{ $t(testResult.up ? "monitorTestUp" : "monitorTestDown") }}</strong>
                            {{ testResult.message }}
                            <template v-if="testResult.ping !== null">({{ testResult.ping }} ms)</template>
                        </span>
                    </p>

                    <div class="ui-monitor-form__bar">
                        <AppButton variant="ghost" type="button" :to="cancelRoute">
                            {{ $t("Cancel") }}
                        </AppButton>
                        <AppButton
                            v-if="canTest"
                            variant="secondary"
                            type="button"
                            :loading="testing"
                            data-testid="test-button"
                            @click="test"
                        >
                            {{ $t("monitorTest") }}
                        </AppButton>
                        <AppButton
                            id="monitor-submit-btn"
                            variant="primary"
                            type="submit"
                            :disabled="processing"
                            data-testid="save-button"
                        >
                            {{ $t("Save") }}
                        </AppButton>
                    </div>
                </div>
            </form>

            <NotificationDialog ref="notificationDialog" @added="addedNotification" />
            <DockerHostDialog ref="dockerHostDialog" @added="addedDockerHost" />
            <ProxyDialog ref="proxyDialog" @added="addedProxy" />
            <CreateGroupDialog ref="createGroupDialog" @added="addedDraftGroup" />
            <RemoteBrowserDialog ref="remoteBrowserDialog" />
            <Confirm
                ref="confirmLowIntervalValue"
                btn-style="btn-danger"
                :yes-text="$t('Confirm')"
                :no-text="$t('Cancel')"
                @yes="handleIntervalConfirm"
            >
                <p>{{ $t("lowIntervalWarning") }}</p>
                <p>{{ $t("Please use this option carefully!") }}</p>
            </Confirm>
        </div>
    </transition>
</template>

<script>
import { useToast } from "vue-toastification";
import ActionSelect from "../components/ActionSelect.vue";
import CopyableInput from "../components/CopyableInput.vue";
import CreateGroupDialog from "../components/CreateGroupDialog.vue";
import Confirm from "../components/Confirm.vue";
import NotificationDialog from "../components/NotificationDialog.vue";
import DockerHostDialog from "../components/DockerHostDialog.vue";
import RemoteBrowserDialog from "../components/RemoteBrowserDialog.vue";
import ProxyDialog from "../components/ProxyDialog.vue";
import TagsManager from "../components/TagsManager.vue";
import {
    genSecret,
    MIN_INTERVAL_SECOND,
    PING_GLOBAL_TIMEOUT_MAX,
    PING_PER_REQUEST_TIMEOUT_MAX,
    sleep,
    TYPES_WITH_DOMAIN_EXPIRY_SUPPORT_VIA_FIELD,
} from "../util.ts";
import { timeDurationFormatter } from "../util-frontend";
import isFQDN from "validator/lib/isFQDN";
import isIP from "validator/lib/isIP";
import HiddenInput from "../components/HiddenInput.vue";
import BrowserSteps from "../components/monitor/BrowserSteps.vue";
import HeartbeatOptions from "../components/monitor/HeartbeatOptions.vue";
import ServerMetricOptions from "../components/monitor/ServerMetricOptions.vue";
import VendorOptions from "../components/monitor/VendorOptions.vue";
import EditMonitorConditions from "../components/EditMonitorConditions.vue";

const toast = useToast();

const pushTokenLength = 32;

const defaultValueList = {
    http: {
        url: "https://",
        accepted_statuscodes: ["200-299"],
    },
    "websocket-upgrade": {
        url: "wss://",
        accepted_statuscodes: ["1000"],
    },
};

const MONITOR_KINDS = [
    { type: "http", icon: "link", name: "monitorKindWebsite", help: "monitorKindWebsiteHelp" },
    { type: "push", icon: "clock", name: "monitorKindJob", help: "monitorKindJobHelp" },
    { type: "real-browser", icon: "desktop", name: "monitorKindBrowser", help: "monitorKindBrowserHelp" },
    { type: "vendor", icon: "stream", name: "monitorKindVendor", help: "monitorKindVendorHelp" },
    { type: "server-metric", icon: "tachometer-alt", name: "monitorKindServer", help: "monitorKindServerHelp" },
    { type: "port", icon: "server", name: "monitorKindPort", help: "monitorKindPortHelp" },
];

const FIRST_OPTIONS = {
    vendor: { vendor: "" },
    // A forecast that disks fill up is the alert most people miss
    "server-metric": { serverId: null, metric: "disk_days", limit: 14, minutes: 5 },
};

const monitorDefaults = {
    type: "http",
    name: "",
    parent: null,
    url: defaultValueList.http.url,
    wsSubprotocol: "",
    method: "GET",
    protocol: null,
    location: "world",
    ipFamily: null,
    interval: 60,
    humanReadableInterval: timeDurationFormatter.secondsToHumanReadableFormat(60),
    retryInterval: 60,
    resendInterval: 0,
    severity: "normal",
    maxretries: 1,
    escalationPolicyId: null,
    recoveryThreshold: 1,
    slowThreshold: 0,
    runbook: "",
    retryOnlyOnStatusCodeFailure: false,
    notificationIDList: {},
    ignoreTls: false,
    upsideDown: false,
    expiryNotification: false,
    domainExpiryNotification: true,
    maxredirects: 10,
    accepted_statuscodes: defaultValueList.http.accepted_statuscodes,
    saveResponse: false,
    saveErrorResponse: true,
    responseMaxLength: 1024,
    dns_resolve_type: "A",
    dns_resolve_server: "",
    docker_container: "",
    docker_host: null,
    proxyId: null,
    basic_auth_user: "",
    basic_auth_pass: "",
    bearer_token: "",
    mqttUsername: "",
    mqttPassword: "",
    mqttTopic: "",
    mqttWebsocketPath: "",
    mqttSuccessMessage: "",
    mqttCheckType: "keyword",
    authMethod: null,
    oauth_auth_method: "client_secret_basic",
    httpBodyEncoding: "json",
    kafkaProducerBrokers: [],
    kafkaProducerSaslOptions: {
        mechanism: "None",
    },
    cacheBust: false,
    kafkaProducerSsl: false,
    kafkaProducerAllowAutoTopicCreation: false,
    gamedigGivenPortOnly: true,
    gamedigToken: "",
    remote_browser: null,
    screenshot_delay: 0,
    rabbitmqNodes: [],
    rabbitmqUsername: "",
    rabbitmqPassword: "",
    conditions: [],
    system_service_name: "",
    sshAuthMethod: "password",
    ntpStratumThreshold: 5,
    ntpTimeOffsetThreshold: 1000,
    ntpRootDispersionThreshold: 500,
};

export default {
    components: {
        BrowserSteps,
        HeartbeatOptions,
        ServerMetricOptions,
        VendorOptions,
        HiddenInput,
        ActionSelect,
        ProxyDialog,
        CopyableInput,
        CreateGroupDialog,
        Confirm,
        NotificationDialog,
        DockerHostDialog,
        RemoteBrowserDialog,
        TagsManager,
        EditMonitorConditions,
    },

    data() {
        return {
            minInterval: MIN_INTERVAL_SECOND,
            pingPerRequestTimeoutMax: PING_PER_REQUEST_TIMEOUT_MAX,
            processing: false,
            monitor: {
                notificationIDList: {},
                options: {},
                // Do not add default value here, please check init() method
            },
            domainExpiryUnsupportedReason: null,
            advancedOpen: false,
            intervalPresets: [
                { seconds: 30,
                    label: "30 s" },
                { seconds: 60,
                    label: "1 min" },
                { seconds: 300,
                    label: "5 min" },
                { seconds: 900,
                    label: "15 min" },
            ],
            checkDomainDebounce: null,
            unmounted: false,
            acceptedStatusCodeOptions: [],
            acceptedWebsocketCodeOptions: [],
            dnsresolvetypeOptions: [],
            globalpingdnsresolvetypeoptions: [],
            kafkaSaslMechanismOptions: [],
            gameList: null,
            connectionStringTemplates: {
                sqlserver:
                    "Server=<hostname>,<port>;Database=<your database>;User Id=<your user id>;Password=<your password>;Encrypt=<true/false>;TrustServerCertificate=<Yes/No>;Connection Timeout=<int>",
                postgres: "postgres://username:password@host:port/database",
                mysql: "mysql://username:password@host:port/database",
                oracledb: "localhost:1521/FREEPDB1",
                redis: "redis://user:password@host:port",
                mongodb: "mongodb://username:password@host:port/database",
            },
            draftGroupName: null,
            escalationPolicies: [],
            remoteBrowsersEnabled: false,
            lowIntervalConfirmation: {
                confirmed: false,
                editedValue: false,
            },
            pm2ProcessOptions: [],
            pm2ProcessLoading: false,
            pm2ProcessError: "",
            testing: false,
            testResult: null,
            otherType: false,
            slowAverage: null,
        };
    },

    computed: {
        escalationOptions() {
            return [
                { value: null, label: this.$t("escalationNone") },
                ...this.escalationPolicies.map((policy) => ({ value: policy.id, label: policy.name })),
            ];
        },

        /** @returns {string} Help for the slow limit, with a suggestion from the last 7 days when there is one */
        slowHelp() {
            const average = this.slowAverage;
            if (!average) {
                return this.$t("slowThresholdHelp");
            }
            const suggested = Math.ceil((average * 3) / 100) * 100;
            return `${this.$t("slowThresholdHelp")} ${this.$t("slowThresholdAverage", { average, suggested })}`;
        },

        timeoutStep() {
            return this.monitor.type === "ping" ? 1 : 0.1;
        },

        timeoutMin() {
            return this.monitor.type === "ping" ? 1 : 0;
        },

        timeoutMax() {
            return this.monitor.type === "ping" ? PING_GLOBAL_TIMEOUT_MAX : undefined;
        },

        /**
         * Whether the monitor has something to check yet (a URL with a host, or a hostname).
         * Used to hide validation hints on a fresh, empty form.
         * @returns {boolean} True when a target is filled in
         */
        hasMonitorTarget() {
            const { url, hostname, grpcUrl } = this.monitor;
            if (hostname || grpcUrl) {
                return true;
            }
            try {
                return Boolean(url) && new URL(url).hostname !== "";
            } catch (e) {
                return false;
            }
        },

        cancelRoute() {
            return this.isEdit ? `/dashboard/${this.$route.params.id}` : "/dashboard";
        },

        defaultFriendlyName() {
            if (this.monitor.hostname) {
                return this.monitor.hostname;
            }
            if (this.monitor.system_service_name) {
                return this.monitor.system_service_name;
            }
            if (this.monitor.url) {
                if (this.monitor.url !== "http://" && this.monitor.url !== "https://") {
                    // Ensure monitor without a URL is not affected by invisible URL.
                    try {
                        const url = new URL(this.monitor.url);
                        return url.hostname;
                    } catch (e) {
                        return this.monitor.url.replace(/https?:\/\//, "");
                    }
                }
            }
            // Default placeholder if neither hostname nor URL is available
            return this.$t("defaultFriendlyName");
        },

        showDomainExpiryNotification() {
            return this.monitor.type in TYPES_WITH_DOMAIN_EXPIRY_SUPPORT_VIA_FIELD;
        },

        pageName() {
            let name = "Add New Monitor";
            if (this.isClone) {
                name = "Clone Monitor";
            } else if (this.isEdit) {
                name = "Edit";
            }
            return this.$t(name);
        },

        remoteBrowsersOptions() {
            return this.$root.remoteBrowserList.map((browser) => {
                return {
                    label: browser.name,
                    value: browser.id,
                };
            });
        },

        remoteBrowsersToggle: {
            get() {
                return this.remoteBrowsersEnabled || this.monitor.remote_browser != null;
            },
            set(value) {
                if (value) {
                    this.remoteBrowsersEnabled = true;
                    if (this.monitor.remote_browser == null && this.$root.remoteBrowserList.length > 0) {
                        // set a default remote browser if there is one. Otherwise, the user will have to select one manually.
                        this.monitor.remote_browser = this.$root.remoteBrowserList[0].id;
                    }
                } else {
                    this.remoteBrowsersEnabled = false;
                    this.monitor.remote_browser = null;
                }
            },
        },

        isAdd() {
            return this.$route.path === "/add";
        },

        isClone() {
            return this.$route.path.startsWith("/clone");
        },

        isEdit() {
            return this.$route.path.startsWith("/edit");
        },

        pushURL() {
            return this.$root.baseURL + "/api/push/" + this.monitor.pushToken + "?status=up&msg=OK&ping=";
        },

        protoServicePlaceholder() {
            return this.$t("Example:", ["Health"]);
        },

        protoMethodPlaceholder() {
            return this.$t("Example:", ["check"]);
        },

        protoBufDataPlaceholder() {
            return this.$t("Example:", [
                `
syntax = "proto3";

package grpc.health.v1;

service Health {
  rpc Check(HealthCheckRequest) returns (HealthCheckResponse);
  rpc Watch(HealthCheckRequest) returns (stream HealthCheckResponse);
}

message HealthCheckRequest {
  string service = 1;
}

message HealthCheckResponse {
  enum ServingStatus {
    UNKNOWN = 0;
    SERVING = 1;
    NOT_SERVING = 2;
    SERVICE_UNKNOWN = 3;  // Used only by the Watch method.
  }
  ServingStatus status = 1;
}
            `,
            ]);
        },

        bodyPlaceholder() {
            if (this.monitor && this.monitor.httpBodyEncoding && this.monitor.httpBodyEncoding === "xml") {
                return this.$t("Example:", [
                    `
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <Uptime>Statusboard</Uptime>
  </soap:Body>
</soap:Envelope>`,
                ]);
            }
            if (this.monitor && this.monitor.httpBodyEncoding === "form") {
                return this.$t("Example:", ["key1=value1&key2=value2"]);
            }
            return this.$t("Example:", [
                `
{
    "key": "value"
}`,
            ]);
        },

        headersPlaceholder() {
            return this.$t("Example:", [
                `
{
    "HeaderName": "HeaderValue"
}`,
            ]);
        },

        currentGameObject() {
            if (this.gameList) {
                for (let game of this.gameList) {
                    if (game.keys[0] === this.monitor.game) {
                        return game;
                    }
                }
            }
            return null;
        },

        // Filter result by active state, weight and alphabetical
        // Only return groups which arent't itself and one of its descendants
        sortedGroupMonitorList() {
            let result = Object.values(this.$root.monitorList);

            // Only groups, not itself, not a descendant
            result = result.filter(
                (monitor) =>
                    monitor.type === "group" &&
                    monitor.id !== this.monitor.id &&
                    !this.monitor.childrenIDs?.includes(monitor.id)
            );

            // Filter result by active state, weight and alphabetical
            result.sort((m1, m2) => {
                if (m1.active !== m2.active) {
                    if (m1.active === 0) {
                        return 1;
                    }

                    if (m2.active === 0) {
                        return -1;
                    }
                }

                if (m1.weight !== m2.weight) {
                    if (m1.weight > m2.weight) {
                        return -1;
                    }

                    if (m1.weight < m2.weight) {
                        return 1;
                    }
                }

                return m1.pathName.localeCompare(m2.pathName);
            });

            return result;
        },

        /**
         * Generates the parent monitor options list based on the sorted group monitor list and draft group name.
         * @returns {Array} The parent monitor options list.
         */
        parentMonitorOptionsList() {
            let list = [];
            if (this.sortedGroupMonitorList.length === 0 && this.draftGroupName == null) {
                list = [
                    {
                        label: this.$t("noGroupMonitorMsg"),
                        value: null,
                    },
                ];
            } else {
                list = [
                    {
                        label: this.$t("None"),
                        value: null,
                    },
                    ...this.sortedGroupMonitorList.map((monitor) => {
                        return {
                            label: monitor.pathName,
                            value: monitor.id,
                        };
                    }),
                ];
            }

            if (this.draftGroupName != null) {
                list = [
                    {
                        label: this.draftGroupName,
                        value: -1,
                    },
                ].concat(list);
            }

            return list;
        },

        dockerHostOptionsList() {
            if (this.$root.dockerHostList && this.$root.dockerHostList.length > 0) {
                return this.$root.dockerHostList.map((host) => {
                    return {
                        label: host.name,
                        value: host.id,
                    };
                });
            } else {
                return [
                    {
                        label: this.$t("noDockerHostMsg"),
                        value: null,
                    },
                ];
            }
        },

        monitorKinds() {
            return MONITOR_KINDS;
        },

        /** @returns {boolean} Show the list of every type? */
        showTypes() {
            return !this.isAdd || this.otherType || !MONITOR_KINDS.some(({ type }) => type === this.monitor.type);
        },

        isHttp() {
            return ["http", "keyword", "json-query"].includes(this.monitor.type);
        },

        canTest() {
            return !["push", "group", "manual", "server-agent", "server-project"].includes(this.monitor.type);
        },

        /** @returns {string} What this monitor will do, in a sentence */
        summary() {
            const { type, url, hostname, name, interval, maxretries, notificationIDList, options } = this.monitor;
            const target = (["vendor", "server-metric"].includes(type) ? name : hostname || url) || name || this.$t("summaryTarget");
            const every = timeDurationFormatter.secondsToHumanReadableFormat(interval);
            const channels = this.$root.notificationList
                .filter((channel) => notificationIDList?.[channel.id])
                .map((channel) => channel.name)
                .join(", ");
            const what =
                type === "push"
                    ? this.$t(options.schedule ? "summaryCron" : "summaryPush", { every, schedule: options.schedule })
                    : this.$t("summaryCheck", { target, every });
            const alert = channels
                ? this.$t("summaryAlert", { count: Number(maxretries || 0) + 1, channels })
                : this.$t("summaryNoAlert");
            return `${what} ${alert}`;
        },

        supportsConditions() {
            return this.$root.monitorTypeList[this.monitor.type]?.supportsConditions || false;
        },

        conditionVariables() {
            return this.$root.monitorTypeList[this.monitor.type]?.conditionVariables || [];
        },
    },
    watch: {
        "$root.proxyList"() {
            if (this.isAdd) {
                if (this.$root.proxyList && !this.monitor.proxyId) {
                    const proxy = this.$root.proxyList.find((proxy) => proxy.default);

                    if (proxy) {
                        this.monitor.proxyId = proxy.id;
                    }
                }
            }
        },

        "$route.fullPath"() {
            this.init();
        },

        "monitor.interval"(value, oldValue) {
            const numeric = Number(value);
            // Link interval and retryInterval if they are the same value and new value is valid.
            if (Number.isFinite(numeric) && numeric >= this.minInterval && this.monitor.retryInterval === oldValue) {
                this.monitor.retryInterval = numeric;
            }
            // Converting monitor.interval to human readable format.
            this.monitor.humanReadableInterval = timeDurationFormatter.secondsToHumanReadableFormat(value);
        },

        "monitor.timeout"(value, oldValue) {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            } else {
                // keep timeout within 80% range
                if (value && value !== oldValue) {
                    this.monitor.timeout = this.clampTimeout(value);
                }
            }
        },

        "monitor.ping_count"() {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            }
        },

        "monitor.ping_per_request_timeout"() {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            }
        },

        showDomainExpiryNotification() {
            this.checkDomain();
        },

        "monitor.hostname"() {
            this.checkDomain();
        },

        "monitor.url"() {
            this.checkDomain();
        },

        "monitor.grpcUrl"() {
            this.checkDomain();
        },

        "monitor.type"(newType, oldType) {
            this.checkDomain();
            this.testResult = null;

            if (oldType && (this.isAdd || this.typeOfOptions !== newType)) {
                this.monitor.options = structuredClone(FIRST_OPTIONS[newType] ?? {});
            }
            this.typeOfOptions = newType;
            if (["vendor", "server-metric"].includes(newType) && this.monitor.url === defaultValueList.http.url) {
                this.monitor.url = "";
            }

            if (newType === "pm2") {
                this.loadPM2ProcessList();
            }

            if (newType === "globalping" && !this.monitor.subtype) {
                this.monitor.subtype = "ping";
            }

            if (newType === "dns" && !this.monitor.dns_resolve_server) {
                this.monitor.dns_resolve_server = "1.1.1.1";
            }

            // Change to websocket-upgrade (override http defaults)
            if (newType === "websocket-upgrade") {
                if (!this.monitor.url || this.monitor.url === defaultValueList.http.url) {
                    this.monitor.url = defaultValueList["websocket-upgrade"].url;
                }

                if (
                    !this.monitor.accepted_statuscodes ||
                    (this.monitor.accepted_statuscodes.length === 1 &&
                        this.monitor.accepted_statuscodes[0] === defaultValueList.http.accepted_statuscodes)
                ) {
                    this.monitor.accepted_statuscodes = defaultValueList["websocket-upgrade"].accepted_statuscodes;
                }
            }

            // Change to http (override websocket-upgrade defaults)
            // Because user may see wss:// and default to http code 1000, which is strange for http monitor.
            if (["http", "keyword", "real-browser"].includes(newType)) {
                if (!this.monitor.url || this.monitor.url === defaultValueList["websocket-upgrade"].url) {
                    this.monitor.url = defaultValueList.http.url;
                }

                if (
                    !this.monitor.accepted_statuscodes ||
                    (this.monitor.accepted_statuscodes.length === 1 &&
                        this.monitor.accepted_statuscodes[0] ===
                            defaultValueList["websocket-upgrade"].accepted_statuscodes)
                ) {
                    this.monitor.accepted_statuscodes = defaultValueList.http.accepted_statuscodes;
                }
            }

            if (this.monitor.type === "push") {
                if (!this.monitor.pushToken) {
                    // ideally this would require checking if the generated token is already used
                    // it's very unlikely to get a collision though (62^32 ~ 2.27265788 * 10^57 unique tokens)
                    this.monitor.pushToken = genSecret(pushTokenLength);
                }
            }

            // NTP servers may rate-limit frequent queries; default to 5 minutes
            if (this.monitor.type === "ntp" && (oldType || this.isAdd)) {
                this.monitor.interval = 300;
            }

            // Set default port for DNS if not already defined
            if (
                !this.monitor.port ||
                this.monitor.port === "53" ||
                this.monitor.port === "1812" ||
                this.monitor.port === "123" ||
                this.monitor.port === "22"
            ) {
                if (this.monitor.type === "dns") {
                    this.monitor.port = "53";
                } else if (this.monitor.type === "radius") {
                    this.monitor.port = "1812";
                } else if (this.monitor.type === "snmp") {
                    this.monitor.port = "161";
                } else if (this.monitor.type === "ntp") {
                    this.monitor.port = "123";
                } else if (this.monitor.type === "sftp") {
                    this.monitor.port = "22";
                } else if (this.monitor.type === "globalping" && this.monitor.subtype === "ping") {
                    this.monitor.port = "80";
                } else {
                    this.monitor.port = undefined;
                }
            }

            // Set a default timeout if the monitor type has changed or if it's a new monitor
            if (oldType || this.isAdd) {
                if (this.monitor.type === "snmp") {
                    // snmp is not expected to be executed via the internet => we can choose a lower default timeout
                    this.monitor.timeout = 5;
                } else if (this.monitor.type === "ping") {
                    this.monitor.timeout = 10;
                } else if (this.monitor.type === "kafka-producer") {
                    this.monitor.timeout = 1;
                } else {
                    this.monitor.timeout = 48;
                }
            }

            // Set default SNMP version
            if (!this.monitor.snmpVersion) {
                this.monitor.snmpVersion = "2c";
            }

            // Set default jsonPath
            if (!this.monitor.jsonPath) {
                this.monitor.jsonPath = "$";
            }

            // Set default condition for jsonPathOperator
            if (!this.monitor.jsonPathOperator) {
                this.monitor.jsonPathOperator = "==";
            }

            // Get the game list from server
            if (this.monitor.type === "gamedig") {
                this.$root.getSocket().emit("getGameList", (res) => {
                    if (res.ok) {
                        this.gameList = res.gameList;
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
            }

            // Set default database connection string if empty or it is a template from another database monitor type
            for (let monitorType in this.connectionStringTemplates) {
                if (this.monitor.type === monitorType) {
                    let isTemplate = false;
                    for (let key in this.connectionStringTemplates) {
                        if (this.monitor.databaseConnectionString === this.connectionStringTemplates[key]) {
                            isTemplate = true;
                            break;
                        }
                    }
                    if (!this.monitor.databaseConnectionString || isTemplate) {
                        this.monitor.databaseConnectionString = this.connectionStringTemplates[monitorType];
                    }
                    break;
                }
            }

            // Reset conditions since condition variables likely change:
            if (oldType && newType !== oldType) {
                this.monitor.conditions = [];
            }
        },

        "monitor.subtype"(newSubtype, oldSubtype) {
            if (!oldSubtype && !this.monitor.protocol) {
                if (newSubtype === "ping") {
                    this.monitor.protocol = "ICMP";
                } else if (newSubtype === "dns") {
                    this.monitor.protocol = "UDP";
                } else if (newSubtype === "http") {
                    this.monitor.protocol = null;
                }
            }

            if (!oldSubtype && this.monitor.port === undefined) {
                if (newSubtype === "dns") {
                    this.monitor.port = "53";
                }
            }

            if (oldSubtype && newSubtype !== oldSubtype) {
                if (newSubtype === "ping") {
                    this.monitor.protocol = "ICMP";
                    this.monitor.port = "80";
                } else if (newSubtype === "dns") {
                    this.monitor.protocol = "UDP";
                    this.monitor.port = "53";
                } else if (newSubtype === "http") {
                    this.monitor.protocol = null;
                }
            }

            if (newSubtype === "http") {
                if (this.monitor.keyword) {
                    this.monitor.responsecheck = "keyword";
                } else if (this.monitor.expectedValue) {
                    this.monitor.responsecheck = "json-query";
                } else {
                    this.monitor.responsecheck = null;
                }
            }
        },

        "monitor.responsecheck"(newSubtype) {
            if (newSubtype !== "keyword") {
                this.monitor.keyword = null;
            }
            if (newSubtype !== "json-query") {
                this.monitor.expectedValue = null;
            }
        },

        currentGameObject(newGameObject, previousGameObject) {
            if (!this.monitor.port || (previousGameObject && previousGameObject.options.port === this.monitor.port)) {
                this.monitor.port = newGameObject.options.port;
            }
            this.monitor.game = newGameObject.keys[0];
        },

        "monitor.ignoreTls"(newVal) {
            if (newVal) {
                this.monitor.expiryNotification = false;
            }
        },
    },
    beforeUnmount() {
        // The domain check is debounced and answered asynchronously, so it must not outlive the page
        this.unmounted = true;
        clearTimeout(this.checkDomainDebounce);
    },
    mounted() {
        this.init();
        this.$root.getSocket().emit("getEscalationPolicies", (res) => {
            this.escalationPolicies = res.ok ? res.policies : [];
        });

        let acceptedStatusCodeOptions = ["100-199", "200-299", "300-399", "400-499", "500-599"];

        let acceptedWebsocketCodeOptions = [];

        let dnsresolvetypeOptions = ["A", "AAAA", "CAA", "CNAME", "MX", "NS", "PTR", "SOA", "SRV", "TXT"];
        const globalpingdnsresolvetypeoptions = [
            "A",
            "AAAA",
            "ANY",
            "CNAME",
            "DNSKEY",
            "DS",
            "HTTPS",
            "MX",
            "NS",
            "NSEC",
            "PTR",
            "RRSIG",
            "SOA",
            "SRV",
            "SVCB",
            "TXT",
        ];

        let kafkaSaslMechanismOptions = ["None", "plain", "scram-sha-256", "scram-sha-512", "aws"];

        for (let i = 100; i <= 999; i++) {
            acceptedStatusCodeOptions.push(i.toString());
        }

        for (let i = 1000; i <= 4999; i++) {
            acceptedWebsocketCodeOptions.push(i.toString());
        }

        this.acceptedWebsocketCodeOptions = acceptedWebsocketCodeOptions;
        this.acceptedStatusCodeOptions = acceptedStatusCodeOptions;
        this.dnsresolvetypeOptions = dnsresolvetypeOptions;
        this.globalpingdnsresolvetypeoptions = globalpingdnsresolvetypeoptions;
        this.kafkaSaslMechanismOptions = kafkaSaslMechanismOptions;
    },
    methods: {
        /**
         * @param {string} type Monitor type
         * @returns {void}
         */
        chooseKind(type) {
            this.otherType = false;
            this.monitor.type = type;
        },

        loadPM2ProcessList() {
            this.pm2ProcessLoading = true;
            this.pm2ProcessError = "";

            this.$root.getSocket().emit("getPM2ProcessList", (res) => {
                this.pm2ProcessLoading = false;

                if (!res.ok) {
                    this.pm2ProcessOptions = [];
                    this.pm2ProcessError = res.msg || "Unable to query PM2 process list.";
                    return;
                }

                this.pm2ProcessOptions = (res.processList || []).map((item) => {
                    return {
                        id: item.id,
                        name: item.name,
                        status: item.status,
                    };
                });

                const selectedProcess = this.pm2ProcessOptions.find(
                    (item) =>
                        item.id === this.monitor.system_service_name || item.name === this.monitor.system_service_name
                );

                // Convert a legacy numeric id to the stable process name without replacing a missing saved target.
                if (selectedProcess) {
                    this.monitor.system_service_name = selectedProcess.name;
                }
            });
        },

        /**
         * Initialize the edit monitor form
         * @returns {void}
         */
        init() {
            if (this.isAdd) {
                this.monitor = {
                    ...monitorDefaults,
                    options: {},
                    ping_count: 3,
                    ping_numeric: true,
                    packetSize: 56,
                    ping_per_request_timeout: 2,
                };
                // Link from a server page
                if (this.$route.query.type === "server-metric") {
                    this.monitor.type = "server-metric";
                    this.monitor.url = "";
                    this.monitor.options = {
                        ...FIRST_OPTIONS["server-metric"],
                        serverId: Number(this.$route.query.server) || null,
                    };
                    this.typeOfOptions = "server-metric";
                }

                if (this.$root.proxyList && !this.monitor.proxyId) {
                    const proxy = this.$root.proxyList.find((proxy) => proxy.default);

                    if (proxy) {
                        this.monitor.proxyId = proxy.id;
                    }
                }

                for (let i = 0; i < this.$root.notificationList.length; i++) {
                    if (this.$root.notificationList[i].isDefault === true) {
                        this.monitor.notificationIDList[this.$root.notificationList[i].id] = true;
                    }
                }
            } else if (this.isEdit || this.isClone) {
                this.$root.getSocket().emit("getMonitor", this.$route.params.id, (res) => {
                    if (res.ok) {
                        if (this.isClone) {
                            // Reset push token for cloned monitors
                            if (res.monitor.type === "push") {
                                res.monitor.pushToken = undefined;
                            }
                        }

                        this.typeOfOptions = res.monitor.type;
                        this.$root.getSocket().emit("getSlowSuggestion", res.monitor.id, (reply) => {
                            this.slowAverage = reply.ok ? reply.average : null;
                        });
                        this.monitor = { ...res.monitor, options: res.monitor.options ?? {} };

                        if (this.isClone) {
                            /*
                             * Cloning a monitor will include properties that can not be posted to backend
                             * as they are not valid columns in the SQLite table.
                             */
                            this.monitor.id = undefined; // Remove id when cloning as we want a new id
                            this.monitor.includeSensitiveData = undefined;
                            this.monitor.maintenance = undefined;
                            // group monitor fields
                            this.monitor.childrenIDs = undefined;
                            this.monitor.forceInactive = undefined;
                            this.monitor.path = undefined;
                            this.monitor.pathName = undefined;
                            this.monitor.screenshot = undefined;

                            this.monitor.name = this.$t("cloneOf", [this.monitor.name]);
                            this.$refs.tagsManager.newTags = this.monitor.tags.map((monitorTag) => {
                                return {
                                    id: monitorTag.tag_id,
                                    name: monitorTag.name,
                                    color: monitorTag.color,
                                    value: monitorTag.value,
                                    new: true,
                                };
                            });
                            this.monitor.tags = undefined;
                        }

                        if (this.monitor.type === "globalping" && this.monitor.subtype === "http") {
                            if (this.monitor.keyword) {
                                this.monitor.responsecheck = "keyword";
                            } else if (this.monitor.expectedValue) {
                                this.monitor.responsecheck = "json-query";
                            } else {
                                this.monitor.responsecheck = null;
                            }
                        }

                        // Handling for monitors that are created before 1.7.0
                        if (this.monitor.retryInterval === 0) {
                            this.monitor.retryInterval = this.monitor.interval;
                        }
                        // Handling for monitors that are missing/zeroed timeout
                        if (!this.monitor.timeout) {
                            if (this.monitor.type === "ping") {
                                // set to default
                                this.monitor.timeout = 10;
                            } else {
                                this.monitor.timeout = ~~(this.monitor.interval * 8) / 10;
                            }
                        }

                        if (this.monitor.type === "pm2") {
                            this.loadPM2ProcessList();
                        }
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
            }

            this.draftGroupName = null;
        },

        addKafkaProducerBroker(newBroker) {
            this.monitor.kafkaProducerBrokers.push(newBroker);
        },

        addRabbitmqNode(newNode) {
            this.monitor.rabbitmqNodes.push(newNode);
        },

        addAcceptedStatusCode(newCode) {
            this.monitor.accepted_statuscodes.push(newCode);
        },

        /**
         * Validate form input
         * @returns {boolean} Is the form input valid?
         */
        isInputValid() {
            if (this.monitor.body && (!this.monitor.httpBodyEncoding || this.monitor.httpBodyEncoding === "json")) {
                try {
                    JSON.parse(this.monitor.body);
                } catch (err) {
                    toast.error(this.$t("BodyInvalidFormatBecause", { error: err.message }));
                    return false;
                }
            }
            if (this.monitor.headers) {
                try {
                    JSON.parse(this.monitor.headers);
                } catch (err) {
                    toast.error(this.$t("HeadersInvalidFormatBecause", { error: err.message }));
                    return false;
                }
            }
            if (this.monitor.type === "docker") {
                if (this.monitor.docker_host == null) {
                    toast.error(this.$t("DockerHostRequired"));
                    return false;
                }
            }

            if (this.monitor.type === "rabbitmq") {
                if (this.monitor.rabbitmqNodes.length === 0) {
                    toast.error(this.$t("rabbitmqNodesRequired"));
                    return false;
                }
                if (
                    !this.monitor.rabbitmqNodes.every(
                        (node) => node.startsWith("http://") || node.startsWith("https://")
                    )
                ) {
                    toast.error(this.$t("rabbitmqNodesInvalid"));
                    return false;
                }
            }

            // Validate MQTT WebSocket Path pattern if present
            if (this.monitor.type === "mqtt" && this.monitor.mqttWebsocketPath) {
                const pattern = /^\/[A-Za-z0-9-_&()*+]*$/;
                if (!pattern.test(this.monitor.mqttWebsocketPath)) {
                    toast.error(this.$t("mqttWebsocketPathInvalid"));
                    return false;
                }
            }

            // Validate Globalping location if present
            if (this.monitor.type === "globalping" && this.monitor.location) {
                if (this.monitor.location.includes(",")) {
                    toast.error(this.$t("GlobalpingMultipleLocationsError"));
                    return false;
                }
            }

            // Validate hostname field input for various monitors
            if (
                ["dns", "port", "ping", "steam", "gamedig", "radius", "tailscale-ping", "smtp", "snmp", "ntp"].includes(
                    this.monitor.type
                ) &&
                this.monitor.hostname
            ) {
                let hostname = this.monitor.hostname.trim();

                if (this.monitor.type === "dns" && this.monitor.dns_resolve_type !== "PTR" && isIP(hostname)) {
                    toast.error(this.$t("hostnameCannotBeIP"));
                    return false;
                }

                // Root zone "." is valid for DNS but not recognized by isFQDN
                const isRootZone = this.monitor.type === "dns" && hostname === ".";
                if (
                    !isRootZone &&
                    !isFQDN(hostname, {
                        allow_wildcard: this.monitor.type === "dns",
                        require_tld: false,
                        allow_underscores: true,
                        allow_trailing_dot: true,
                    }) &&
                    !isIP(hostname)
                ) {
                    if (this.monitor.type === "dns") {
                        toast.error(this.$t("invalidDNSHostname"));
                    } else {
                        toast.error(this.$t("invalidHostnameOrIP"));
                    }
                    return false;
                }
            }

            // monitor type : url protocol restrictions
            // null is no restriction, as long as it is able to be parsed by new URL()
            const acceptList = {
                http: ["http:", "https:"],
                keyword: ["http:", "https:"],
                "json-query": ["http:", "https:"],
                "websocket-upgrade": ["ws:", "wss:"],
                "real-browser": null,
                mqtt: ["mqtt:", "mqtts:", "ws:", "wss:"],
            };

            if (this.monitor.type in acceptList) {
                const allowedProtocols = acceptList[this.monitor.type];

                try {
                    let url;

                    // Special handling for MQTT, because it was wrongly used hostname field to store the URL.
                    if (this.monitor.type === "mqtt") {
                        url = new URL(this.monitor.hostname);
                    } else {
                        url = new URL(this.monitor.url);
                    }

                    if (allowedProtocols && !allowedProtocols.includes(url.protocol)) {
                        console.log(url);
                        toast.error(this.$t("invalidURL"));
                        return false;
                    }

                    // No empty hostname (mainly for non-http/ws URLs)
                    if (!url.host) {
                        toast.error(this.$t("invalidURL"));
                        return false;
                    }
                } catch (e) {
                    toast.error(this.$t("invalidURL"));
                    return false;
                }
            }

            return true;
        },

        /**
         * Run the check once, without saving
         * @returns {void}
         */
        test() {
            if (!this.isInputValid()) {
                return;
            }
            this.testing = true;
            this.testResult = null;
            this.$root.getSocket().emit("testMonitor", this.monitor, (res) => {
                this.testing = false;
                this.testResult = res.ok ? res : { up: false, message: res.msg, ping: null };
            });
        },

        resetToken() {
            this.monitor.pushToken = genSecret(pushTokenLength);
        },

        handleIntervalConfirm() {
            this.lowIntervalConfirmation.confirmed = true;
            this.submit();
        },

        /**
         * Submit the form data for processing
         * @returns {Promise<void>}
         */
        async submit() {
            this.processing = true;

            // Check user has confirmed use of low interval value. Only
            // do this if the interval value has changed since last save.
            if (
                this.lowIntervalConfirmation.editedValue &&
                (this.monitor.interval < 20 || this.monitor.retryInterval < 20) &&
                !this.lowIntervalConfirmation.confirmed
            ) {
                // The dialog will then re-call submit
                this.$refs.confirmLowIntervalValue.show();
                this.processing = false;
                return;
            }

            if (!this.monitor.name) {
                this.monitor.name = this.defaultFriendlyName;
            }

            // If retries are disabled, the retry interval input is hidden; ensure it stays valid for backend validation.
            if (!this.monitor.maxretries && (!Number.isFinite(Number(this.monitor.retryInterval)) || Number(this.monitor.retryInterval) < this.minInterval)) {
                this.monitor.retryInterval = Math.max(Number(this.monitor.interval) || 60, this.minInterval);
            }

            if (!this.isInputValid()) {
                this.processing = false;
                return;
            }

            this.lowIntervalConfirmation.confirmed = false;
            this.lowIntervalConfirmation.editedValue = false;

            // Beautify the JSON format (only if httpBodyEncoding is not set or === json)
            if (this.monitor.body && (!this.monitor.httpBodyEncoding || this.monitor.httpBodyEncoding === "json")) {
                this.monitor.body = JSON.stringify(JSON.parse(this.monitor.body), null, 4);
            }

            const monitorTypesWithEncodingAllowed = ["http", "keyword", "json-query"];
            if (this.monitor.type && !monitorTypesWithEncodingAllowed.includes(this.monitor.type)) {
                this.monitor.httpBodyEncoding = null;
            }

            if (this.monitor.headers) {
                this.monitor.headers = JSON.stringify(JSON.parse(this.monitor.headers), null, 4);
            }

            if (this.monitor.hostname) {
                this.monitor.hostname = this.monitor.hostname.trim();
            }

            if (this.monitor.url) {
                this.monitor.url = this.monitor.url.trim();
            }

            if (["system-service", "pm2"].includes(this.monitor.type) && this.monitor.system_service_name) {
                this.monitor.system_service_name = this.monitor.system_service_name.trim();
            }

            if (this.monitor.databaseConnectionString) {
                this.monitor.databaseConnectionString = this.monitor.databaseConnectionString.trim();
            }

            if (this.monitor.type === "oracledb") {
                if (this.monitor.basic_auth_user) {
                    this.monitor.basic_auth_user = this.monitor.basic_auth_user.trim();
                }

                if (this.monitor.basic_auth_pass) {
                    this.monitor.basic_auth_pass = this.monitor.basic_auth_pass.trim();
                }
            }

            let createdNewParent = false;

            if (this.draftGroupName && this.monitor.parent === -1) {
                // Create Monitor with name of draft group
                const res = await new Promise((resolve) => {
                    this.$root.add(
                        {
                            ...monitorDefaults,
                            type: "group",
                            name: this.draftGroupName,
                            interval: this.monitor.interval,
                            active: false,
                        },
                        resolve
                    );
                });

                if (res.ok) {
                    createdNewParent = true;
                    this.monitor.parent = res.monitorID;
                } else {
                    this.$root.toastError(res.msg);
                    this.processing = false;
                    return;
                }
            }

            if (this.isAdd || this.isClone) {
                this.$root.add(this.monitor, async (res) => {
                    if (res.ok) {
                        await this.$refs.tagsManager.submit(res.monitorID);

                        // Start the new parent monitor after edit is done
                        if (createdNewParent) {
                            await this.startParentGroupMonitor();
                        }
                        this.processing = false;
                        this.$router.push("/dashboard/" + res.monitorID);
                    } else {
                        this.processing = false;
                    }

                    this.$root.toastRes(res);
                });
            } else {
                await this.$refs.tagsManager.submit(this.monitor.id);

                this.$root.getSocket().emit("editMonitor", this.monitor, (res) => {
                    this.processing = false;
                    this.$root.toastRes(res);
                    this.init();

                    // Start the new parent monitor after edit is done
                    if (createdNewParent) {
                        this.startParentGroupMonitor();
                    }
                });
            }
        },

        async startParentGroupMonitor() {
            await sleep(2000);
            await this.$root.getSocket().emit("resumeMonitor", this.monitor.parent, () => {});
        },

        /**
         * Added a Notification Event
         * Enable it if the notification is added in EditMonitor.vue
         * @param {number} id ID of notification to add
         * @returns {void}
         */
        addedNotification(id) {
            this.monitor.notificationIDList[id] = true;
        },

        /**
         * Added a Proxy Event
         * Enable it if the proxy is added in EditMonitor.vue
         * @param {number} id ID of proxy to add
         * @returns {void}
         */
        addedProxy(id) {
            this.monitor.proxyId = id;
        },

        /**
         * Added a Docker Host Event
         * Enable it if the Docker Host is added in EditMonitor.vue
         * @param {number} id ID of docker host
         * @returns {void}
         */
        addedDockerHost(id) {
            this.monitor.docker_host = id;
        },

        /**
         * Adds a draft group.
         * @param {string} draftGroupName The name of the draft group.
         * @returns {void}
         */
        addedDraftGroup(draftGroupName) {
            this.draftGroupName = draftGroupName;
            this.monitor.parent = -1;
        },

        // Clamp timeout
        clampTimeout(timeout) {
            // limit to 80% of interval, narrowly avoiding epsilon bug
            const maxTimeout = ~~(this.monitor.interval * 8) / 10;
            const clamped = Math.max(0, Math.min(timeout, maxTimeout));

            // 0 will be treated as 80% of interval
            return Number.isFinite(clamped) ? clamped : maxTimeout;
        },

        calculatePingInterval() {
            // If monitor.type is not "ping", simply return the configured interval
            if (this.monitor.type !== "ping") {
                return this.monitor.interval;
            }

            // Calculate the maximum theoretical time needed if every ping request times out
            const theoreticalTotal = this.monitor.ping_count * this.monitor.ping_per_request_timeout;

            // The global timeout (aka deadline) forces ping to terminate, so the effective limit
            // is the smaller value between deadline and theoreticalTotal
            const effectiveLimit = Math.min(this.monitor.timeout, theoreticalTotal);

            // Add a 10% margin to the effective limit to ensure proper handling
            const adjustedLimit = Math.ceil(effectiveLimit * 1.1);

            // If the calculated limit is lower than the minimum allowed interval, use the minimum interval
            if (adjustedLimit < this.minInterval) {
                return this.minInterval;
            }

            return adjustedLimit;
        },

        finishUpdateInterval() {
            if (this.monitor.type === "ping") {
                // Calculate the minimum required interval based on ping configuration
                const calculatedPingInterval = this.calculatePingInterval();

                // If the configured interval is too small, adjust it to the minimum required value
                if (this.monitor.interval < calculatedPingInterval) {
                    this.monitor.interval = calculatedPingInterval;

                    // Notify the user that the interval has been automatically adjusted
                    toast.info(this.$t("pingIntervalAdjustedInfo"));
                }
            } else {
                // Update timeout if it is greater than the clamp timeout
                let clampedValue = this.clampTimeout(this.monitor.interval);
                if (this.monitor.timeout > clampedValue) {
                    this.monitor.timeout = clampedValue;
                }
            }
        },

        // Check Domain
        // Do nothing if not checked
        checkDomain() {
            if (this.checkDomainDebounce != null) {
                clearTimeout(this.checkDomainDebounce);
            }

            if (!this.showDomainExpiryNotification) {
                this.domainExpiryUnsupportedReason = null;
                return;
            }

            this.checkDomainDebounce = setTimeout(() => {
                const { type, url, hostname, grpcUrl } = this.monitor;
                const data = {
                    type,
                    url,
                    hostname,
                    grpcUrl,
                };

                this.$root.getSocket().emit("checkDomain", data, (res) => {
                    if (this.unmounted) {
                        return;
                    }

                    if (!res.ok) {
                        this.domainExpiryUnsupportedReason = res.msgi18n ? this.$t(res.msg, res.meta) : res.msg;
                    } else {
                        this.domainExpiryUnsupportedReason = null;
                    }
                });
            }, 500);
        },
    },
};
</script>

<style scoped>
.ui-edit-monitor h4 {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-monitor-form {
    max-width: 62rem;
}

.ui-monitor-form__presets {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
}

.ui-monitor-form__preset {
    padding: 0.1875rem 0.625rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-pill);
    background: transparent;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}

.ui-monitor-form__preset:hover {
    border-color: var(--border-strong);
    color: var(--text-primary);
}

.ui-monitor-form__preset--active {
    border-color: var(--color-accent-500);
    color: var(--color-accent-400);
}

.ui-monitor-form__bar {
    position: sticky;
    bottom: 0;
    z-index: 10;
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin: var(--space-4) calc(var(--space-4) * -1) 0;
    padding: var(--space-3) var(--space-4);
    border-top: 1px solid var(--border-subtle);
    background-color: color-mix(in srgb, var(--surface-base) 92%, transparent);
    backdrop-filter: blur(6px);
}

.ui-monitor-form__subheading {
    margin: 1.5rem 0 0.75rem;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-monitor-form__switch-row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    flex-wrap: wrap;
}

.ui-monitor-form__inline-link {
    font-size: 0.8125rem;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-monitor-form__inline-link:hover {
    text-decoration: underline;
}

.ui-editmonitor__btn-group {
    display: flex;
    gap: 0.5rem;
    width: 100%;
}

.ui-editmonitor__btn-group :deep(.ui-btn) {
    flex: 1;
}

.ui-monitor-form__kinds {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: var(--space-2);
}

.ui-monitor-form__kind {
    display: grid;
    gap: var(--space-1);
    justify-items: start;
    align-content: start;
    padding: var(--space-3);
    font: inherit;
    text-align: left;
    color: var(--text-primary);
    background-color: var(--surface-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    cursor: pointer;
}

.ui-monitor-form__kind:hover {
    background-color: var(--surface-hover);
}

.ui-monitor-form__kind[aria-pressed="true"] {
    border-color: var(--color-accent-500);
    box-shadow: inset 0 0 0 1px var(--color-accent-500);
}

.ui-monitor-form__kind-name {
    font-weight: 500;
}

.ui-monitor-form__kind-help {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-monitor-form__summary {
    margin: 0;
    max-width: 65ch;
    color: var(--text-primary);
}

.ui-monitor-form__result {
    display: flex;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-3);
    color: var(--text-primary);
    border: 1px solid var(--color-up);
    border-radius: var(--radius-control);
    overflow-wrap: anywhere;
}

.ui-monitor-form__result--down {
    border-color: var(--color-down);
}
</style>
