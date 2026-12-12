"use client";

// A phone picker with thousands of options blocks the whole sheet on mount.
export const MAX_PAGE_OPTIONS = 128;
export function WildsPageJump({label, page, pages, onPage}: {
  label: string; page: number; pages: number; onPage: (index: number) => void;
}) {
  const current = String(page + 1);
  return <label className="wilds-page-jump">
    <input key={current} aria-label={label} inputMode="numeric" enterKeyHint="go" type="text"
      defaultValue={current} maxLength={String(pages).length} onFocus={e => e.currentTarget.select()}
      onKeyDown={e => {
        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = current; e.currentTarget.blur(); }
      }}
      onBlur={e => {
        const value = e.currentTarget.value.trim();
        const next = /^\d+$/.test(value) ? Math.max(1, Math.min(pages, Number(value))) : page + 1;
        e.currentTarget.value = String(next);
        if (next !== page + 1) onPage(next - 1);
      }} />
    <span> / {pages}</span>
  </label>;
}
