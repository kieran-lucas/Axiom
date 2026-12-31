import React from "react";
import { AxiomProvider, useAxiom } from "@/context/AxiomContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Titlebar } from "@/components/Titlebar";
import { Sidebar } from "@/components/Sidebar";
import { CommandPalette } from "@/components/CommandPalette";
import { SubjectManagerModal } from "@/components/SubjectManagerModal";
import { ShortcutsModal } from "@/components/ShortcutsModal";
import { DashboardView } from "@/views/DashboardView";
import { PlannerView } from "@/views/PlannerView";
import { AnalyticsView } from "@/views/AnalyticsView";
import { StandardsView } from "@/views/StandardsView";
import { SettingsView } from "@/views/SettingsView";

const WorkspaceShell: React.FC = () => {
  const { activeTab, shortcutsOpen, setShortcutsOpen } = useAxiom();

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden"
      style={{ background: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <Titlebar />
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main key={activeTab} className="flex-1 min-w-0 h-full overflow-hidden">
          {activeTab === "dashboard" && <DashboardView />}
          {activeTab === "planner" && <PlannerView />}
          {activeTab === "analytics" && <AnalyticsView />}
          {activeTab === "standards" && <StandardsView />}
          {activeTab === "settings" && <SettingsView />}
        </main>
      </div>
      <CommandPalette />
      <SubjectManagerModal />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AxiomProvider>
      <WorkspaceShell />
    </AxiomProvider>
  </ErrorBoundary>
);

export default App;
