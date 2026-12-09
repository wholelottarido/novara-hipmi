import type { AdminReportView, ReportCsvKind } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export function fetchReport(signal?: AbortSignal): Promise<ApiResult<AdminReportView>> {
  return apiRequest<AdminReportView>("/admin/reports", signal ? { signal } : {});
}

/** Same-origin download (session cookie); the server audits every export. */
export const reportCsvUrl = (kind: ReportCsvKind) => `/api/v1/admin/reports/${kind}.csv`;
