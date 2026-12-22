<template>
    <div class="ui-team">
        <section>
            <div class="ui-team__head">
                <h3 class="ui-team__title">{{ $t("People") }}</h3>
                <AppButton size="sm" :disabled="!people" @click="edit(null)">
                    <template #icon><font-awesome-icon icon="plus" /></template>
                    {{ $t("Add person") }}
                </AppButton>
            </div>
            <p class="ui-team__help">{{ $t("teamHelp") }}</p>
            <Skeleton v-if="!people && !loadError" height="8rem" />
            <p v-else-if="loadError" class="ui-team__error" role="alert">
                {{ loadError }}
                <AppButton size="sm" variant="secondary" @click="load">{{ $t("Try again") }}</AppButton>
            </p>
            <ul v-else class="ui-team__people">
                <li v-for="person in people" :key="person.id">
                    <div class="ui-team__who">
                        <strong>{{ person.name || person.username }}</strong>
                        <span>{{ person.username }}</span>
                    </div>
                    <div class="ui-team__may">
                        <AppBadge>{{ person.isOwner ? $t("teamOwner") : $t(`role-${person.role}`) }}</AppBadge>
                        <span>{{ person.brands ? person.brands.join(", ") : $t("teamAllBrands") }}</span>
                    </div>
                    <div v-if="!person.isOwner && person.id !== accountId" class="ui-team__buttons">
                        <AppButton size="sm" variant="secondary" @click="edit(person)">{{ $t("Edit") }}</AppButton>
                        <AppButton size="sm" variant="danger" @click="askRemove(person)">{{ $t("Remove") }}</AppButton>
                    </div>
                </li>
            </ul>
        </section>

        <section>
            <h3 class="ui-team__title">{{ $t("Audit log") }}</h3>
            <p class="ui-team__help">{{ $t("auditHelp") }}</p>
            <Skeleton v-if="!entries" height="8rem" />
            <EmptyState v-else-if="entries.length === 0" icon="list" :title="$t('auditEmpty')" />
            <template v-else>
                <div class="ui-team__scroll">
                    <table class="ui-team__log">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("Time") }}</th>
                                <th scope="col">{{ $t("Person") }}</th>
                                <th scope="col">{{ $t("Action") }}</th>
                                <th scope="col">{{ $t("auditTarget") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="entry in entries" :key="entry.id">
                                <td>{{ $root.datetime(entry.at) }}</td>
                                <td>{{ entry.actor }}</td>
                                <td>{{ words(entry.action) }}</td>
                                <td>{{ entry.target }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <AppButton v-if="nextBefore" size="sm" variant="secondary" @click="loadAudit(nextBefore)">
                    {{ $t("Show older") }}
                </AppButton>
            </template>
        </section>

        <AppDialog v-model="open" size="md">
            <template #title>{{ draft.id ? $t("teamEdit", { name: draft.name }) : $t("Add person") }}</template>
            <form id="team-form" class="ui-team__form" @submit.prevent="save">
                <template v-if="!draft.id">
                    <AppInput v-model="draft.name" :label="$t('Name')" required maxlength="100" autocomplete="off" />
                    <AppInput
                        v-model="draft.username"
                        :label="$t('Username')"
                        :help="$t('teamUsernameHelp')"
                        required
                        pattern="[A-Za-z0-9._]{3,30}"
                        autocomplete="off"
                    />
                    <AppInput v-model="draft.email" type="email" :label="$t('teamEmail')" autocomplete="off" />
                    <AppInput
                        v-model="draft.password"
                        type="password"
                        :label="$t('teamPassword')"
                        :help="$t('teamPasswordHelp')"
                        required
                        minlength="8"
                        maxlength="128"
                        autocomplete="new-password"
                    />
                </template>
                <AppSelect v-model="draft.role" :label="$t('Role')" :options="roleOptions" />
                <p class="ui-team__help">{{ $t(`roleHelp-${draft.role}`) }}</p>
                <template v-if="draft.role !== 'admin'">
                    <AppSwitch v-model="draft.limited" :disabled="brands.length === 0">
                        {{ $t("teamLimit") }}
                    </AppSwitch>
                    <p v-if="brands.length === 0" class="ui-team__help">{{ $t("teamNoBrands") }}</p>
                    <fieldset v-if="draft.limited" class="ui-team__brands">
                        <legend>{{ $t("teamBrands") }}</legend>
                        <AppCheckbox
                            v-for="brand in brands"
                            :key="brand"
                            :model-value="draft.brands.includes(brand)"
                            @update:model-value="toggle(brand, $event)"
                        >
                            {{ brand }}
                        </AppCheckbox>
                    </fieldset>
                    <p v-if="draft.limited" class="ui-team__help">{{ $t("teamLimitHelp") }}</p>
                </template>
                <p v-if="error" class="ui-team__error" role="alert">{{ error }}</p>
            </form>
            <template #footer>
                <AppButton variant="secondary" @click="open = false">{{ $t("Cancel") }}</AppButton>
                <AppButton type="submit" form="team-form" :loading="saving">{{ $t("Save") }}</AppButton>
            </template>
        </AppDialog>

        <Confirm ref="confirmRemove" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="remove">
            {{ $t("teamRemoveMsg", { name: removing?.name }) }}
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../Confirm.vue";

export default {
    components: { Confirm },
    data() {
        return {
            people: null,
            brands: [],
            accountId: null,
            loadError: "",
            entries: null,
            nextBefore: null,
            open: false,
            saving: false,
            error: "",
            removing: null,
            draft: { role: "viewer", brands: [] },
        };
    },
    computed: {
        roleOptions() {
            return ["admin", "member", "viewer", "notify"].map((value) => ({ value, label: this.$t(`role-${value}`) }));
        },
    },
    mounted() {
        this.load();
        this.loadAudit();
    },
    methods: {
        load() {
            this.loadError = "";
            this.$root.getSocket().emit("getTeam", (res) => {
                if (res.ok) {
                    Object.assign(this, { people: res.people, brands: res.brands, accountId: res.accountId });
                } else {
                    this.loadError = res.msg;
                }
            });
        },
        loadAudit(before = null) {
            this.$root.getSocket().emit("getAuditLog", before, (res) => {
                if (!res.ok) {
                    this.entries ??= [];
                    this.$root.toastError(res.msg);
                    return;
                }
                this.entries = before ? [...this.entries, ...res.entries] : res.entries;
                this.nextBefore = res.nextBefore;
            });
        },
        edit(person) {
            this.error = "";
            this.draft = {
                id: person?.id,
                name: person?.name ?? "",
                username: "",
                email: "",
                password: "",
                role: person?.role ?? "viewer",
                limited: Boolean(person?.brands),
                brands: [...(person?.brands ?? [])],
            };
            this.open = true;
        },
        toggle(brand, on) {
            this.draft.brands = on ? [...this.draft.brands, brand] : this.draft.brands.filter((name) => name !== brand);
        },
        save() {
            const { limited, ...input } = this.draft;
            input.brands = limited && input.role !== "admin" ? input.brands : null;
            this.saving = true;
            this.$root.getSocket().emit(input.id ? "editTeamMember" : "addTeamMember", input, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.open = false;
                    this.load();
                    this.loadAudit();
                } else {
                    this.error = res.msg;
                }
            });
        },
        askRemove(person) {
            this.removing = person;
            this.$refs.confirmRemove.show();
        },
        remove() {
            this.$root.getSocket().emit("removeTeamMember", { id: this.removing.id }, (res) => {
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                }
                this.load();
                this.loadAudit();
            });
        },
        /**
         * @param {string} action Event name, such as deleteStatusPage
         * @returns {string} The same in words, such as "Delete status page"
         */
        words(action) {
            const text = action.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
            return text.charAt(0).toUpperCase() + text.slice(1);
        },
    },
};
</script>

<style scoped>
.ui-team {
    display: grid;
    gap: var(--space-6);
    min-width: 0;
}

.ui-team > section {
    min-width: 0;
}

.ui-team__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-team__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-team__help {
    max-width: 65ch;
    margin: var(--space-1) 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-team__people {
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-team__people li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) 0;
}

.ui-team__people li + li {
    border-top: 1px solid var(--border-subtle);
}

.ui-team__who {
    display: grid;
    flex: 1 1 10rem;
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-team__who span,
.ui-team__may span:last-child {
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-team__may {
    display: flex;
    flex: 2 1 14rem;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-team__buttons {
    display: flex;
    gap: var(--space-2);
}

@media (min-width: 768px) {
    .ui-team__people {
        display: grid;
        grid-template-columns: 1fr 1.5fr auto;
    }

    .ui-team__people li {
        display: grid;
        grid-template-columns: subgrid;
        grid-column: 1 / -1;
    }
}

.ui-team__scroll {
    margin-bottom: var(--space-3);
    overflow-x: auto;
}

.ui-team__log {
    width: 100%;
    font-size: var(--text-size-body-sm);
    font-variant-numeric: tabular-nums;
}

.ui-team__log th,
.ui-team__log td {
    padding: var(--space-2) var(--space-3) var(--space-2) 0;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-team__log th {
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-team__form {
    display: grid;
    gap: var(--space-3);
}

.ui-team__brands {
    display: grid;
    gap: var(--space-2);
}

.ui-team__brands legend {
    font-size: var(--text-size-body-sm);
    font-weight: 500;
}

.ui-team__error {
    margin: 0;
    color: var(--color-down);
}
</style>
