import React from "react";
import { AxiomProvider, useUiShell } from "@/context/AxiomContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Titlebar } from "@/components/Titlebar";
import { AzureDragonPet } from "@/components/AzureDragonPet";
import { MilestonesModal } from "@/components/MilestonesModal";
import { DashboardView } from "@/views/DashboardView";

const WorkspaceShell: React.FC = () => {
  const { milestonesOpen, setMilestonesOpen } = useUiShell();

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden"
      style={{ background: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <Titlebar />
      <main className="flex-1 min-h-0 w-full overflow-hidden relative">
        <DashboardView />
      </main>
      <AzureDragonPet />
      <MilestonesModal open={milestonesOpen} onClose={() => setMilestonesOpen(false)} />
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
