/**
 * Màu thanh lượt thuê theo cơ sở trên bảng lịch máy. Mỗi cơ sở tự động nhận một màu theo
 * thứ tự tạo (cơ sở cũ nhất = màu đầu tiên), nên màu ổn định và không cần lưu trong DB.
 * Bảng màu là các tông đất dịu, hài hòa với màu chủ đạo xanh lục của hệ thống.
 * Quá 8 cơ sở thì quay vòng lại từ màu đầu.
 */
export type BranchColor = { bg: string; border: string; text: string };

export const BRANCH_PALETTE: BranchColor[] = [
  { bg: "#DCEBE5", border: "#9CC3B6", text: "#1F4A3F" }, // xanh rêu
  { bg: "#F3E0D6", border: "#D9A58A", text: "#7A3F25" }, // đất nung
  { bg: "#F4EAC8", border: "#D8C078", text: "#6B5516" }, // vàng nghệ
  { bg: "#DCE6F0", border: "#9DB5CE", text: "#2F4A66" }, // xanh bụi
  { bg: "#E9DDEA", border: "#BC9CBF", text: "#5A3A5E" }, // tím mận
  { bg: "#E5EACF", border: "#B3BE85", text: "#4A5420" }, // ô liu
  { bg: "#F2DADC", border: "#D39EA3", text: "#763540" }, // hồng đất
  { bg: "#D9E8EC", border: "#92BAC4", text: "#25505C" }, // xanh đá
];

export function buildBranchColorMap(
  branches: { id: string; createdAt: Date }[]
): Map<string, BranchColor> {
  const sorted = [...branches].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)
  );
  return new Map(sorted.map((branch, index) => [branch.id, BRANCH_PALETTE[index % BRANCH_PALETTE.length]]));
}
