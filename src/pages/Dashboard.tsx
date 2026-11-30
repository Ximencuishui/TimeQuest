import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KnowledgePointDrawer, type KnowledgeTask } from "../components/KnowledgePointDrawer";
import { DashboardAccumulationWall } from "../components/AccumulationWall";
import { CountdownPanel } from "../components/CountdownPanel";
import { MockCountdown } from "../components/MockCountdown";
import { DashboardScoreOverview } from "../components/ScoreOverviewCapsule";
import { DesktopWidgetToggle } from "../components/DesktopWidgetToggle";
import { DailyMotivation } from "../components/DailyMotivation";
import { DashboardSprintRoadmap } from "../components/SprintRoadmap";
import { StatusBar } from "../components/StatusBar";
import { LoadingState } from "../components/StateViews";
import { SessionCard } from "../components/SessionCard";
import { useSessionsByDate } from "../hooks/useSessions";
import { todayStr } from "../lib/date";
import { APP_NAME } from "../lib/constants";

export function Dashboard() {
  const navigate = useNavigate();
  const today = todayStr();
  const [knowledgeTask, setKnowledgeTask] = useState<KnowledgeTask | null>(null);
  const { data: sessions = [], isLoading } = useSessionsByDate(today);
  const planned = sessions.filter((s) => s.status === "planned");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl text-ink">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-ink-muted">今天也向前推进一步。</p>
          <DesktopWidgetToggle />
        </div>
        <DailyMotivation />
      </header>
      <DashboardScoreOverview />
      <CountdownPanel />
      <MockCountdown />
      <DashboardSprintRoadmap />
      <StatusBar />
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg">今日排期</h2>
          <Link to="/today" className="text-sm text-accent-soft hover:underline">
            查看全部
          </Link>
        </div>
        {isLoading ? (
          <LoadingState compact />
        ) : planned.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-ink-muted">
            今日暂无待完成排期。
            <Link to="/today" className="ml-1 text-accent-soft hover:underline">
              去安排
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {planned.slice(0, 4).map((s) => (
              <SessionCard
                key={s.id}
                session={s}
                compact
                onClick={() =>
                  navigate("/today", { state: { focusSessionId: s.id } })
                }
                onOpenKnowledge={
                  s.task_type === "main"
                    ? () =>
                        setKnowledgeTask({
                          id: s.task_id,
                          title: s.task_title ?? "主线",
                        })
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>
      <DashboardAccumulationWall />
      <KnowledgePointDrawer task={knowledgeTask} onClose={() => setKnowledgeTask(null)} />
    </div>
  );
}
