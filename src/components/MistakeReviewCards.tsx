import { useState } from "react";
import { backendErrorDetail } from "../lib/backendError";
import {
  useMistakeReviewCards,
  useMistakeReviewCounts,
  useMistakeReviewMutations,
} from "../hooks/useMistakeReview";
import { EmptyState, LoadingState } from "./StateViews";
import type { Mistake } from "../types";

const ALL_SUBJECTS = "全部";

/** 错题复习卡：按科目抽当天到期的错题，翻面看正确思路，完成后当天不再出现。 */
export function MistakeReviewCards() {
  const [subject, setSubject] = useState<string>(ALL_SUBJECTS);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const { data: counts } = useMistakeReviewCounts();
  const {
    data: cards = [],
    isLoading,
    isError,
  } = useMistakeReviewCards(subject === ALL_SUBJECTS ? null : subject);
  const { complete } = useMistakeReviewMutations();

  const subjects = [
    ALL_SUBJECTS,
    ...(counts?.by_subject.map((item) => item.subject) ?? []),
  ];

  const reveal = (id: number) =>
    setRevealed((current) => new Set(current).add(id));

  const finish = async (mistake: Mistake) => {
    setError("");
    try {
      await complete.mutateAsync(mistake.id);
      setRevealed((current) => {
        const next = new Set(current);
        next.delete(mistake.id);
        return next;
      });
    } catch (cause) {
      setError(backendErrorDetail(cause, "复习完成失败，请稍后再试。"));
    }
  };

  return (
    <section
      data-testid="mistake-review-section"
      className="space-y-3 rounded-2xl border border-white/5 bg-surface-2/60 p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base">今天的复习卡</h2>
        <span className="text-xs text-ink-muted" data-testid="review-due-total">
          待复习 {counts?.total ?? 0} 张
        </span>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="review-subject-tabs">
        {subjects.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={subject === item}
            onClick={() => setSubject(item)}
            className={`rounded-full px-3 py-1 text-xs transition ${
              subject === item
                ? "bg-accent text-white"
                : "bg-white/5 text-ink-muted hover:text-ink"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      {error ? <p className="text-xs text-red-300">{error}</p> : null}

      {isLoading ? (
        <LoadingState compact />
      ) : isError ? (
        <p className="text-sm text-rose-300">复习卡加载失败，请稍后再试。</p>
      ) : cards.length === 0 ? (
        <EmptyState
          title="今天没有待复习的错题"
          hint="错题记下来就会进入复习卡；复习完成后当天不再出现，隔天再练。"
        />
      ) : (
        <div className="space-y-3">
          {cards.map((mistake) => (
            <article
              key={mistake.id}
              data-testid="review-card"
              className="rounded-xl border border-white/5 bg-surface-3/70 p-4"
            >
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-ink-muted">
                  {mistake.subject}
                </span>
                <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-orange-200">
                  {mistake.reason}
                </span>
              </div>
              <h3 className="mt-2 text-sm">{mistake.title}</h3>
              {revealed.has(mistake.id) ? (
                <p data-testid="review-answer" className="mt-2 text-sm text-ink-muted">
                  正确思路：{mistake.correct_note || "（当时没有写正确思路）"}
                </p>
              ) : (
                <button
                  type="button"
                  data-testid="review-reveal"
                  onClick={() => reveal(mistake.id)}
                  className="mt-2 text-xs text-sky-300 hover:text-sky-200"
                >
                  显示正确思路
                </button>
              )}
              <button
                type="button"
                data-testid="review-complete"
                disabled={complete.isPending}
                onClick={() => finish(mistake)}
                className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-xs text-white disabled:opacity-50"
              >
                {complete.isPending ? "提交中…" : "复习完成"}
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
