import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ToastHost } from "./components/ToastHost";
import { ExamDateSync } from "./components/ExamDateSync";
import { Layout } from "./components/Layout";
import { OnboardingGate } from "./components/Onboarding";
import { useAutoSchedule } from "./hooks/useAutoSchedule";
import { useGoalsMigration } from "./hooks/useGoals";
import { useSessionNotifier } from "./hooks/useSessionNotifier";
import { useMainWindowBroadcast, useWidgetEventBridge } from "./hooks/useWidgetSync";
import { Dashboard } from "./pages/Dashboard";
import { Tasks } from "./pages/Tasks";
import { TaskDetail } from "./pages/TaskDetail";
import { TodayRoute } from "./pages/Today";
import { Stats } from "./pages/Stats";
import { Scores } from "./pages/Scores";
import { Achievements } from "./pages/Achievements";
import { Notes } from "./pages/Notes";
import { Projects } from "./pages/Projects";
import { ProjectDetail } from "./pages/ProjectDetail";
import { ProjectWorkbench } from "./pages/ProjectWorkbench";
import { Mistakes } from "./pages/Mistakes";
import { Settings } from "./pages/Settings";
import { Toolbox } from "./pages/Toolbox";
import { PluginDetail } from "./pages/PluginDetail";
import { WidgetPage } from "./pages/WidgetPage";
import { api } from "./api/tauri";
import { readWindowLabel, WIDGET_LABEL } from "./lib/widgetWindow";
import { useUiStore } from "./store/ui";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function BootSync() {
  const closeToTray = useUiStore((s) => s.closeToTray);
  const alwaysOnTop = useUiStore((s) => s.alwaysOnTop);

  useEffect(() => {
    if (!isTauri()) return;
    void api.setCloseToTray(closeToTray).catch(() => undefined);
    // getCurrentWindow() throws synchronously when __TAURI_INTERNALS__ is missing.
    // Promise.catch cannot see that throw.
    try {
      void getCurrentWindow()
        .setAlwaysOnTop(alwaysOnTop)
        .catch((error: unknown) => {
          console.warn("setAlwaysOnTop failed", error);
        });
    } catch (error) {
      console.warn("setAlwaysOnTop failed", error);
    }
  }, [closeToTray, alwaysOnTop]);

  return null;
}

function WidgetShell() {
  useWidgetEventBridge();
  return <WidgetPage />;
}

export default function App() {
  const isWidget = readWindowLabel() === WIDGET_LABEL;

  useEffect(() => {
    document.documentElement.classList.toggle("widget-window", isWidget);
    return () => document.documentElement.classList.remove("widget-window");
  }, [isWidget]);

  if (isWidget) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastHost />
        <WidgetShell />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ToastHost />
      <BrowserRouter>
        <BootSync />
        <AutoSchedule />
        <GoalsMigration />
        <ExamDateSync />
        <SessionNotifier />
        <MainBroadcast />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="tasks/:id" element={<TaskDetail />} />
            <Route path="today" element={<TodayRoute />} />
            <Route path="stats" element={<Stats />} />
            <Route path="scores" element={<Scores />} />
            <Route path="achievements" element={<Achievements />} />
            <Route path="notes" element={<Notes />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/workbench" element={<ProjectWorkbench />} />
            <Route path="projects/:id" element={<ProjectDetail />} />
            <Route path="mistakes" element={<Mistakes />} />
            <Route path="toolbox" element={<Toolbox />} />
            <Route path="toolbox/plugins/:pluginId" element={<PluginDetail />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        <OnboardingGate />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

function SessionNotifier() {
  useSessionNotifier();
  return null;
}

/** 启动时补排今天的计划（今天已经排过就什么都不做）。 */
function AutoSchedule() {
  useAutoSchedule();
  return null;
}

/** 启动时把老版本 localStorage 里的目标搬进数据库（只搬一次）。 */
function GoalsMigration() {
  useGoalsMigration();
  return null;
}

function MainBroadcast() {
  useMainWindowBroadcast();
  return null;
}
