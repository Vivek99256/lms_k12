export interface DocVersionMeta {
  version: string;
  label: string;
  /** Folder under /docs that holds this version's markdown. Each version owns its own folder so older versions are never mutated. */
  dir: string;
  isLatest?: boolean;
  releaseDate?: string;
  /** Short status badge shown on the releases page. */
  status: "latest" | "previous";
  description: string;
  /** Repository commit the content was generated from (frontend). */
  sourceCommit?: string;
}

// To publish a new version: copy the latest folder to docs/<new-dir>, add an entry at the TOP of this list,
// set isLatest/status on it, and clear them on the previous entry. Nothing else needs to change.
export const AVAILABLE_VERSIONS: DocVersionMeta[] = [
  {
    version: "1.0.1",
    label: "v1.0.1 (Latest)",
    dir: "v1.0.1",
    isLatest: true,
    status: "latest",
    releaseDate: "2026-12-14",
    sourceCommit: "ec076cd7",
    description:
      "Architecture refresh: AI orchestration and agents, centralized knowledge graph, PAL learning intelligence, content engines (video, voice, PDF), release notes and gap analysis.",
  },
  {
    version: "1.0.0",
    label: "v1.0.0",
    dir: "v1",
    status: "previous",
    releaseDate: "2026-11-04",
    sourceCommit: "8fe500dc",
    description: "Scholar Suite v1 Product Bible: ERP, LMS, CCB, Insight, and Compass specs.",
  },
];

/** Legacy aliases kept so old links (/docs/v1, /docs/1) keep resolving to 1.0.0. */
export const VERSION_ALIASES: Record<string, string> = { v1: "1.0.0", "1": "1.0.0" };

export function findVersionMeta(version: string): DocVersionMeta | undefined {
  const canonical = VERSION_ALIASES[version] ?? version;
  return AVAILABLE_VERSIONS.find((v) => v.version === canonical);
}

export const LATEST_VERSION: DocVersionMeta =
  AVAILABLE_VERSIONS.find((v) => v.isLatest) ?? AVAILABLE_VERSIONS[0];
export interface DocNavItem {
  title: string;
  slug: string;
  path: string;
  href: string;
  isIndex?: boolean;
  children?: DocNavItem[];
}

export interface DocTocItem {
  id: string;
  text: string;
  level: number;
}

export interface DocPageData {
  title: string;
  description?: string;
  version: string;
  slug: string[];
  htmlContent: string;
  toc: DocTocItem[];
  meta: Record<string, unknown>;
  prevDoc?: { title: string; href: string } | null;
  nextDoc?: { title: string; href: string } | null;
}

export interface SearchDocResult {
  title: string;
  version: string;
  href: string;
  excerpt: string;
  category: string;
}

