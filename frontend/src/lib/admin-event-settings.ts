import type { AdminCategoryView, AdminEventSettingsView, CategoryUpdateRequest, EventExtrasUpdateRequest, EventScheduleUpdateRequest, EventStatusName } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export function fetchEventSettings(signal?: AbortSignal): Promise<ApiResult<AdminEventSettingsView>> {
  return apiRequest<AdminEventSettingsView>("/admin/event-settings", signal ? { signal } : {});
}

export function updateCategory(id: string, body: CategoryUpdateRequest, csrfToken: string): Promise<ApiResult<AdminCategoryView>> {
  return apiRequest<AdminCategoryView>(`/admin/event-settings/categories/${encodeURIComponent(id)}`, { method: "PATCH", body, csrfToken });
}

export function updateEventStatus(status: EventStatusName, expectedUpdatedAt: string, csrfToken: string): Promise<ApiResult<AdminEventSettingsView>> {
  return apiRequest<AdminEventSettingsView>("/admin/event-settings/event", { method: "PATCH", body: { status, expectedUpdatedAt }, csrfToken });
}

/** Date/time/venue + technical meeting. */
export function updateEventSchedule(body: EventScheduleUpdateRequest, csrfToken: string): Promise<ApiResult<AdminEventSettingsView>> {
  return apiRequest<AdminEventSettingsView>("/admin/event-settings/schedule", { method: "PATCH", body, csrfToken });
}

/** ISO instant → WIB wall-clock parts for date/time inputs ("2026-12-12", "15:00"). */
export function toWib(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** WIB wall-clock inputs → ISO with the +07:00 offset (Indonesia has no daylight saving). */
export const fromWib = (date: string, time: string) => (date && time ? `${date}T${time}:00+07:00` : null);

/** Shared benefits (both categories) + Mini Tournament prize pool. */
export function updateEventExtras(body: EventExtrasUpdateRequest, csrfToken: string): Promise<ApiResult<AdminEventSettingsView>> {
  return apiRequest<AdminEventSettingsView>("/admin/event-settings/extras", { method: "PATCH", body, csrfToken });
}

export { formatRupiah } from "./format";
