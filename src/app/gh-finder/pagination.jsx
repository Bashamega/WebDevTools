import React from "react";

function getPages(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("…" + p);
    out.push(p);
  });
  return out;
}

export default function Pagination({
  currentPage,
  setCurrentPage,
  resultsPerPage,
  totalResults,
  isDarkMode,
}) {
  const totalPages = Math.ceil(totalResults / resultsPerPage);
  if (totalPages <= 1) return null;

  const base = `h-10 min-w-10 px-3 rounded-lg text-sm font-medium transition focus:outline-hidden focus:ring-2 focus:ring-blue-500 disabled:opacity-40 disabled:cursor-not-allowed ${
    isDarkMode
      ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
      : "bg-white text-gray-700 hover:bg-gray-200 border border-gray-300"
  }`;

  return (
    <nav
      aria-label="Pagination"
      className="flex justify-center gap-1.5 mt-6 flex-wrap"
    >
      <button
        className={base}
        disabled={currentPage === 1}
        onClick={() => setCurrentPage(currentPage - 1)}
      >
        Prev
      </button>
      {getPages(currentPage, totalPages).map((p) =>
        typeof p === "string" ? (
          <span key={p} className="h-10 px-1 flex items-end pb-1">
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => setCurrentPage(p)}
            aria-current={p === currentPage ? "page" : undefined}
            className={
              p === currentPage
                ? "h-10 min-w-10 px-3 rounded-lg text-sm font-semibold bg-blue-600 text-white"
                : base
            }
          >
            {p}
          </button>
        ),
      )}
      <button
        className={base}
        disabled={currentPage === totalPages}
        onClick={() => setCurrentPage(currentPage + 1)}
      >
        Next
      </button>
    </nav>
  );
}
