import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/tauri";

/** 工具箱的插件列表（内置仓库 + 已安装标记）。 */
export function usePlugins() {
  const query = useQuery({
    queryKey: ["plugins"],
    queryFn: () => api.listPlugins(),
  });
  // 后端永远返回数组，这里再兜一层：拿到 null 也不让下游崩。
  // 赛道包清单要遍历（找日期规则 / 语料包），null 传进去会直接抛。
  return { ...query, data: query.data ?? [] };
}

/** 下载 / 卸载插件。 */
export function usePluginMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["plugins"] });

  return {
    install: useMutation({
      mutationFn: (id: string) => api.installPlugin(id),
      onSuccess: invalidate,
    }),
    uninstall: useMutation({
      mutationFn: (id: string) => api.uninstallPlugin(id),
      onSuccess: invalidate,
    }),
  };
}

/** 某个插件的选项当前值。没装插件时传 null，不发请求。 */
export function usePluginOptions(pluginId: string | null) {
  return useQuery({
    queryKey: ["plugin-options", pluginId],
    queryFn: () => api.listPluginOptions(pluginId as string),
    enabled: Boolean(pluginId),
  });
}

/** 保存插件选项。 */
export function usePluginOptionMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({
      pluginId,
      key,
      value,
    }: {
      pluginId: string;
      key: string;
      value: string;
    }) => api.setPluginOption(pluginId, key, value),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["plugin-options", vars.pluginId] });
      // 复习卡的每日上限 / 只复习未订正由插件选项驱动，改完立即重抽。
      qc.invalidateQueries({ queryKey: ["mistake-review"] });
    },
  });
}

/** 教材源插件的教材清单。没装插件时传 null，不发请求。 */
export function usePluginTextbookCatalog(pluginId: string | null) {
  return useQuery({
    queryKey: ["plugin-textbook-catalog", pluginId],
    queryFn: () => api.listPluginTextbookCatalog(pluginId as string),
    enabled: Boolean(pluginId),
  });
}

/** 下载一本教材。只下用户点的那一本，分片的书由后端接成一个 PDF。 */
export function useTextbookDownloadMutation() {
  return useMutation({
    mutationFn: ({
      pluginId,
      path,
    }: {
      pluginId: string;
      path: string;
    }) => api.downloadPluginTextbook(pluginId, path),
  });
}