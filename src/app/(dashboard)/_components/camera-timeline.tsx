import Link from "next/link";
import { addDays, formatVnDateTime, vnDateKey, VN_TIME_ZONE } from "@/lib/datetime";
import { buildBranchColorMap, type BranchColor } from "@/lib/branch-colors";
import { ORDER_STATUS_LABEL } from "@/lib/labels";
import { BookingBar } from "./booking-bar";
import {
  countLanes,
  DAYS_IN_WEEK,
  layoutTimelineBars,
  type TimelineBar,
} from "@/lib/rental-timeline";
import type { TimelineBookingRow, TimelineCamera } from "@/server/queries/timeline.queries";

const WEEKDAY_LABELS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ Nhật"];
/** Cột nhãn máy + 7 cột ngày. */
const GRID_COLUMNS = `11rem repeat(${DAYS_IN_WEEK}, minmax(7rem, 1fr))`;
const MAINTENANCE_TINT = "bg-yellow-50";
const FALLBACK_COLOR: BranchColor = { bg: "#EEECE6", border: "#CFCBC0", text: "#4A4842" };

type Bar = TimelineBar<TimelineBookingRow>;

/**
 * Bảng lịch tuần: mỗi máy một dòng (nhóm theo dòng máy), mỗi lượt thuê là một thanh
 * trải qua các ngày thuê, tô màu theo cơ sở của đơn (kèm cảnh báo đỏ nếu máy không thuộc cơ sở đó). Chỉ đọc — bấm thanh để mở đơn.
 */
export function CameraTimeline({
  weekStart,
  cameras,
  bookings,
  branches,
  now = new Date(),
}: {
  weekStart: Date;
  cameras: TimelineCamera[];
  bookings: TimelineBookingRow[];
  branches: { id: string; createdAt: Date; color: string | null }[];
  now?: Date;
}) {
  const branchColors = buildBranchColorMap(branches);
  const barsByCamera = layoutTimelineBars(bookings, weekStart);
  const days = Array.from({ length: DAYS_IN_WEEK }, (_, index) => addDays(weekStart, index));
  const todayKey = vnDateKey(now);

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-white">
      <div className="min-w-[60rem]">
        <div className="grid bg-accent text-paper" style={{ gridTemplateColumns: GRID_COLUMNS }}>
          <div className="sticky left-0 z-20 bg-accent p-2 text-sm font-medium">Máy</div>
          {days.map((day, index) => {
            const isToday = vnDateKey(day) === todayKey;
            return (
              <div
                key={index}
                className={`border-l border-paper/30 p-2 text-center text-sm ${
                  isToday ? "bg-ink/30 font-semibold" : ""
                }`}
              >
                {WEEKDAY_LABELS[index]}
                <div className="text-xs opacity-80">{formatDayMonthYear(day)}</div>
              </div>
            );
          })}
        </div>

        {cameras.map((camera, index) => (
          <CameraRow
            key={camera.id}
            camera={camera}
            bars={barsByCamera.get(camera.id)}
            days={days}
            todayKey={todayKey}
            startsModelGroup={index > 0 && cameras[index - 1].cameraModel.name !== camera.cameraModel.name}
            branchColors={branchColors}
            now={now}
          />
        ))}

        {cameras.length === 0 && (
          <p className="p-5 text-sm text-ink/50">
            Chưa có máy nào đang sử dụng.{" "}
            <Link href="/cameras" className="text-accent underline">
              Thêm máy
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

function CameraRow({
  camera,
  bars,
  days,
  todayKey,
  startsModelGroup,
  branchColors,
  now,
}: {
  camera: TimelineCamera;
  bars: Bar[] | undefined;
  days: Date[];
  todayKey: string;
  startsModelGroup: boolean;
  branchColors: Map<string, BranchColor>;
  now: Date;
}) {
  const lanes = countLanes(bars);
  const maintenance = camera.status === "MAINTENANCE";
  const rowSpan = `1 / span ${lanes}`;

  return (
    <div
      className={`grid border-b border-line ${startsModelGroup ? "border-t-2 border-t-ink/40" : ""}`}
      style={{
        gridTemplateColumns: GRID_COLUMNS,
        gridTemplateRows: `repeat(${lanes}, minmax(2.25rem, auto))`,
      }}
    >
      <div
        className={`sticky left-0 z-10 flex flex-col justify-center border-r border-line p-2 text-sm ${
          maintenance ? MAINTENANCE_TINT : "bg-white"
        }`}
        style={{ gridColumn: 1, gridRow: rowSpan }}
      >
        <span className="font-semibold">{camera.cameraModel.name}</span>
        <span className="text-xs text-ink/55">
          {camera.assetCode}
          {maintenance && " · Bảo trì"}
        </span>
      </div>

      {days.map((day, index) => (
        <div
          key={index}
          className={`border-l border-line ${
            maintenance ? MAINTENANCE_TINT : vnDateKey(day) === todayKey ? "bg-accent/5" : ""
          }`}
          style={{ gridColumn: index + 2, gridRow: rowSpan }}
        />
      ))}

      {bars?.map((bar) => (
        <BarItem
          key={`${bar.booking.order.id}-${bar.lane}`}
          bar={bar}
          camera={camera}
          color={branchColors.get(bar.booking.order.branchId) ?? FALLBACK_COLOR}
          now={now}
        />
      ))}
    </div>
  );
}

function BarItem({
  bar,
  camera,
  color,
  now,
}: {
  bar: Bar;
  camera: TimelineCamera;
  color: BranchColor;
  now: Date;
}) {
  const { booking, startCol, span, lane, continuesBefore, continuesAfter } = bar;
  const { order } = booking;
  const wrongBranch = camera.branchId !== order.branchId;

  const lines = buildDetailLines(booking, now);
  const warningLine = wrongBranch ? WRONG_BRANCH_MESSAGE : null;
  const overdue = isOverdue(booking, now);

  return (
    <BookingBar
      href={`/orders/${order.id}`}
      title={[...lines.slice(0, 2), ...(warningLine ? [`⚠ ${warningLine}`] : []), ...lines.slice(2)].join("\n")}
      detailLines={lines.slice(1)}
      modalTitle={`${order.orderCode} — ${ORDER_STATUS_LABEL[order.status]}${overdue ? " (trễ hạn trả)" : ""}`}
      warningLine={warningLine}
      className={`z-10 m-0.5 flex items-center gap-1 overflow-hidden border px-2 py-1 text-xs hover:brightness-95 ${
        continuesBefore ? "rounded-l-none border-l-0" : "rounded-l"
      } ${continuesAfter ? "rounded-r-none border-r-0" : "rounded-r"}`}
      style={{
        gridColumn: `${startCol + 1} / span ${span}`,
        gridRow: lane + 1,
        backgroundColor: color.bg,
        borderColor: color.border,
        color: color.text,
      }}
    >
      {wrongBranch && <WarningIcon />}
      <span className="truncate">
        {continuesBefore && "◀ "}
        {buildLabel(booking)}
        {continuesAfter && " ▶"}
      </span>
    </BookingBar>
  );
}

/** Biểu tượng cảnh báo đỏ: máy đang không thuộc cơ sở của đơn thuê. */
export function WarningIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#dc2626"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="Máy không thuộc cơ sở của đơn"
      className="shrink-0"
    >
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

function buildLabel({ order }: TimelineBookingRow): string {
  const { customer, notes } = order;
  const name = customer.contactChannel ? `${customer.name} (${customer.contactChannel})` : customer.name;
  return notes ? `${name} · ${notes}` : name;
}

const WRONG_BRANCH_MESSAGE = "Máy không thuộc cơ sở của đơn này";

function isOverdue(booking: TimelineBookingRow, now: Date): boolean {
  return booking.order.status === "RENTING" && booking.returnDueAt.getTime() < now.getTime();
}

/**
 * Các dòng thông tin của một đơn (dùng cho tooltip khi rê chuột và hộp thoại khi nhấn giữ).
 * Dòng đầu là tiêu đề (mã đơn — trạng thái), tiếp theo là cơ sở rồi đến chi tiết.
 * Cảnh báo sai cơ sở được thêm riêng ở nơi hiển thị.
 */
function buildDetailLines(booking: TimelineBookingRow, now: Date): string[] {
  const { order } = booking;
  const overdue = isOverdue(booking, now);
  return [
    `${order.orderCode} — ${ORDER_STATUS_LABEL[order.status]}${overdue ? " (trễ hạn trả)" : ""}`,
    `Cơ sở: ${order.branch.name}`,
    buildLabel(booking),
    `Nhận: ${formatVnDateTime(booking.start)}`,
    `Hạn trả: ${formatVnDateTime(booking.returnDueAt)}`,
    booking.start.getTime() !== booking.end.getTime() && booking.end.getTime() !== booking.returnDueAt.getTime()
      ? `Đã trả: ${formatVnDateTime(booking.end)}`
      : null,
    `${booking.rentalDays} ngày`,
  ].filter((line): line is string => line !== null);
}

function formatDayMonthYear(date: Date): string {
  return date.toLocaleDateString("vi-VN", {
    timeZone: VN_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
