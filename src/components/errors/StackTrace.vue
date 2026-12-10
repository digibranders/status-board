<template>
    <div class="ui-stack">
        <template v-for="group in groups" :key="group.key">
            <button v-if="group.hidden" type="button" class="ui-stack__more" @click="shown[group.key] = true">
                {{ $t("errorLibraryFrames", { count: group.frames.length }) }}
            </button>
            <template v-else>
                <div v-for="frame in group.frames" :key="frame.key" class="ui-stack__frame">
                    <button
                        type="button"
                        class="ui-stack__head"
                        :class="{ 'ui-stack__head--library': frame.in_app === false }"
                        :aria-expanded="isOpen(frame)"
                        @click="open[frame.key] = !isOpen(frame)"
                    >
                        <span class="ui-stack__where">
                            <span class="ui-stack__file">
                                {{ frame.filename || frame.module || frame.abs_path || "?" }}
                            </span>
                            <span v-if="frame.lineno">:{{ frame.lineno }}</span>
                            <template v-if="frame.function">
                                <span class="ui-stack__in">{{ $t("in") }}</span>
                                <span class="ui-stack__function">{{ frame.function }}</span>
                            </template>
                        </span>
                        <AppBadge v-if="frame.in_app !== false" variant="accent">{{ $t("In App") }}</AppBadge>
                        <font-awesome-icon :icon="isOpen(frame) ? 'chevron-up' : 'chevron-down'" />
                    </button>

                    <template v-if="isOpen(frame)">
                        <ol v-if="frame.lines.length > 0" class="ui-stack__code">
                            <li v-for="line in frame.lines" :key="line.number" :class="{ 'ui-stack__hit': line.hit }">
                                <span class="ui-stack__line">{{ line.number }}</span>
                                <code>
                                    <span
                                        v-for="(piece, n) in line.pieces"
                                        :key="n"
                                        :class="piece.kind && `ui-stack__${piece.kind}`"
                                    >
                                        {{ piece.text }}
                                    </span>
                                </code>
                            </li>
                        </ol>
                        <p v-else-if="!frame.vars" class="ui-stack__none">{{ $t("errorNoSource") }}</p>
                        <table v-if="frame.vars" class="ui-stack__vars">
                            <tbody>
                                <tr v-for="(value, name) in frame.vars" :key="name">
                                    <th scope="row">{{ name }}</th>
                                    <td>{{ typeof value === "object" ? JSON.stringify(value, null, 2) : value }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </template>
                </div>
            </template>
        </template>
    </div>
</template>

<script>
import { highlight } from "../../util-error-code";

export default {
    props: {
        /** Frames in the order SDKs send them, the throwing function last */
        frames: {
            type: Array,
            required: true,
        },
    },
    data() {
        return {
            open: {},
            shown: {},
        };
    },
    computed: {
        /** @returns {object[]} Newest call first, each with its source lines numbered */
        ordered() {
            return [...this.frames].reverse().map((frame, key) => {
                const before = frame.pre_context ?? [];
                const source =
                    frame.context_line === undefined
                        ? []
                        : [...before, frame.context_line, ...(frame.post_context ?? [])];
                const start = (frame.lineno ?? before.length + 1) - before.length;
                return {
                    ...frame,
                    key,
                    lines: source.map((text, n) => ({
                        number: start + n,
                        hit: n === before.length,
                        pieces: highlight(text),
                    })),
                };
            });
        },
        firstOwn() {
            return this.ordered.find((frame) => frame.in_app !== false)?.key ?? 0;
        },
        /** @returns {object[]} Runs of library frames are folded away, unless the whole trace is one */
        groups() {
            const groups = [];
            const anyOwn = this.ordered.some((frame) => frame.in_app !== false);
            for (const frame of this.ordered) {
                const library = anyOwn && frame.in_app === false;
                const last = groups.at(-1);
                if (last && last.library === library) {
                    last.frames.push(frame);
                } else {
                    groups.push({ key: frame.key, library, frames: [frame] });
                }
            }
            return groups.map((group) => ({ ...group, hidden: group.library && !this.shown[group.key] }));
        },
    },
    watch: {
        frames() {
            this.open = {};
            this.shown = {};
        },
    },
    methods: {
        isOpen(frame) {
            return this.open[frame.key] ?? frame.key === this.firstOwn;
        },
    },
};
</script>

<style scoped>
.ui-stack {
    overflow: hidden;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
}

.ui-stack > * + * {
    border-top: 1px solid var(--border-subtle);
}

.ui-stack__head,
.ui-stack__more {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 0;
    background-color: var(--surface-overlay);
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
}

.ui-stack__more {
    background-color: transparent;
    color: var(--text-tertiary);
}

.ui-stack__head:hover,
.ui-stack__more:hover {
    background-color: var(--surface-hover);
}

.ui-stack__where {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-stack__head--library {
    color: var(--text-tertiary);
}

.ui-stack__in {
    margin: 0 0.5ch;
    color: var(--text-tertiary);
}

.ui-stack__function {
    font-weight: 600;
}

.ui-stack__code {
    margin: 0;
    padding: 0.25rem 0;
    overflow-x: auto;
    list-style: none;
    background-color: var(--surface-base);
}

.ui-stack__code li {
    display: flex;
    gap: var(--space-4);
    padding: 0 0.75rem;
    white-space: pre;
}

.ui-stack__code code {
    color: var(--text-primary);
}

.ui-stack__line {
    flex: 0 0 3.5rem;
    text-align: right;
    user-select: none;
    color: var(--text-tertiary);
}

.ui-stack__hit {
    background-color: color-mix(in srgb, var(--color-down) 18%, transparent);
}

.ui-stack__keyword {
    color: var(--color-accent-400);
}

.ui-stack__string {
    color: var(--color-up);
}

.ui-stack__number {
    color: var(--color-pending);
}

.ui-stack__comment {
    color: var(--text-tertiary);
}

.ui-stack__none {
    margin: 0;
    padding: 0.5rem 0.75rem;
    color: var(--text-tertiary);
}

.ui-stack__vars {
    width: 100%;
    border-collapse: collapse;
}

.ui-stack__vars th,
.ui-stack__vars td {
    padding: 0.375rem 0.75rem;
    border-top: 1px solid var(--border-subtle);
    vertical-align: top;
    text-align: left;
}

.ui-stack__vars th {
    width: 12rem;
    font-weight: 400;
    color: var(--text-secondary);
}

.ui-stack__vars td {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
</style>
