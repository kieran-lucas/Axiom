import React, { useEffect, useState } from "react";
import { AxiomProvider, useUiShell } from "@/context/AxiomContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Titlebar } from "@/components/Titlebar";
import { Sidebar } from "@/components/Sidebar";
import { CommandPalette } from "@/components/CommandPalette";
import { SubjectManagerModal } from "@/components/SubjectManagerModal";
import { ShortcutsModal } from "@/components/ShortcutsModal";
import { AzureDragonPet } from "@/components/AzureDragonPet";
import { DashboardView } from "@/views/DashboardView";
import { PlannerView } from "@/views/PlannerView";
import { AnalyticsView } from "@/views/AnalyticsView";
import { StandardsView } from "@/views/StandardsView";
import { SettingsView } from "@/views/SettingsView";
import type { NavTab } from "@/types/axiom";

/**
 * Keeps visited tabs mounted (lazy-initialized on first visit) so switching between
 * Hôm nay / Kế hoạch / Phân tích / Tiêu chuẩn / Cài đặt is instantaneous (~0ms),
 * preserves scroll positions & filters, and plays direction-aware interruptible transitions.
 */
const WorkspaceShell: React.FC = () => {
  const { activeTab, tabDirection, shortcutsOpen, setShortcutsOpen } = useUiShell();
  const [mountedTabs, setMountedTabs] = useState<Set<NavTab>>(() => new Set(["dashboard"]));

  useEffect(() => {
    setMountedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  const enterClass =
    tabDirection > 0
      ? "ax-pane-enter-right"
      : tabDirection < 0
        ? "ax-pane-enter-left"
        : "ax-pane-enter-fade";

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden"
      style={{ background: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <Titlebar />
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main className="flex-1 min-w-0 h-full overflow-hidden relative">
          <div
            className={`w-full h-full ${activeTab === "dashboard" ? enterClass : ""}`}
            style={{ display: activeTab === "dashboard" ? "block" : "none" }}
            aria-hidden={activeTab !== "dashboard"}
          >
            <DashboardView />
          </div>

          {mountedTabs.has("planner") && (
            <div
              className={`w-full h-full ${activeTab === "planner" ? enterClass : ""}`}
              style={{ display: activeTab === "planner" ? "block" : "none" }}
              aria-hidden={activeTab !== "planner"}
            >
              <PlannerView isActive={activeTab === "planner"} />
            </div>
          )}

          {mountedTabs.has("analytics") && (
            <div
              className={`w-full h-full ${activeTab === "analytics" ? enterClass : ""}`}
              style={{ display: activeTab === "analytics" ? "block" : "none" }}
              aria-hidden={activeTab !== "analytics"}
            >
              <AnalyticsView isActive={activeTab === "analytics"} />
            </div>
          )}

          {mountedTabs.has("standards") && (
            <div
              className={`w-full h-full ${activeTab === "standards" ? enterClass : ""}`}
              style={{ display: activeTab === "standards" ? "block" : "none" }}
              aria-hidden={activeTab !== "standards"}
            >
              <StandardsView />
            </div>
          )}

          {mountedTabs.has("settings") && (
            <div
              className={`w-full h-full ${activeTab === "settings" ? enterClass : ""}`}
              style={{ display: activeTab === "settings" ? "block" : "none" }}
              aria-hidden={activeTab !== "settings"}
            >
              <SettingsView isActive={activeTab === "settings"} />
            </div>
          )}
        </main>
      </div>
      <AzureDragonPet />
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
