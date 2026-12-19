import { AllProjectsView } from "@/features/servers/AllProjectsView";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";

export default function ProjectsScreen() {
    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header title="All projects" />
            <AllProjectsView />
        </Screen>
    );
}
