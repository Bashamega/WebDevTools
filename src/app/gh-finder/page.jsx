"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { NavBar } from "@/components/navbar";
import Pagination from "./pagination";
import LabelButton from "./label";

const REPO_URL =
  "https://api.github.com/repos/bashamega/webdevtools/issues?state=open&per_page=100";
const CACHE_TTL = 1000 * 60 * 30;
const PAGE_SIZES = [5, 10, 25, 50];
const SORTS = {
  newest: "Newest",
  oldest: "Oldest",
  updated: "Recently updated",
  comments: "Most commented",
};

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const units = [
    ["year", 31536000],
    ["month", 2592000],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [name, secs] of units) {
    const n = Math.floor(s / secs);
    if (n >= 1) return `${n} ${name}${n > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

const SEARCH_SORT = {
  newest: ["created", "desc"],
  oldest: ["created", "asc"],
  updated: ["updated", "desc"],
  comments: ["comments", "desc"],
};

function buildSearchUrl(query, labels, labelMode, assignment, sort) {
  const parts = ["is:issue", "is:open"];
  if (query.trim()) parts.push(query.trim());
  const quoted = labels.map((l) => `"${l.replace(/"/g, "")}"`);
  if (labelMode === "any" && quoted.length) {
    // A comma-separated label list is an OR in GitHub search
    parts.push(`label:${quoted.join(",")}`);
  } else {
    quoted.forEach((l) => parts.push(`label:${l}`));
  }
  if (assignment === "assigned") parts.push("assignee:*");
  if (assignment === "unassigned") parts.push("no:assignee");
  const [sortBy, order] = SEARCH_SORT[sort] || SEARCH_SORT.newest;
  return `https://api.github.com/search/issues?q=${encodeURIComponent(
    parts.join(" "),
  )}&per_page=100&sort=${sortBy}&order=${order}`;
}

async function fetchLinkedPRs(issue) {
  try {
    const res = await fetch(`${issue.url}/timeline?per_page=100`);
    if (!res.ok) return null;
    const events = await res.json();
    return events
      .filter(
        (e) => e.event === "cross-referenced" && e.source?.issue?.pull_request,
      )
      .map((e) => e.source.issue.html_url);
  } catch {
    return null;
  }
}

export default function GhFinder() {
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [source, setSource] = useState("repo");
  const [data, setData] = useState([]);
  const [enrichFailed, setEnrichFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedLabels, setSelectedLabels] = useState([]);
  const [labelMode, setLabelMode] = useState("all");
  const [labelSearch, setLabelSearch] = useState("");
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [assignment, setAssignment] = useState("any");
  const [hasPR, setHasPR] = useState(false);
  const [sort, setSort] = useState("newest");
  const [maxResults, setMaxResults] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [hydrated, setHydrated] = useState(false);
  const prActive = hasPR && source === "repo";

  const cache = useRef(new Map());

  // Hydrate filters from URL
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("q")) {
      setSearchQuery(p.get("q"));
      setDebouncedQuery(p.get("q"));
    }
    if (p.get("labels"))
      setSelectedLabels(p.get("labels").split(",").filter(Boolean));
    if (p.get("match")) setLabelMode(p.get("match") === "any" ? "any" : "all");
    if (p.get("assigned")) setAssignment(p.get("assigned"));
    if (p.get("pr") === "1") setHasPR(true);
    if (Object.hasOwn(SORTS, p.get("sort"))) setSort(p.get("sort"));
    if (p.get("source") === "github") setSource("github");
    setHydrated(true);
  }, []);

  // Sync filters to URL
  useEffect(() => {
    if (!hydrated) return;
    const p = new URLSearchParams();
    if (debouncedQuery) p.set("q", debouncedQuery);
    if (selectedLabels.length) p.set("labels", selectedLabels.join(","));
    if (labelMode !== "all") p.set("match", labelMode);
    if (assignment !== "any") p.set("assigned", assignment);
    if (prActive) p.set("pr", "1");
    if (sort !== "newest") p.set("sort", sort);
    if (source !== "repo") p.set("source", source);
    const qs = p.toString();
    window.history.replaceState(
      {},
      "",
      qs ? `?${qs}` : window.location.pathname,
    );
  }, [
    hydrated,
    debouncedQuery,
    selectedLabels,
    labelMode,
    assignment,
    prActive,
    sort,
    source,
  ]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Fetch data
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const url =
      source === "repo"
        ? REPO_URL
        : buildSearchUrl(
            debouncedQuery,
            selectedLabels,
            labelMode,
            assignment,
            sort,
          );

    // Adds linked PRs in the background. Only a fully successful run is cached
    // as complete; failed timeline lookups leave linkedPRs undefined.
    const enrich = async (items) => {
      let failed = 0;
      const enriched = await Promise.all(
        items.map(async (i) => {
          const linkedPRs = await fetchLinkedPRs(i);
          if (linkedPRs === null) {
            failed++;
            return i;
          }
          return { ...i, linkedPRs };
        }),
      );
      if (cancelled) return;
      cache.current.set(url, {
        time: Date.now(),
        items: enriched,
        complete: failed === 0,
      });
      setData(enriched);
      setEnrichFailed(failed > 0);
    };

    setEnrichFailed(false);
    const cached = cache.current.get(url);
    if (cached && Date.now() - cached.time < CACHE_TTL) {
      setData(cached.items);
      setLoading(false);
      setError(null);
      if (!cached.complete && source === "repo") enrich(cached.items);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(
            res.status === 403 || res.status === 429
              ? "GitHub API rate limit reached. Try again in a minute."
              : `GitHub request failed (${res.status}).`,
          );
        }
        const json = await res.json();
        let items = (source === "repo" ? json : json.items || []).filter(
          (i) => !i.pull_request,
        );
        if (cancelled) return;
        cache.current.set(url, {
          time: Date.now(),
          items,
          complete: source !== "repo",
        });
        setData(items);
        setLoading(false);

        // Enrich with linked PRs in the background (repo issues only)
        if (source === "repo") await enrich(items);
      } catch (e) {
        if (cancelled) return;
        setError(e.message || "Failed to load issues.");
        setData([]);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hydrated,
    source,
    source === "github" ? debouncedQuery : null,
    source === "github" ? selectedLabels.join(",") : null,
    source === "github" ? assignment : null,
    source === "github" ? labelMode : null,
    source === "github" ? sort : null,
  ]);

  // Label stats from loaded data
  const labelStats = useMemo(() => {
    const map = new Map();
    data.forEach((i) =>
      i.labels?.forEach((l) => {
        const e = map.get(l.name) || { name: l.name, color: l.color, count: 0 };
        e.count++;
        map.set(l.name, e);
      }),
    );
    selectedLabels.forEach((n) => {
      if (!map.has(n)) map.set(n, { name: n, color: "9ca3af", count: 0 });
    });
    return [...map.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
  }, [data, selectedLabels]);

  const filteredIssues = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const list = data.filter((i) => {
      if (q) {
        const hay =
          `${i.title} ${i.body || ""} ${i.repository_url || ""} #${i.number}`.toLowerCase();
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      if (assignment === "assigned" && !i.assignees?.length) return false;
      if (assignment === "unassigned" && i.assignees?.length) return false;
      if (prActive && !i.linkedPRs?.length) return false;
      if (selectedLabels.length) {
        const names = i.labels?.map((l) => l.name) || [];
        const test = (l) => names.includes(l);
        if (
          !(labelMode === "all"
            ? selectedLabels.every(test)
            : selectedLabels.some(test))
        )
          return false;
      }
      return true;
    });
    const cmp = {
      newest: (a, b) => new Date(b.created_at) - new Date(a.created_at),
      oldest: (a, b) => new Date(a.created_at) - new Date(b.created_at),
      updated: (a, b) => new Date(b.updated_at) - new Date(a.updated_at),
      comments: (a, b) => b.comments - a.comments,
    }[sort];
    return list.sort(cmp);
  }, [
    data,
    debouncedQuery,
    assignment,
    prActive,
    selectedLabels,
    labelMode,
    sort,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    debouncedQuery,
    assignment,
    prActive,
    selectedLabels,
    labelMode,
    sort,
    maxResults,
    source,
  ]);

  // Keep the current page valid when replacement results are smaller
  useEffect(() => {
    const pages = Math.max(1, Math.ceil(filteredIssues.length / maxResults));
    setCurrentPage((p) => Math.min(p, pages));
  }, [filteredIssues.length, maxResults]);

  const pageIssues = filteredIssues.slice(
    (currentPage - 1) * maxResults,
    currentPage * maxResults,
  );

  const toggleLabel = (name) =>
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name],
    );

  const activeFilters =
    (debouncedQuery ? 1 : 0) +
    selectedLabels.length +
    (assignment !== "any" ? 1 : 0) +
    (prActive ? 1 : 0);

  const clearAll = () => {
    setSearchQuery("");
    setDebouncedQuery("");
    setSelectedLabels([]);
    setAssignment("any");
    setHasPR(false);
  };

  const visibleLabels = labelStats
    .filter((l) => l.name.toLowerCase().includes(labelSearch.toLowerCase()))
    .slice(0, showAllLabels || labelSearch ? undefined : 14);

  const dark = isDarkMode;
  const card = dark
    ? "bg-gray-800 border-gray-700"
    : "bg-white border-gray-200";
  const input = `rounded-lg border px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-500 ${
    dark
      ? "bg-gray-900 border-gray-700 text-gray-200 placeholder-gray-500"
      : "bg-white border-gray-300 text-gray-800 placeholder-gray-400"
  }`;
  const muted = dark ? "text-gray-400" : "text-gray-500";
  const strong = dark ? "text-gray-100" : "text-gray-900";

  const Segmented = ({ value, onChange, options }) => (
    <div
      className={`inline-flex rounded-lg p-0.5 ${dark ? "bg-gray-900" : "bg-gray-100"}`}
    >
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`px-3 py-1.5 text-sm rounded-md transition ${
            value === v
              ? "bg-blue-600 text-white shadow-sm"
              : `${muted} hover:text-blue-500`
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div
      className={`${dark ? "bg-gray-900" : "bg-gray-100"} min-h-screen w-full pb-10 ${muted}`}
    >
      <NavBar
        title={"GitHub Issue Finder"}
        isDarkMode={isDarkMode}
        toggleTheme={() => setIsDarkMode((d) => !d)}
      />

      <main className="mx-auto w-[92%] max-w-4xl pt-8">
        <h1 className={`text-3xl md:text-5xl font-bold text-center ${strong}`}>
          GitHub Issue Finder
        </h1>
        <p className="text-center mt-2 mb-6">
          Find an open issue to work on, then filter by label, assignee and
          more.
        </p>

        <section className={`rounded-xl border p-4 md:p-5 space-y-4 ${card}`}>
          <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <Segmented
              value={source}
              onChange={setSource}
              options={[
                ["repo", "WebDevTools issues"],
                ["github", "All of GitHub"],
              ]}
            />
            <input
              type="search"
              aria-label="Search issues"
              className={`${input} md:w-80`}
              placeholder="Search title, description or #number"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-3 items-center">
            <label className="flex items-center gap-2 text-sm">
              Assignee
              <select
                className={input}
                value={assignment}
                onChange={(e) => setAssignment(e.target.value)}
              >
                <option value="any">Any</option>
                <option value="unassigned">Unassigned</option>
                <option value="assigned">Assigned</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              Sort
              <select
                className={input}
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {Object.entries(SORTS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label
              className={`flex items-center gap-2 text-sm ${
                source !== "repo" ? "opacity-50" : ""
              }`}
              title={
                source !== "repo" ? "Only available for WebDevTools issues" : ""
              }
            >
              <input
                type="checkbox"
                checked={hasPR}
                disabled={source !== "repo"}
                onChange={(e) => setHasPR(e.target.checked)}
              />
              Has linked PR
            </label>
            {activeFilters > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="ml-auto text-sm text-blue-500 hover:underline"
              >
                Clear all filters ({activeFilters})
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`text-sm font-medium ${strong}`}>Labels</span>
              <input
                type="search"
                aria-label="Filter labels"
                className={`${input} py-1 w-44`}
                placeholder="Find a label"
                value={labelSearch}
                onChange={(e) => setLabelSearch(e.target.value)}
              />
              {selectedLabels.length > 1 && (
                <Segmented
                  value={labelMode}
                  onChange={setLabelMode}
                  options={[
                    ["all", "Match all"],
                    ["any", "Match any"],
                  ]}
                />
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleLabels.length === 0 && (
                <span className="text-sm">No labels found.</span>
              )}
              {visibleLabels.map((l) => (
                <LabelButton
                  key={l.name}
                  name={l.name}
                  color={l.color}
                  count={l.count || undefined}
                  active={selectedLabels.includes(l.name)}
                  onClick={() => toggleLabel(l.name)}
                />
              ))}
              {!labelSearch && labelStats.length > 14 && (
                <button
                  type="button"
                  className="text-xs text-blue-500 hover:underline px-1"
                  onClick={() => setShowAllLabels((s) => !s)}
                >
                  {showAllLabels
                    ? "Show fewer"
                    : `+${labelStats.length - 14} more`}
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="flex items-center justify-between mt-6 mb-3 text-sm">
          <span aria-live="polite">
            {loading
              ? "Loading issues…"
              : `${filteredIssues.length} issue${filteredIssues.length === 1 ? "" : "s"}`}
          </span>
          <label className="flex items-center gap-2">
            Per page
            <select
              className={`${input} py-1`}
              value={maxResults}
              onChange={(e) => setMaxResults(Number(e.target.value))}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>

        {enrichFailed && !error && (
          <div
            role="status"
            className="mb-3 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-500 p-3 text-sm"
          >
            Some linked-PR lookups failed (likely GitHub rate limiting), so
            linked PRs may be missing.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 p-4"
          >
            {error}
          </div>
        )}

        {loading && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`h-24 rounded-xl border animate-pulse ${card}`}
              />
            ))}
          </div>
        )}

        {!loading && !error && filteredIssues.length === 0 && (
          <div className={`rounded-xl border p-8 text-center ${card}`}>
            <p className={`text-lg font-semibold ${strong}`}>
              No issues match your filters
            </p>
            {activeFilters > 0 && (
              <button
                onClick={clearAll}
                className="mt-2 text-blue-500 hover:underline"
              >
                Clear all filters
              </button>
            )}
          </div>
        )}

        <ul className="space-y-3">
          {!loading &&
            pageIssues.map((item) => {
              const repo = item.repository_url?.replace(
                "https://api.github.com/repos/",
                "",
              );
              return (
                <li
                  key={item.id}
                  className={`rounded-xl border p-4 transition hover:border-blue-500 ${card}`}
                >
                  <div className="flex gap-4 justify-between">
                    <div className="min-w-0">
                      <a
                        href={item.html_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`font-semibold text-lg hover:text-blue-500 hover:underline ${strong}`}
                      >
                        {item.title}
                      </a>
                      <div className="text-xs mt-1">
                        {repo && (
                          <Link
                            href={`https://github.com/${repo}`}
                            target="_blank"
                            className="hover:underline"
                          >
                            {repo}
                          </Link>
                        )}{" "}
                        #{item.number} · opened {timeAgo(item.created_at)} by{" "}
                        {item.user?.login}
                        {item.updated_at !== item.created_at &&
                          ` · updated ${timeAgo(item.updated_at)}`}
                      </div>
                      {item.labels?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {item.labels.map((l) => (
                            <LabelButton
                              key={l.id}
                              name={l.name}
                              color={l.color}
                              active={selectedLabels.includes(l.name)}
                              onClick={() => toggleLabel(l.name)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right text-sm space-y-1">
                      <div>💬 {item.comments}</div>
                      {item.assignees?.length > 0 ? (
                        <div className="flex justify-end -space-x-2">
                          {item.assignees.map((a) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={a.id}
                              src={a.avatar_url}
                              alt={a.login}
                              title={`Assigned to ${a.login}`}
                              className="w-6 h-6 rounded-full border-2 border-gray-800"
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="text-green-500 text-xs">Unassigned</div>
                      )}
                      {item.linkedPRs?.map((u, i) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-purple-400 hover:underline"
                        >
                          PR #{i + 1}
                        </a>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>

        <Pagination
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          resultsPerPage={maxResults}
          totalResults={filteredIssues.length}
          isDarkMode={isDarkMode}
        />
      </main>
    </div>
  );
}
