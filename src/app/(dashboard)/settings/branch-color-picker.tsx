import { BRANCH_PALETTE } from "@/lib/branch-colors";

/** Chọn màu hiển thị của cơ sở trên timeline: các ô màu dạng radio, thuần CSS. */
export function BranchColorPicker({ defaultValue }: { defaultValue?: string | null }) {
  return (
    <fieldset className="text-sm">
      <legend className="mb-1 block text-ink/70">Màu hiển thị trên dashboard</legend>
      <div className="flex flex-wrap gap-2">
        {BRANCH_PALETTE.map((color) => (
          <label key={color.key} title={color.label} className="cursor-pointer">
            <input
              type="radio"
              name="color"
              value={color.key}
              defaultChecked={color.key === defaultValue}
              className="peer sr-only"
            />
            <span
              className="block h-8 w-8 rounded-md border-2 peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-1 peer-focus-visible:ring-2 peer-focus-visible:ring-accent"
              style={{ backgroundColor: color.bg, borderColor: color.border }}
            >
              <span className="sr-only">{color.label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
