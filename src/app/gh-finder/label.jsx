import React from "react";

export function isDarkColor(color) {
  const hex = (color || "ededed").replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
}

export default function LabelButton({
  name,
  color,
  active = false,
  removable = false,
  count,
  onClick,
}) {
  const bg = `#${color || "ededed"}`;
  const fg = isDarkColor(bg) ? "#fff" : "#000";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1 max-w-full px-2.5 py-0.5 text-xs font-semibold rounded-full truncate transition
        hover:brightness-110 focus:outline-hidden focus:ring-2 focus:ring-blue-500
        ${active ? "ring-2 ring-offset-1 ring-blue-500" : ""}`}
      style={{ backgroundColor: bg, color: fg }}
    >
      <span className="truncate">{name}</span>
      {count !== undefined && <span className="opacity-70">{count}</span>}
      {removable && <span aria-hidden="true">×</span>}
    </button>
  );
}
