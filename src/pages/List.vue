<template>
    <transition name="slide-fade" appear>
        <div>
            <AppButton v-if="$root.canOpen('/add')" variant="primary" to="/add" class="ui-list__add">
                <template #icon>
                    <font-awesome-icon icon="plus" />
                </template>
                {{ $t("Add New Monitor") }}
            </AppButton>
            <MonitorList :scrollbar="true" />
        </div>
    </transition>
</template>

<script>
import MonitorList from "../components/MonitorList.vue";

export default {
    components: {
        MonitorList,
    },
    watch: {
        "$root.isMobile"(newVal) {
            if (!newVal && this.$route.path === "/list") {
                this.$router.replace({ path: "/dashboard" });
            }
        },
    },
    mounted() {
        if (!this.$root.isMobile && this.$route.path === "/list") {
            this.$router.replace({ path: "/dashboard" });
        }
    },
};
</script>


<style scoped>
.ui-list__add {
    width: 100%;
    margin-bottom: 0.875rem;
}
</style>
