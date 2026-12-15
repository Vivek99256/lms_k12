import {
  type AcademicSection,
  type Division,
  type Standard,
  type Subject,
} from "./types";

interface ApiResponse<T> {
  status?: number | string;
  status_code?: number | string;
  message?: string;
  data?: T[] | Record<string, T> | null;
  // The proxy wraps a non-JSON upstream body (HTML error page, PHP notice) as { raw }.
  raw?: unknown;
}

const EMPTY_LIST_MESSAGES = new Set(["no record", "no records", "no records found", "no data found"]);

function normalizeItems<T>(payload: ApiResponse<T>): T[] {
  if (Array.isArray(payload.data)) {
    return payload.data;
  }

  if (payload.data && typeof payload.data === "object") {
    return Object.values(payload.data);
  }

  return [];
}

async function postFormData<T>(
  endpoint: string,
  payload: Record<string, string>
): Promise<T[]> {
  const body = new URLSearchParams();
  Object.entries(payload).forEach(([key, value]) => {
    body.set(key, value);
  });

  const proxyParams = new URLSearchParams({
    path: endpoint.replace(/^\//, ""),
  });

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
  };
  // Header and body both carry the token: backends running JWT_HEADER_ONLY ignore the body copy.
  if (payload.token) headers.Authorization = `Bearer ${payload.token}`;
  if (payload.sub_institute_id) headers["x-sub-institute-id"] = payload.sub_institute_id;

  const response = await fetch(`/api/proxy?${proxyParams.toString()}`, {
    method: "POST",
    headers,
    body: body.toString(),
  });

  let result: ApiResponse<T> | null = null;
  try {
    result = (await response.json()) as ApiResponse<T> | null;
  } catch {
    result = null;
  }

  if (!result || typeof result !== "object" || "raw" in result) {
    throw new Error(`The server sent an unreadable response (HTTP ${response.status}). Try again shortly.`);
  }

  if (!response.ok) {
    throw new Error(
      result.message || `Couldn't load the list (status ${response.status}).`
    );
  }

  if (Number(result.status ?? result.status_code) !== 1) {
    const message = (result.message || "").trim();
    // An empty master list is a valid answer, not a failure.
    if (EMPTY_LIST_MESSAGES.has(message.toLowerCase().replace(/\.$/, ""))) {
      return [];
    }
    throw new Error(message || "Couldn't load the list. Try again.");
  }

  return normalizeItems(result);
}

export function getAcademicSections(params: {
  subInstituteId: string;
  token: string;
}) {
  return postFormData<AcademicSection>("/get_adminAcademicSection", {
    sub_institute_id: params.subInstituteId,
    token: params.token,
  });
}

export function getStandards(params: {
  subInstituteId: string;
  gradeId: string;
  token: string;
}) {
  return postFormData<Standard>("/get_adminStandard", {
    sub_institute_id: params.subInstituteId,
    grade_id: params.gradeId,
    token: params.token,
  });
}

export function getDivisions(params: {
  subInstituteId: string;
  standardId: string;
  token: string;
}) {
  return postFormData<Division>("/get_adminDivision", {
    sub_institute_id: params.subInstituteId,
    standard_id: params.standardId,
    token: params.token,
  });
}

export function getSubjects(params: {
  subInstituteId: string;
  standardId: string;
  token: string;
}) {
  return postFormData<Subject>("/get_adminSubject", {
    sub_institute_id: params.subInstituteId,
    standard_id: params.standardId,
    token: params.token,
  });
}
