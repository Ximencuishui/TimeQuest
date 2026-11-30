import { useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { readFile, stat } from "@tauri-apps/plugin-fs";
import { useGoalMutations, useGoals } from "../hooks/useGoals";
import { usePlugins } from "../hooks/usePlugins";
import { useSubjectMutations, useSubjects } from "../hooks/useSubjects";
import { useActiveTrack } from "../hooks/useTracks";
import { useUpdateUserProfile, useUserProfile } from "../hooks/useUserProfile";
import { backendErrorDetail } from "../lib/backendError";
import { DEFAULT_EXAM_DATE, DEFAULT_GOAL_NAME } from "../lib/constants";
import { resolveDateRule } from "../lib/examDate";
import { resolvePrimaryGoal } from "../lib/goals";
import { dateRuleForTrack } from "../lib/track";
import type { Subject, UserProfile } from "../types";
import { RegionSelect } from "./RegionSelect";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  DEFAULT_USER_PROFILE,
  GRADES,
  avatarSizeError,
  parseProfileDraft,
  profileToDraft,
  targetHint,
  type ProfileDraft,
} from "../lib/profile";

/** 一科在表单里的临时值。全是字符串，方便直接编辑。 */
type SubjectDraft = {
  label: string;
  fullMark: string;
  goal: string;
  unit: string;
};

function subjectToDraft(subject: Subject): SubjectDraft {
  return {
    label: subject.label,
    fullMark: subject.fullMark == null ? "" : String(subject.fullMark),
    goal: subject.goal == null ? "" : String(subject.goal),
    unit: subject.unit ?? "",
  };
}

/** 空字符串表示「这一科不按满分折算」。 */
function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function mimeFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/png";
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: mime });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("读取图片失败"));
    reader.readAsDataURL(blob);
  });
}

function shrinkDataUrl(dataUrl: string, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("图片无法读取"));
    img.src = dataUrl;
  });
}

async function fileToAvatar(bytes: Uint8Array, mime: string): Promise<string> {
  const dataUrl = await bytesToDataUrl(bytes, mime);
  try {
    return await shrinkDataUrl(dataUrl);
  } catch {
    return dataUrl;
  }
}

export function ProfileSetting() {
  const { data } = useUserProfile();
  const update = useUpdateUserProfile();
  const { data: goals = [] } = useGoals();
  const { upsert: upsertGoal } = useGoalMutations();
  // 科目跟着当前赛道走：换赛道就是换一套科目。
  const { trackId: activeTrackId, track } = useActiveTrack();
  // 赛道包：日期规则以包里的为准，没有包才用同名内置模板的。
  const { data: plugins = [] } = usePlugins();
  const { data: subjects = [] } = useSubjects(activeTrackId);
  const { upsert: upsertSubject, remove: removeSubject } = useSubjectMutations();
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [subjectDrafts, setSubjectDrafts] = useState<Record<number, SubjectDraft>>({});
  const [error, setError] = useState("");
  const [pendingExamDate, setPendingExamDate] = useState<string | null>(null);
  const [pendingSubject, setPendingSubject] = useState<Subject | null>(null);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const view = draft ?? profileToDraft(data ?? DEFAULT_USER_PROFILE);
  const parsed = parseProfileDraft(view);
  const savedGrade = (data ?? DEFAULT_USER_PROFILE).grade;

  const edit = (patch: Partial<ProfileDraft>) => {
    setError("");
    setDraft({ ...view, ...patch });
  };

  const editSubject = (id: number, patch: Partial<SubjectDraft>) => {
    setSubjectDrafts((current) => ({
      ...current,
      // 第一次改动时以库里那份为底，不然会把别的字段丢掉。
      [id]: { ...(current[id] ?? baseSubjectDraft(id)), ...patch },
    }));
  };

  /** 某一科的当前表单值。没编辑过就用库里那份。 */
  const subjectView = (subject: Subject): SubjectDraft =>
    subjectDrafts[subject.id] ?? subjectToDraft(subject);

  /** 新科目还没有 id 时拿不到底稿，先给一份空的。 */
  const baseSubjectDraft = (id: number): SubjectDraft => {
    const subject = subjects.find((item) => item.id === id);
    return subject
      ? subjectToDraft(subject)
      : { label: "", fullMark: "", goal: "", unit: "" };
  };

  /** 离开输入框就落库：科目在 `subjects` 表，不跟档案一起保存。 */
  const saveSubject = (subject: Subject) => {
    const current = subjectView(subject);
    const label = current.label.trim();
    if (!label) {
      setError("科目名称不能为空");
      return;
    }
    upsertSubject.mutate({
      id: subject.id,
      trackId: subject.trackId,
      key: subject.key,
      label,
      fullMark: parseOptionalNumber(current.fullMark),
      goal: parseOptionalNumber(current.goal),
      unit: current.unit.trim() || null,
    });
  };

  const addSubject = () => {
    upsertSubject.mutate({
      label: "新科目",
      goal: null,
      fullMark: null,
      unit: null,
      // 新科目必须挂到当前赛道：不挂的话按赛道筛选时它立刻就看不见了。
      trackId: activeTrackId,
    });
  };

  const dropSubject = (subject: Subject) => {
    setPendingSubject(subject);
  };

  const applyAvatar = (avatar: string | null) => {
    edit({ avatar });
  };

  const onPick = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          { name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
        ],
      });
      if (typeof selected !== "string" || !selected) return;
      const info = await stat(selected);
      const sizeError = avatarSizeError(info.size);
      if (sizeError) {
        setError(sizeError);
        return;
      }
      const bytes = await readFile(selected);
      const readError = avatarSizeError(bytes.byteLength);
      if (readError) {
        setError(readError);
        return;
      }
      applyAvatar(await fileToAvatar(bytes, mimeFromPath(selected)));
    } catch {
      fileRef.current?.click();
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const sizeError = avatarSizeError(file.size);
    if (sizeError) {
      setError(sizeError);
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const readError = avatarSizeError(bytes.byteLength);
    if (readError) {
      setError(readError);
      return;
    }
    applyAvatar(await fileToAvatar(bytes, file.type || "image/png"));
  };

  /**
   * 写主目标。
   *
   * 4.0 的成绩页只认主目标的 `target_score`：它才是目标线的唯一权威源。
   * 档案里的 `total_target` 降级成兼容列，这里把两者一起写，
   * 档案就相当于主目标的编辑入口；读的一侧（成绩页）不回头读档案。
   */
  const writePrimaryGoal = (options: {
    examDate: string | null;
    totalTarget: number | null;
  }) => {
    const primary = resolvePrimaryGoal(goals);
    upsertGoal.mutate({
      id: primary?.id,
      name: primary?.name ?? DEFAULT_GOAL_NAME,
      date: options.examDate ?? primary?.date ?? DEFAULT_EXAM_DATE,
      kind: primary?.kind ?? "exam",
      isPrimary: true,
      targetScore: options.totalTarget,
      // 「清空总分目标」是显式动作：接口层 null 与「不传」同义，
      // 光传 null 分不清「不改」和「清空」。
      clearTargetScore: options.totalTarget == null,
    });
  };

  const saveProfile = async (profile: UserProfile, examDate: string | null) => {
    await update.mutateAsync(profile);
    writePrimaryGoal({ examDate, totalTarget: profile.total_target });
    setDraft(null);
    setPendingExamDate(null);
  };

  const onSave = async () => {
    if (!parsed.ok) return;
    setError("");
    const primary = resolvePrimaryGoal(goals);
    // 目标日期按当前赛道的规则算。没有规则的赛道保留用户已有的日期，
    // 不能拿别的赛道的规则盖上去。
    const rule = dateRuleForTrack(track?.name, plugins);
    const nextDate = rule
      ? resolveDateRule(rule, parsed.profile.grade)
      : primary?.date ?? "";
    const gradeChanged = parsed.profile.grade !== savedGrade;
    if (gradeChanged && primary?.date !== nextDate) {
      setPendingExamDate(nextDate);
      return;
    }
    try {
      await saveProfile(parsed.profile, null);
    } catch (e) {
      setError(backendErrorDetail(e, "保存失败，请稍后再试。"));
    }
  };

  const confirmGradeDate = async () => {
    if (!parsed.ok || !pendingExamDate) return;
    setError("");
    try {
      await saveProfile(parsed.profile, pendingExamDate);
    } catch (e) {
      setError(backendErrorDetail(e, "更新目标日期失败，请稍后再试。"));
    }
  };

  const dismissGradePrompt = () => {
    const saved = data ?? DEFAULT_USER_PROFILE;
    setPendingExamDate(null);
    setDraft((current) => {
      const base = current ?? profileToDraft(saved);
      return { ...base, grade: saved.grade };
    });
  };

  // 各科目标合计跟着输入框实时变，方便对照总分目标。
  const goalSum = subjects.reduce((sum, subject) => {
    const raw = subjectView(subject).goal;
    const value = raw.trim() === "" ? 0 : Number(raw);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

  const hint = parsed.ok
    ? targetHint(goalSum, parsed.profile.total_target)
    : parsed.message;

  return (
    <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-4">
      <h2 className="font-display text-lg">个人档案</h2>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave();
        }}
      >
        <div className="flex items-center gap-4">
          <button
            type="button"
            aria-label="上传头像"
            className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-surface-3 text-xs text-ink-muted"
            onClick={() => void onPick()}
          >
            {view.avatar ? (
              <img src={view.avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              "上传"
            )}
          </button>
          <div className="min-w-0 text-sm text-ink-muted">
            <p>点击头像选择图片，保存后写入档案。</p>
            {view.avatar ? (
              <button
                type="button"
                className="mt-1 text-xs text-ink hover:underline"
                onClick={() => applyAvatar(null)}
              >
                移除头像
              </button>
            ) : null}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onFile(file);
            }}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label htmlFor="profile-grade" className="block text-sm">
            年级
            <select
              id="profile-grade"
              className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
              value={view.grade}
              onChange={(event) => edit({ grade: event.target.value })}
            >
              {(GRADES as readonly string[]).includes(view.grade) ? null : (
                <option value={view.grade}>{view.grade || "未选择"}</option>
              )}
              {GRADES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="profile-region" className="block text-sm">
            地区
            <RegionSelect
              id="profile-region"
              value={view.region}
              onChange={(region) => edit({ region })}
            />
          </label>
        </div>

        <div>
          <label htmlFor="profile-total-target" className="block text-sm">
            总分目标
            <input
              id="profile-total-target"
              inputMode="numeric"
              className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
              value={view.totalTarget}
              onChange={(event) => edit({ totalTarget: event.target.value })}
            />
          </label>

          <div className="mt-4">
            <div className="flex items-center justify-between">
              <p className="text-sm">科目</p>
              <button
                type="button"
                className="rounded-lg border border-white/15 px-3 py-1.5 text-sm"
                onClick={addSubject}
              >
                添加科目
              </button>
            </div>
            {subjects.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">这条赛道还没有科目。</p>
            ) : (
              <div className="mt-2 space-y-2">
                {subjects.map((subject) => {
                  const current = subjectView(subject);
                  return (
                    <div
                      key={subject.id}
                      className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-4"
                    >
                      <label className="block text-sm" htmlFor={`subject-label-${subject.id}`}>
                        科目
                        <input
                          id={`subject-label-${subject.id}`}
                          aria-label={`${current.label || "科目"} 名称`}
                          className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
                          value={current.label}
                          onChange={(event) =>
                            editSubject(subject.id, { label: event.target.value })
                          }
                          onBlur={() => saveSubject(subject)}
                        />
                      </label>
                      <label className="block text-sm" htmlFor={`subject-full-${subject.id}`}>
                        满分
                        <input
                          id={`subject-full-${subject.id}`}
                          aria-label={`${current.label || "科目"} 满分`}
                          inputMode="numeric"
                          className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
                          value={current.fullMark}
                          onChange={(event) =>
                            editSubject(subject.id, { fullMark: event.target.value })
                          }
                          onBlur={() => saveSubject(subject)}
                        />
                      </label>
                      <label className="block text-sm" htmlFor={`subject-goal-${subject.id}`}>
                        目标
                        <input
                          id={`subject-goal-${subject.id}`}
                          aria-label={`${current.label || "科目"} 目标`}
                          inputMode="numeric"
                          className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
                          value={current.goal}
                          onChange={(event) =>
                            editSubject(subject.id, { goal: event.target.value })
                          }
                          onBlur={() => saveSubject(subject)}
                        />
                      </label>
                      <label className="block text-sm" htmlFor={`subject-unit-${subject.id}`}>
                        单位
                        <input
                          id={`subject-unit-${subject.id}`}
                          aria-label={`${current.label || "科目"} 单位`}
                          className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm"
                          value={current.unit}
                          onChange={(event) =>
                            editSubject(subject.id, { unit: event.target.value })
                          }
                          onBlur={() => saveSubject(subject)}
                        />
                      </label>
                      <button
                        type="button"
                        className="text-sm text-ink-muted hover:underline sm:col-span-4 sm:text-right"
                        onClick={() => dropSubject(subject)}
                      >
                        删除「{current.label || subject.label}」
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p id="subject-target-hint" className="mt-3 text-sm text-zinc-400">
            {hint}
          </p>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-accent px-3 py-2 text-sm text-white disabled:opacity-40"
          disabled={!parsed.ok || update.isPending}
        >
          保存档案
        </button>
        <ConfirmDialog
          open={pendingExamDate != null}
          title="年级会改目标日期"
          description={`年级改为「${view.grade}」后，目标日期将改为 ${pendingExamDate ?? ""}。`}
          confirmLabel="更新目标日期"
          onConfirm={() => void confirmGradeDate()}
          onClose={dismissGradePrompt}
        />
        <ConfirmDialog
          open={pendingSubject != null}
          title="彻底删除这个科目？"
          description={`「${pendingSubject?.label ?? ""}」会被永久删除，关联的目标与成绩不再可用，无法恢复。`}
          confirmLabel="彻底删除"
          tone="danger"
          error={subjectError}
          onConfirm={async () => {
            if (!pendingSubject) return;
            try {
              await removeSubject.mutateAsync(pendingSubject.id);
              setSubjectError(null);
              setPendingSubject(null);
            } catch (e) {
              setSubjectError(backendErrorDetail(e, "删除失败，请稍后再试。"));
            }
          }}
          onClose={() => {
            setSubjectError(null);
            setPendingSubject(null);
          }}
        />
        {error ? <p className="text-sm text-ink-muted">{error}</p> : null}
      </form>
    </section>
  );
}
