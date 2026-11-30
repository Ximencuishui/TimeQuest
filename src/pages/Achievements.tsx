import { Link } from "react-router-dom";
import { useAchievements, useUserStats } from "../hooks/useStats";

/**
 * 成就页：把原来藏在设置页底部的等级与成就独立出来。
 * XP 只跟实际推进挂钩，自评只是小幅乘数；这里只做展示，不提供任何「补发」入口。
 */
export function Achievements() {
  const { data: stats } = useUserStats();
  const { data: achievementsData } = useAchievements();
  // 防御后端异常返回 null：直接 length 会让整棵树卸载成白屏。
  const achievements = achievementsData ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl text-ink">成就</h1>
        <p className="mt-1 text-sm text-ink-muted">
          按真实推进解锁。改期不算失败，断连击也不会清掉最长纪录。
        </p>
      </div>

      <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-5">
        <h2 className="font-display text-lg text-ink">成长进度</h2>
        {stats ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <Stat label="等级" value={`Lv.${stats.current_level}`} />
            <Stat label="累计经验" value={`${stats.total_xp} XP`} />
            <Stat label="当前连击" value={`${stats.current_streak} 天`} />
            <Stat label="最长连击" value={`${stats.longest_streak} 天`} />
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">成长数据加载中…</p>
        )}
        <p className="mt-4 text-xs text-ink-muted">
          想看本周的学习时长、达成率和方法占比，去
          <Link to="/stats" className="mx-1 text-accent-soft hover:underline">
            统计
          </Link>
          页。
        </p>
      </section>

      <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-5">
        <h2 className="font-display text-lg text-ink">已解锁</h2>
        {achievements.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">尚未解锁成就</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {achievements.map((a) => (
              <li
                key={a.achievement_id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-white/5 bg-surface-3/60 px-4 py-3"
              >
                <span className="text-sm text-ink">
                  {a.name ?? a.achievement_id}
                </span>
                <span className="text-xs text-ink-muted">
                  {a.unlocked_at}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-display text-xl text-ink">{value}</div>
      <div className="mt-1 text-xs text-ink-muted">{label}</div>
    </div>
  );
}
