/**
 * Màu thanh lượt thuê theo cơ sở trên bảng lịch máy. Mỗi cơ sở chọn một trong các màu cố định
 * dưới đây (trong Cài đặt → Cơ sở); lưu `key` của màu vào cột `branches.color`.
 * Bảng màu là các tông đất dịu, hài hòa với màu chủ đạo xanh lục của hệ thống, và tránh
 * màu vàng nhạt vì đó là màu dành riêng cho máy đang bảo trì.
 * Cơ sở chưa chọn màu (dữ liệu cũ) tự nhận màu chưa dùng theo thứ tự tạo.
 */
export type BranchColor = { bg: string; border: string; text: string };
export type BranchPaletteEntry = BranchColor & { key: string; label: string };

export const BRANCH_PALETTE: BranchPaletteEntry[] = [
  { key: "moss", label: "Xanh rêu", bg: "#DCEBE5", border: "#9CC3B6", text: "#1F4A3F" },
  { key: "terracotta", label: "Đất nung", bg: "#F3E0D6", border: "#D9A58A", text: "#7A3F25" },
  { key: "honey", label: "Cam mật ong", bg: "#F7DFC0", border: "#E0A862", text: "#7A4A0E" },
  { key: "dusty-blue", label: "Xanh bụi", bg: "#DCE6F0", border: "#9DB5CE", text: "#2F4A66" },
  { key: "plum", label: "Tím mận", bg: "#E9DDEA", border: "#BC9CBF", text: "#5A3A5E" },
  { key: "olive", label: "Ô liu", bg: "#E5EACF", border: "#B3BE85", text: "#4A5420" },
  { key: "rose", label: "Hồng đất", bg: "#F2DADC", border: "#D39EA3", text: "#763540" },
  { key: "slate-teal", label: "Xanh đá", bg: "#D9E8EC", border: "#92BAC4", text: "#25505C" },
  { key: "peach", label: "Cam đào", bg: "#F8DCCB", border: "#E8A98A", text: "#8A3B18" },
  { key: "coffee", label: "Nâu cà phê", bg: "#E6DCD2", border: "#B79F8A", text: "#51392A" },
];

const PALETTE_BY_KEY = new Map(BRANCH_PALETTE.map((entry) => [entry.key, entry]));

export const BRANCH_COLOR_KEYS = BRANCH_PALETTE.map((entry) => entry.key);

export function isBranchColorKey(value: string): boolean {
  return PALETTE_BY_KEY.has(value);
}

/** Màu đầu tiên trong bảng chưa có cơ sở nào dùng (quay về màu đầu nếu đã dùng hết). */
export function firstUnusedBranchColorKey(usedKeys: Iterable<string | null>): string {
  const used = new Set(usedKeys);
  return (BRANCH_PALETTE.find((entry) => !used.has(entry.key)) ?? BRANCH_PALETTE[0]).key;
}

export function buildBranchColorMap(
  branches: { id: string; createdAt: Date; color: string | null }[]
): Map<string, BranchColor> {
  const sorted = [...branches].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)
  );
  const result = new Map<string, BranchColor>();
  const used = new Set<string>();

  for (const branch of sorted) {
    const chosen = branch.color ? PALETTE_BY_KEY.get(branch.color) : undefined;
    if (chosen) {
      result.set(branch.id, chosen);
      used.add(chosen.key);
    }
  }

  // Cơ sở chưa chọn màu: lấy màu chưa ai dùng theo thứ tự tạo.
  let fallbackIndex = 0;
  for (const branch of sorted) {
    if (result.has(branch.id)) continue;
    const free = BRANCH_PALETTE.find((entry) => !used.has(entry.key));
    const entry = free ?? BRANCH_PALETTE[fallbackIndex++ % BRANCH_PALETTE.length];
    used.add(entry.key);
    result.set(branch.id, entry);
  }
  return result;
}
