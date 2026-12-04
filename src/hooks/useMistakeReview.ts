import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/tauri";

/** 复习卡相关查询的统一前缀，插件选项变更时一起失效。 */
export const MISTAKE_REVIEW_QUERY_KEY = "mistake-review";

/** 按科目抽当天的复习卡；subject 为 null 表示全部科目。 */
export function useMistakeReviewCards(subject: string | null) {
  return useQuery({
    queryKey: [MISTAKE_REVIEW_QUERY_KEY, "cards", subject ?? "全部"],
    queryFn: () => api.listMistakeReviewCards(subject),
  });
}

/** 今日面板与 Widget 共用的待复习数量。 */
export function useMistakeReviewCounts() {
  return useQuery({
    queryKey: [MISTAKE_REVIEW_QUERY_KEY, "counts"],
    queryFn: () => api.mistakeReviewCounts(),
  });
}

export function useMistakeReviewMutations() {
  const qc = useQueryClient();
  const invalidate = () =>
    qc.invalidateQueries({ queryKey: [MISTAKE_REVIEW_QUERY_KEY] });

  return {
    complete: useMutation({
      mutationFn: (id: number) => api.completeMistakeReview(id),
      onSuccess: invalidate,
    }),
  };
}
