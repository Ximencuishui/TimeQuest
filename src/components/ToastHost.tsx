import { useEffect, useRef } from "react";
import { BACKEND_ERROR_EVENT, backendErrorDetail } from "../lib/backendError";
import { useUiStore } from "../store/ui";

const BORDER: Record<string, string> = {
  error: "border-rose-400/50",
  success: "border-emerald-400/50",
  info: "border-accent/50",
};

/**
 * 全局反馈层：页面操作结果与未被单独处理的后端失败都走这里。
 *
 * z-index 高于专注模式（80），保证全屏专注时也能看到失败原因。
 */
export function ToastHost() {
  const notice = useUiStore((s) => s.notice);
  const showNotice = useUiStore((s) => s.showNotice);
  const clearNotice = useUiStore((s) => s.clearNotice);
  const lastError = useRef<{ text: string; at: number } | null>(null);

  useEffect(() => {
    const onError = (event: Event) => {
      const text = backendErrorDetail(
        (event as CustomEvent<unknown>).detail,
        "操作失败，请重试。",
      );
      const now = Date.now();
      if (lastError.current?.text === text && now - lastError.current.at < 1000) {
        return;
      }
      lastError.current = { text, at: now };
      showNotice("error", text);
    };
    window.addEventListener(BACKEND_ERROR_EVENT, onError);
    return () => window.removeEventListener(BACKEND_ERROR_EVENT, onError);
  }, [showNotice]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(
      clearNotice,
      notice.kind === "error" ? 6000 : 3000,
    );
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  if (!notice) return null;

  return (
    <div
      role={notice.kind === "error" ? "alert" : "status"}
      aria-live={notice.kind === "error" ? "assertive" : "polite"}
      data-testid="toast-host"
      className={`fixed bottom-5 left-1/2 z-[100] flex w-[min(90vw,32rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-lg border bg-surface-2 px-4 py-2 text-sm text-ink shadow-xl ${
        BORDER[notice.kind] ?? BORDER.info
      }`}
    >
      <span>{notice.text}</span>
      <button
        type="button"
        aria-label="关闭提示"
        className="shrink-0 text-ink-muted hover:text-ink"
        onClick={clearNotice}
      >
        ✕
      </button>
    </div>
  );
}
