<template>
    <section>
        <div class="ui-oncall__head">
            <h3 class="ui-oncall__title">{{ $t("On call") }}</h3>
            <AppButton v-if="people" size="sm" variant="secondary" @click="edit">
                {{ rota.members.length > 0 ? $t("Edit") : $t("onCallSetUp") }}
            </AppButton>
        </div>
        <p class="ui-oncall__help">{{ $t("onCallHelp") }}</p>
        <Skeleton v-if="!people" height="5rem" />
        <EmptyState
            v-else-if="rota.members.length === 0"
            icon="user"
            :title="$t('onCallOff')"
            :description="$t('onCallOffText')"
        />
        <AppCard v-else>
            <p class="ui-oncall__now">
                <strong>{{ current ? $t("onCallNow", { name: nameOf(current) }) : $t("onCallNobody") }}</strong>
            </p>
            <p class="ui-oncall__help">{{ $t("onCallWidens", { minutes: rota.everyoneAfterMinutes }) }}</p>
            <h4>{{ $t("onCallTurns") }}</h4>
            <ul>
                <li v-for="shift in shifts" :key="shift.from">
                    <span>{{ nameOf(shift.accountId) }}</span>
                    <span>{{ span(shift) }}</span>
                </li>
            </ul>
            <template v-if="covers.length > 0">
                <h4>{{ $t("onCallCovers") }}</h4>
                <ul>
                    <li v-for="stand in covers" :key="`${stand.accountId}${stand.from}`">
                        <span>{{ nameOf(stand.accountId) }}</span>
                        <span>{{ span(stand) }}</span>
                        <AppButton size="sm" variant="secondary" :disabled="saving" @click="removeCover(stand)">
                            {{ $t("Remove") }}
                        </AppButton>
                    </li>
                </ul>
            </template>
            <AppButton size="sm" variant="secondary" @click="addCover">{{ $t("onCallAddCover") }}</AppButton>
        </AppCard>

        <AppDialog v-model="editing" size="md">
            <template #title>{{ $t("On call") }}</template>
            <form id="oncall-form" class="ui-oncall__form" @submit.prevent="saveRota">
                <fieldset>
                    <legend>{{ $t("onCallOrder") }}</legend>
                    <p v-if="draft.members.length === 0" class="ui-oncall__help">{{ $t("onCallOrderEmpty") }}</p>
                    <ol v-else>
                        <li v-for="(id, index) in draft.members" :key="id">
                            <span>{{ nameOf(id) }}</span>
                            <AppButton
                                size="sm"
                                variant="secondary"
                                :disabled="index === 0"
                                :aria-label="$t('onCallEarlier', { name: nameOf(id) })"
                                @click="moveUp(index)"
                            >
                                <font-awesome-icon icon="chevron-up" />
                            </AppButton>
                            <AppButton
                                size="sm"
                                variant="secondary"
                                :aria-label="$t('onCallRemove', { name: nameOf(id) })"
                                @click="draft.members.splice(index, 1)"
                            >
                                <font-awesome-icon icon="times" />
                            </AppButton>
                        </li>
                    </ol>
                    <AppSelect
                        v-if="absent.length > 0"
                        :model-value="null"
                        :options="absent"
                        :placeholder="$t('onCallAddPerson')"
                        :aria-label="$t('onCallAddPerson')"
                        @update:model-value="draft.members.push($event)"
                    />
                </fieldset>
                <AppInput
                    v-model="draft.startsAt"
                    type="datetime-local"
                    required
                    :label="$t('onCallStart')"
                    :help="$t('onCallStartHelp')"
                />
                <AppInput
                    v-model="draft.shiftDays"
                    type="number"
                    min="1"
                    max="90"
                    step="1"
                    required
                    :label="$t('onCallDays')"
                />
                <AppInput
                    v-model="draft.everyoneAfterMinutes"
                    type="number"
                    min="1"
                    max="25"
                    step="1"
                    required
                    :label="$t('onCallEveryone')"
                    :help="$t('onCallEveryoneHelp')"
                />
                <p v-if="error" class="ui-oncall__error" role="alert">{{ error }}</p>
            </form>
            <template #footer>
                <AppButton variant="secondary" @click="editing = false">{{ $t("Cancel") }}</AppButton>
                <AppButton type="submit" form="oncall-form" :loading="saving">{{ $t("Save") }}</AppButton>
            </template>
        </AppDialog>

        <AppDialog v-model="covering" size="md">
            <template #title>{{ $t("onCallAddCover") }}</template>
            <form id="oncall-cover" class="ui-oncall__form" @submit.prevent="saveCover">
                <AppSelect v-model="cover.accountId" :options="everyone" :label="$t('onCallWho')" />
                <AppInput v-model="cover.from" type="datetime-local" required :label="$t('From')" />
                <AppInput v-model="cover.to" type="datetime-local" required :min="cover.from" :label="$t('To')" />
                <p v-if="error" class="ui-oncall__error" role="alert">{{ error }}</p>
            </form>
            <template #footer>
                <AppButton variant="secondary" @click="covering = false">{{ $t("Cancel") }}</AppButton>
                <AppButton type="submit" form="oncall-cover" :loading="saving">{{ $t("Save") }}</AppButton>
            </template>
        </AppDialog>
    </section>
</template>

<script>
import dayjs from "dayjs";
import { onCallAt, shiftsFrom } from "../../util-oncall";

const SHOWN_SHIFTS = 5;
const INPUT_FORMAT = "YYYY-MM-DDTHH:mm";

export default {
    data() {
        return {
            people: null,
            rota: { members: [], covers: [] },
            now: Date.now(),
            timer: null,
            saving: false,
            error: "",
            editing: false,
            draft: { members: [] },
            covering: false,
            cover: {},
        };
    },
    computed: {
        current() {
            return onCallAt(this.rota, this.now);
        },
        shifts() {
            return shiftsFrom(this.rota, this.now, SHOWN_SHIFTS);
        },
        covers() {
            return this.rota.covers.filter(({ to }) => Date.parse(to) > this.now);
        },
        everyone() {
            return this.people.map(({ id, name }) => ({ value: id, label: name }));
        },
        absent() {
            return this.everyone.filter(({ value }) => !this.draft.members.includes(value));
        },
    },
    mounted() {
        this.timer = setInterval(() => {
            this.now = Date.now();
        }, 30000);
        this.$root.getSocket().emit("getOnCall", this.show);
    },
    beforeUnmount() {
        clearInterval(this.timer);
    },
    methods: {
        show(res) {
            if (res.ok) {
                this.people = res.people;
                this.rota = res.rota;
            } else {
                this.$root.toastError(res.msg);
            }
        },
        nameOf(id) {
            return this.people.find((person) => person.id === id)?.name ?? "";
        },
        span({ from, to }) {
            const text = (time) => dayjs(time).format("ddd D MMM, HH:mm");
            return this.$t("onCallSpan", { from: text(from), to: text(to) });
        },
        edit() {
            this.error = "";
            this.draft = {
                members: [...this.rota.members],
                startsAt: dayjs(this.rota.startsAt || dayjs().startOf("hour")).format(INPUT_FORMAT),
                shiftDays: this.rota.shiftDays,
                everyoneAfterMinutes: this.rota.everyoneAfterMinutes,
            };
            this.editing = true;
        },
        moveUp(index) {
            const [id] = this.draft.members.splice(index, 1);
            this.draft.members.splice(index - 1, 0, id);
        },
        addCover() {
            this.error = "";
            this.cover = {
                accountId: this.people[0].id,
                from: dayjs().startOf("hour").format(INPUT_FORMAT),
                to: dayjs().startOf("hour").add(1, "day").format(INPUT_FORMAT),
            };
            this.covering = true;
        },
        saveRota() {
            const startsAt = new Date(this.draft.startsAt).toISOString();
            this.save({ ...this.rota, ...this.draft, startsAt }, () => (this.editing = false));
        },
        saveCover() {
            const from = new Date(this.cover.from).toISOString();
            const to = new Date(this.cover.to).toISOString();
            if (from >= to) {
                this.error = this.$t("onCallCoverOrder");
                return;
            }
            const covers = [...this.covers, { accountId: this.cover.accountId, from, to }];
            this.save({ ...this.rota, covers }, () => (this.covering = false));
        },
        removeCover(gone) {
            this.save({ ...this.rota, covers: this.covers.filter((cover) => cover !== gone) }, () => {});
        },
        /**
         * @param {object} rota New rota
         * @param {() => void} done Called when it was saved
         * @returns {void}
         */
        save(rota, done) {
            this.saving = true;
            this.$root.getSocket().emit("setOnCall", rota, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.show(res);
                    done();
                } else if (this.editing || this.covering) {
                    this.error = res.msg;
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-oncall__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-oncall__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-oncall__help {
    max-width: 65ch;
    margin: var(--space-1) 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-oncall__now {
    margin: 0;
}

h4 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 600;
}

ul,
ol {
    display: grid;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
}

li > span:first-child {
    min-width: 10rem;
    font-weight: 500;
}

li > span + span {
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
}

.ui-oncall__form {
    display: grid;
    gap: var(--space-4);
}

fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
}

legend {
    margin: 0 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
}

ol li > span:first-child {
    flex: 1;
}

.ui-oncall__error {
    margin: 0;
    color: var(--color-down);
}
</style>
