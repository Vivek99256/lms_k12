import { z } from "zod";

/**
 * Class context carried from the course chapter list to /lms/lmsAssignment.
 * Every id is a system id; none is trusted until the Assignment screen has confirmed it against the same
 * dropdown endpoints a manual selection uses. (The Assignment form is class-based, so there is no chapter here.)
 */
export type AssignClassContext = {
  section: string;
  standard: string;
  division: string;
  subject: string;
};

const numericId = z.string().trim().regex(/^\d{1,12}$/);

function readId(value: string | null | undefined): string {
  const parsed = numericId.safeParse(value ?? "");
  return parsed.success ? parsed.data : "";
}

const KEYS = ["section", "standard", "division", "subject"] as const;

/** Parses the URL. Returns null unless a standard and a subject are both present and numeric. */
export function parseAssignClassContext(get: (key: string) => string | null | undefined): AssignClassContext | null {
  const context: AssignClassContext = {
    section: readId(get("section")),
    standard: readId(get("standard")),
    division: readId(get("division")),
    subject: readId(get("subject")),
  };
  return context.standard && context.subject ? context : null;
}

/** Builds the Assignment link; empty or non-numeric ids are left out. */
export function buildAssignClassHref(input: Partial<Record<(typeof KEYS)[number], unknown>>): string {
  const params = new URLSearchParams();
  for (const key of KEYS) {
    const id = readId(input[key] == null ? "" : String(input[key]));
    if (id) params.set(key, id);
  }
  const query = params.toString();
  return query ? `/lms/lmsAssignment?${query}` : "/lms/lmsAssignment";
}
