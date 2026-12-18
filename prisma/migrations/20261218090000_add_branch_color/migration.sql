-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "color" VARCHAR(20);

COMMENT ON COLUMN "branches"."color" IS 'Khóa màu hiển thị của cơ sở trên timeline dashboard (xem src/lib/branch-colors.ts). NULL: tự gán màu chưa dùng.';
