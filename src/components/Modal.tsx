import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
};

export const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * 同时打开的模态层栈：Escape 和 Tab 只交给最上面那一层。
 * 没有它时，父 Modal 上叠一个 ConfirmDialog 会一次 Esc 关掉两层。
 */
const dialogStack: number[] = [];
let nextDialogId = 0;

/** 供非 Modal 底座的浮层（抽屉、报告弹层）接入同一套叠层判定。 */
export function pushDialog(): number {
  const id = ++nextDialogId;
  dialogStack.push(id);
  return id;
}

export function popDialog(id: number): void {
  const index = dialogStack.indexOf(id);
  if (index >= 0) dialogStack.splice(index, 1);
}

export function isTopDialog(id: number): boolean {
  return dialogStack[dialogStack.length - 1] === id;
}

/**
 * 统一模态层：Esc 关闭、打开时把焦点移进弹窗、Tab 在弹窗内循环、关闭后归还焦点。
 *
 * onClose 用 ref 保存，避免调用方传内联函数时每次渲染都重置焦点。
 */
export function Modal({ open, title, onClose, children, footer, wide = false }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = pushDialog();
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopDialog(id)) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;

      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      popDialog(id);
      document.removeEventListener("keydown", onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-2 shadow-2xl outline-none ${
          wide ? "max-w-lg" : "max-w-md"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题与页脚固定，只有中间的内容滚动：长表单（常用时段、任务表单）也能随时点到保存。 */}
        <div className="flex items-start justify-between gap-3 border-b border-white/5 p-5 pb-3">
          <h2 className="font-display text-lg text-ink">{title}</h2>
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-ink-muted hover:bg-white/5"
            onClick={onClose}
            aria-label="关闭"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-white/5 p-5 pt-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
