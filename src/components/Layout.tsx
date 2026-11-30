import { useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { APP_NAME, APP_SUBTITLE } from "../lib/constants";
import { useUserProfile } from "../hooks/useUserProfile";
import { AchievementHost } from "./AchievementHost";
import { CelebrationHost } from "./CelebrationHost";
import { FocusHost } from "./FocusHost";
import { ProfileChip } from "./ProfileChip";

type NavItem = {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
};

type NavGroup = {
  key: string;
  title: string;
  emoji: string;
  items: NavItem[];
};

/**
 * 侧边栏按用户心智分五组：总览 → 学习计划 → 成长复盘 → 我的空间 → 工具。
 *
 * 原先「看板、工作台、便签」都挤在「工具」组，新增错题本/成就后那组会失控；
 * 现在工作台按项目子入口处理（从项目页进入），不再占一级导航位。
 * 设置仍可从头像进入；窄屏「更多」里也给了文字入口。
 */
const NAV_GROUPS: NavGroup[] = [
  {
    key: "overview",
    title: "总览",
    emoji: "🏠",
    items: [{ to: "/", label: "看板", icon: <BoardIcon />, end: true }],
  },
  {
    key: "plan",
    title: "学习计划",
    emoji: "📌",
    items: [
      { to: "/tasks", label: "总计划", icon: <PlanIcon /> },
      { to: "/today", label: "今日任务", icon: <TodayIcon /> },
    ],
  },
  {
    key: "growth",
    title: "成长复盘",
    emoji: "📊",
    items: [
      { to: "/stats", label: "统计", icon: <StatsIcon /> },
      { to: "/scores", label: "成绩", icon: <ScoreIcon /> },
      { to: "/achievements", label: "成就", icon: <AchievementIcon /> },
    ],
  },
  {
    key: "space",
    title: "我的空间",
    emoji: "🗂",
    items: [
      { to: "/notes", label: "便签", icon: <NoteIcon /> },
      { to: "/mistakes", label: "错题本", icon: <MistakesIcon /> },
      { to: "/projects", label: "项目", icon: <ProjectIcon /> },
    ],
  },
  {
    key: "tools",
    title: "工具",
    emoji: "🧩",
    items: [{ to: "/toolbox", label: "工具箱", icon: <ToolboxIcon /> }],
  },
];

/** 窄屏底栏只放四个高频动作，其余通过「更多」进入，避免压成八项。 */
const MOBILE_NAV = [
  { to: "/", label: "看板", end: true },
  { to: "/today", label: "今日" },
  { to: "/tasks", label: "总计划" },
  { to: "/stats", label: "统计" },
];

/** 窄屏「更多」抽屉：低频但必须可达的页面，含设置文字入口。 */
const MORE_NAV = [
  { to: "/scores", label: "成绩" },
  { to: "/achievements", label: "成就" },
  { to: "/notes", label: "便签" },
  { to: "/mistakes", label: "错题本" },
  { to: "/projects", label: "项目" },
  { to: "/projects/workbench", label: "工作台" },
  { to: "/toolbox", label: "工具箱" },
  { to: "/settings", label: "设置" },
];

const linkClass = (isActive: boolean) =>
  `relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
    isActive
      ? "bg-accent/15 text-accent-soft"
      : "text-ink-muted hover:bg-white/5 hover:text-ink"
  }`;

export function Layout() {
  const { data: profile } = useUserProfile();
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="hidden w-52 shrink-0 flex-col border-r border-white/5 bg-surface-2/80 px-3 py-5 md:flex">
        <div className="mb-6 px-2">
          <div className="font-display text-xl tracking-tight text-ink">
            {APP_NAME}
          </div>
          <div className="mt-1 text-xs leading-snug text-ink-muted">
            {APP_SUBTITLE}
          </div>
        </div>
        <nav className="flex flex-1 flex-col overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.key} className="mb-1 first:mb-0">
              <div
                data-testid={`nav-group-${group.key}`}
                className="mb-1 flex items-center gap-1.5 px-3 pt-3 text-[11px] font-medium tracking-wide text-ink-muted/70"
              >
                <span aria-hidden className="leading-none opacity-80">
                  {group.emoji}
                </span>
                <span>{group.title}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => linkClass(isActive)}
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          aria-hidden
                          className={`absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full transition ${
                            isActive ? "bg-accent" : "bg-transparent"
                          }`}
                        />
                        <span className="shrink-0 opacity-90">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/5 pt-4">
          <ProfileChip profile={profile} />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="border-b border-white/5 px-4 py-2 md:hidden">
          <ProfileChip profile={profile} />
        </div>
        <main className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
          <Outlet />
        </main>
        <nav
          aria-label="底部导航"
          className="relative flex border-t border-white/5 bg-surface-2/95 md:hidden"
        >
          {MOBILE_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                `flex-1 py-3 text-center text-xs ${
                  isActive ? "text-accent-soft" : "text-ink-muted"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            aria-label="更多"
            aria-expanded={moreOpen}
            data-testid="mobile-more-toggle"
            onClick={() => setMoreOpen((v) => !v)}
            className={`flex-1 py-3 text-center text-xs ${
              moreOpen ? "text-accent-soft" : "text-ink-muted"
            }`}
          >
            更多
          </button>
          {moreOpen ? (
            <>
              <button
                type="button"
                aria-label="关闭更多菜单"
                className="fixed inset-0 z-30 bg-black/40"
                onClick={() => setMoreOpen(false)}
              />
              <div
                data-testid="mobile-more-menu"
                className="absolute bottom-full right-2 z-40 mb-2 w-44 rounded-xl border border-white/10 bg-surface-2 p-1.5 shadow-2xl"
              >
                {MORE_NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm ${
                        isActive
                          ? "bg-accent/15 text-accent-soft"
                          : "text-ink-muted hover:bg-white/5 hover:text-ink"
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </>
          ) : null}
        </nav>
      </div>
      <AchievementHost />
      <CelebrationHost />
      <FocusHost />
    </div>
  );
}

/** 导航图标统一用线性描边，和应用里的其它图标一个画法。 */
const ICON_PROPS = {
  viewBox: "0 0 24 24",
  "aria-hidden": true,
  className: "h-4 w-4",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function PlanIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M4 6.5h10M4 12h7M4 17.5h10" />
      <path d="M17 4.5v15M14.5 7 17 4.5 19.5 7" />
    </svg>
  );
}

function TodayIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3M8.5 13.5l2 2 4-4" />
    </svg>
  );
}

function StatsIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M4 19.5h16" />
      <path d="M7 19.5v-6M12 19.5v-11M17 19.5v-8" />
    </svg>
  );
}

function ScoreIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M6 4.5h9.5L19 8v11.5H6z" />
      <path d="M9.5 12.5h6M9.5 16h4" />
      <path d="M15 4.5V8h3.5" />
    </svg>
  );
}

function AchievementIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M12 6.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2L8.8 8.8 11 8.5z" />
      <path d="M9 14l-1 6.5 4-2 4 2-1-6.5" />
    </svg>
  );
}

function BoardIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </svg>
  );
}

function ProjectIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M3.5 9.5h17M9 9.5v10" />
      <path d="M12.5 13.5h4M12.5 16.5h3" />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M4.5 4.5h15v11l-4 4h-11z" />
      <path d="M19.5 15.5h-4v4M8 9h8M8 12.5h5" />
    </svg>
  );
}

function MistakesIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M5.5 4.5h10.5L19 7.5v12H5.5z" />
      <path d="M8.5 12.5l2 2 4-4" />
    </svg>
  );
}

function ToolboxIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="8" width="17" height="11.5" rx="2" />
      <path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2M3.5 13h17" />
    </svg>
  );
}
