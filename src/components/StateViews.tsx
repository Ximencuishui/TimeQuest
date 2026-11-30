import type { ReactNode } from "react";

/** 统一的加载 / 空 / 错误呈现，避免各页自己写裸文本。 */
export function LoadingState({ compact = false }: { compact?: boolean }) {
  return (
    <p
      className={`${
        compact ? "py-3 text-xs" : "py-8 text-sm"
      } text-center text-ink-muted`}
      role="status"
    >
      加载中…
    </p>
  );
}

export function ErrorState({ children }: { children: ReactNode }) {
  return (
    <p className="py-8 text-center text-sm text-rose-300" role="alert">
      {children}
    </p>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-surface-2/60 p-10 text-center">
      <p className="text-ink">{title}</p>
      {hint ? <p className="mt-1 text-sm text-ink-muted">{hint}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
