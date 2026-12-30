import {
  appendCommonParams,
  buildSessionContext,
  createAuthHeaders,
  normalizeApiStatus,
  readString,
  type SessionContext,
} from '@/lib/erp-client';

/**
 * Document Templates data layer (api\DocumentTemplateApiController).
 *
 *   GET  /api/document-templates                       → list (no content)
 *   GET  /api/document-templates/{id}                  → one template + content
 *   POST /api/document-templates                       → create
 *   POST /api/document-templates/{id}                  → update (snapshots previous version)
 *   POST /api/document-templates/{id}/delete           → delete
 *   POST /api/document-templates/{id}/duplicate        → copy
 *   GET  /api/document-templates/{id}/versions         → version history
 *   POST /api/document-templates/{id}/restore/{v}      → roll back
 *   GET  /api/document-templates/merge-fields          → {{token}} catalog
 *   GET  /api/document-templates/merge-data            → resolved values for a student
 *   GET  /api/document-templates/preview-students      → student picker
 *
 * Mutations are POST (not PUT/DELETE) to match the convention the other Next
 * facing endpoints in this backend already use.
 */

export type TemplateCategory =
  | 'certificate'
  | 'id_card'
  | 'fees'
  | 'admission'
  | 'exam'
  | 'circular'
  // Templates the assistant is allowed to pick up. Same library, same designer,
  // same version history — a category, not a second template system.
  | 'ai'
  | 'general';

export type TemplateStatus = 'draft' | 'published' | 'archived';

export interface TemplateSummary {
  id: number;
  name: string;
  category: TemplateCategory;
  description: string;
  status: TemplateStatus;
  version: number;
  updatedAt: string;
  /** A ready-made platform sample (read-only; customize saves a copy). */
  isSample: boolean;
}

export interface TemplateDetail extends TemplateSummary {
  /** Craft.js serialized document. */
  content: string;
}

export interface TemplateVersionSummary {
  id: number;
  version: number;
  name: string;
  createdAt: string;
}

export interface MergeFieldGroup {
  key: string;
  label: string;
  fields: { token: string; label: string }[];
}

export interface PreviewStudent {
  id: number;
  name: string;
  admissionId: string;
  rollNo: string;
  standard: string;
  division: string;
}

export interface TemplateInput {
  name: string;
  category: TemplateCategory;
  description?: string;
  content: string;
  status?: TemplateStatus;
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

function requireSession(): SessionContext {
  const session = buildSessionContext();
  if (!session.baseUrl) throw new Error('Session data is missing. Please sign in again.');
  return session;
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function readNumberId(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function readJson(res: Response, fallback: string): Promise<unknown> {
  const text = (await res.text()).trim();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(fallback);
  }
}

/** Unwrap the {status_code, message, data} envelope, raising the server's message. */
async function unwrap(res: Response, fallback: string): Promise<Record<string, unknown>> {
  // A 404 here means the route itself is absent — i.e. the ERP server is running
  // a build without the Document Templates API — not that a record is missing.
  // Say so plainly; "HTTP 404" alone sends people hunting for the wrong bug.
  if (res.status === 404) {
    throw new Error(
      'Document templates are not available yet. Contact your administrator.'
    );
  }

  const raw = toRecord(await readJson(res, fallback));
  const status = normalizeApiStatus(raw);
  const message = readString(raw.message);

  if (!res.ok || (status !== '' && status !== '1')) {
    throw new Error(message || fallback);
  }

  return toRecord(raw.data);
}

function buildUrl(session: SessionContext, path: string): URL {
  const url = new URL(`${session.baseUrl}/api/document-templates${path}`);
  appendCommonParams(url.searchParams, session);
  if (session.userId) url.searchParams.set('user_id', session.userId);
  return url;
}

function jsonBody(session: SessionContext, payload: Record<string, unknown>): string {
  return JSON.stringify({
    type: 'API',
    sub_institute_id: session.subInstituteId,
    syear: session.syear,
    user_id: session.userId,
    ...payload,
  });
}

async function get(path: string, signal?: AbortSignal, params?: Record<string, string>) {
  const session = requireSession();
  const url = buildUrl(session, path);
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const res = await fetch(url.toString(), {
    headers: { ...createAuthHeaders(session), 'X-Requested-With': 'XMLHttpRequest' },
    signal,
  });
  return unwrap(res, "Couldn't load document templates. Try again.");
}

async function post(path: string, payload: Record<string, unknown>, fallback: string) {
  const session = requireSession();
  const res = await fetch(buildUrl(session, path).toString(), {
    method: 'POST',
    headers: {
      ...createAuthHeaders(session, 'application/json'),
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: jsonBody(session, payload),
  });
  return unwrap(res, fallback);
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

function mapSummary(entry: unknown): TemplateSummary {
  const row = toRecord(entry);
  return {
    id: readNumberId(row.id),
    name: readString(row.name),
    category: (readString(row.category) || 'general') as TemplateCategory,
    description: readString(row.description),
    status: (readString(row.status) || 'draft') as TemplateStatus,
    version: readNumberId(row.version),
    updatedAt: readString(row.updated_at),
    isSample: row.is_sample === true || row.is_sample === 1 || row.is_sample === '1',
  };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export async function fetchTemplates(
  filters: { category?: string; status?: string; q?: string } = {},
  signal?: AbortSignal
): Promise<{ templates: TemplateSummary[]; categories: Record<string, string> }> {
  const data = await get('', signal, {
    category: filters.category ?? '',
    status: filters.status ?? '',
    q: filters.q ?? '',
  });

  return {
    templates: toArray(data.templates).map(mapSummary),
    categories: toRecord(data.categories) as Record<string, string>,
  };
}

export async function fetchTemplate(id: string | number, signal?: AbortSignal): Promise<TemplateDetail> {
  const data = await get(`/${encodeURIComponent(String(id))}`, signal);
  const row = toRecord(data.template);
  return { ...mapSummary(row), content: readString(row.content) };
}

export async function createTemplate(input: TemplateInput): Promise<TemplateDetail> {
  const data = await post(
    '',
    {
      name: input.name,
      category: input.category,
      description: input.description ?? '',
      content: input.content,
      status: input.status ?? 'draft',
    },
    "Couldn't save the template. Try again."
  );
  const row = toRecord(data.template);
  return { ...mapSummary(row), content: readString(row.content) };
}

export async function updateTemplate(
  id: string | number,
  input: TemplateInput
): Promise<TemplateDetail> {
  const data = await post(
    `/${encodeURIComponent(String(id))}`,
    {
      name: input.name,
      category: input.category,
      description: input.description ?? '',
      content: input.content,
      status: input.status ?? 'draft',
    },
    "Couldn't update the template. Try again."
  );
  const row = toRecord(data.template);
  return { ...mapSummary(row), content: readString(row.content) };
}

export async function deleteTemplate(id: string | number): Promise<void> {
  await post(`/${encodeURIComponent(String(id))}/delete`, {}, "Couldn't delete the template. Try again.");
}

export async function duplicateTemplate(id: string | number): Promise<TemplateSummary> {
  const data = await post(
    `/${encodeURIComponent(String(id))}/duplicate`,
    {},
    "Couldn't duplicate the template. Try again."
  );
  return mapSummary(toRecord(data.template));
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

export async function fetchVersions(
  id: string | number,
  signal?: AbortSignal
): Promise<{ versions: TemplateVersionSummary[]; currentVersion: number }> {
  const data = await get(`/${encodeURIComponent(String(id))}/versions`, signal);

  return {
    versions: toArray(data.versions).map((entry) => {
      const row = toRecord(entry);
      return {
        id: readNumberId(row.id),
        version: readNumberId(row.version),
        name: readString(row.name),
        createdAt: readString(row.created_at),
      };
    }),
    currentVersion: readNumberId(data.current_version),
  };
}

export async function restoreVersion(
  id: string | number,
  version: number
): Promise<TemplateDetail> {
  const data = await post(
    `/${encodeURIComponent(String(id))}/restore/${version}`,
    {},
    "Couldn't restore that version. Try again."
  );
  const row = toRecord(data.template);
  return { ...mapSummary(row), content: readString(row.content) };
}

// ---------------------------------------------------------------------------
// Merge fields
// ---------------------------------------------------------------------------

/** What the records you fill a template for are called in this product. */
export const RECORD_LABEL = 'student';

/**
 * Product-neutral tokens the built-in sample designs use. Each resolves to this
 * product's own field, so one sample works in every product.
 */
const TOKEN_ALIASES: Record<string, string> = {
  recipient_name: 'student_name',
  full_name: 'student_name',
  id_number: 'admission_no',
  phone: 'student_mobile',
  date: 'document_date',
  email: 'student_email',
  organisation_name: 'school_name',
  organisation_address: 'school_address',
  organisation_phone: 'school_mobile',
  organisation_email: 'school_email',
  organisation_logo: 'school_logo',
  designation: 'class_division',
  photo: 'student_photo',
};

const COMMON_GROUP: MergeFieldGroup = {
  key: 'common',
  label: 'Common',
  fields: [
    { token: 'recipient_name', label: 'Recipient name' },
    { token: 'id_number', label: 'ID number' },
    { token: 'phone', label: 'Phone' },
    { token: 'date', label: 'Date' },
    { token: 'designation', label: 'Designation / class' },
    { token: 'photo', label: 'Photo (image)' },
    { token: 'organisation_name', label: 'Organisation name' },
    { token: 'organisation_logo', label: 'Organisation logo (image)' },
  ],
};

export async function fetchMergeFields(signal?: AbortSignal): Promise<MergeFieldGroup[]> {
  const data = await get('/merge-fields', signal);

  const groups = toArray(data.groups).map((entry) => {
    const group = toRecord(entry);
    return {
      key: readString(group.key),
      label: readString(group.label),
      fields: toArray(group.fields).map((field) => {
        const row = toRecord(field);
        return { token: readString(row.token), label: readString(row.label) };
      }),
    };
  });

  return [COMMON_GROUP, ...groups];
}

/** Resolved {{token}} → value map. Pass a student to fill the student/guardian groups. */
export async function fetchMergeData(
  options: { studentId?: string; referenceNo?: string } = {},
  signal?: AbortSignal
): Promise<Record<string, string>> {
  const data = await get('/merge-data', signal, {
    student_id: options.studentId ?? '',
    reference_no: options.referenceNo ?? '',
  });

  const values = Object.fromEntries(
    Object.entries(toRecord(data.values)).map(([token, value]) => [token, readString(value)])
  );
  for (const [alias, target] of Object.entries(TOKEN_ALIASES)) {
    if (!(alias in values)) values[alias] = values[target] ?? '';
  }
  return values;
}

export async function searchPreviewStudents(
  query: string,
  signal?: AbortSignal
): Promise<PreviewStudent[]> {
  const data = await get('/preview-students', signal, { q: query });

  return toArray(data.students).map((entry) => {
    const row = toRecord(entry);
    return {
      id: readNumberId(row.id),
      name: readString(row.name),
      admissionId: readString(row.admission_id),
      rollNo: readString(row.roll_no),
      standard: readString(row.standard_name),
      division: readString(row.division_name),
    };
  });
}

// ---------------------------------------------------------------------------
// Edit with AI
//
// G2G answers this through its AI API (`/api/ai/design-templates/ai-edit`). K-12's
// governed generation path (policy, ai_templates, audit rows) has not been wired to
// it yet, so the shared UI hides the AI controls here instead of offering a button
// that can only fail.
// ---------------------------------------------------------------------------

export const AI_EDIT_AVAILABLE = false;

export async function aiEditTemplate(
  _instruction: string,
  _content: string
): Promise<{ content: string; summary: string }> {
  throw new Error('Edit with AI is not available in this product yet.');
}
