import type { AdminDashboardView } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export function fetchDashboard(signal?: AbortSignal): Promise<ApiResult<AdminDashboardView>> {
  return apiRequest<AdminDashboardView>("/admin/dashboard", signal ? { signal } : {});
}
