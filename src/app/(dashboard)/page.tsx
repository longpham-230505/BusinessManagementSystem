import Link from "next/link";
import { addDays, parseWeekParam, VN_TIME_ZONE, vnDateKey } from "@/lib/datetime";
import { buildBranchColorMap } from "@/lib/branch-colors";
import { loadCameraTimeline } from "@/server/queries/timeline.queries";
import { CameraTimeline, WarningIcon } from "./_components/camera-timeline";

const NAV_BUTTON_CLASS = "rounded border border-line px-3 py-1.5 text-sm hover:bg-ink/5";

const weekHref = (weekStart: Date) => `/?week=${vnDateKey(weekStart)}`;

function formatDayMonth(date: Date, withYear: boolean): string {
  return date.toLocaleDateString("vi-VN", {
    timeZone: VN_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** Dashboard: lịch tuần của từng máy ảnh (ai thuê, từ ngày nào đến ngày nào). */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const weekStart = parseWeekParam(week);
  const weekEnd = addDays(weekStart, 6);
  const { cameras, bookings, branches } = await loadCameraTimeline(weekStart);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium">
            Lịch tuần {formatDayMonth(weekStart, false)} – {formatDayMonth(weekEnd, true)}
          </h1>
        </div>
        <Link
          href="/orders/new/rental"
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper"
        >
          Tạo đơn thuê
        </Link>
      </header>

      <nav className="flex flex-wrap items-center gap-2">
        <Link href={weekHref(addDays(weekStart, -7))} className={NAV_BUTTON_CLASS}>
          ← Tuần trước
        </Link>
        <Link href="/" className={NAV_BUTTON_CLASS}>
          Hôm nay
        </Link>
        <Link href={weekHref(addDays(weekStart, 7))} className={NAV_BUTTON_CLASS}>
          Tuần sau →
        </Link>
        <form method="get" className="flex items-center gap-2 sm:ml-3">
          <input
            type="date"
            name="week"
            defaultValue={vnDateKey(weekStart)}
            className="rounded border border-line px-2 py-1.5 text-sm"
          />
          <button className={NAV_BUTTON_CLASS}>Đến ngày</button>
        </form>
      </nav>

      <Legend branches={branches} />

      <CameraTimeline weekStart={weekStart} cameras={cameras} bookings={bookings} branches={branches} />
    </div>
  );
}

function Legend({
  branches,
}: {
  branches: { id: string; name: string; color: string | null; createdAt: Date; deletedAt: Date | null }[];
}) {
  const colors = buildBranchColorMap(branches);
  return (
    <ul className="flex flex-wrap items-center gap-2 text-xs">
      {branches
        .filter((branch) => !branch.deletedAt)
        .map((branch) => {
          const color = colors.get(branch.id)!;
          return (
            <li
              key={branch.id}
              className="rounded border px-2 py-0.5"
              style={{ backgroundColor: color.bg, borderColor: color.border, color: color.text }}
            >
              {branch.name}
            </li>
          );
        })}
      <li className="rounded border border-yellow-300 bg-yellow-50 px-2 py-0.5 text-yellow-900">
        Máy đang bảo trì
      </li>
      <li className="flex items-center gap-1 text-ink/70">
        <WarningIcon />
        Máy không thuộc cơ sở của đơn
      </li>
    </ul>
  );
}
