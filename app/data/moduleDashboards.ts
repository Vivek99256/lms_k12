/**
 * Level 2 (module) → its dashboard landing route.
 *
 * Menu shape is Level 1 (top category, e.g. "Institute ERP") → Level 2
 * (module, e.g. "Fees") → Level 3 (the module's actual screens, e.g. "Fees
 * Collect"). Clicking a Level 2 module should land on its dashboard first —
 * Level 2 → module dashboard → Level 3 screen — for the modules that have
 * one. Everything else keeps the previous "jump straight to the first Level
 * 3 screen" behavior.
 *
 * Keyed by the Level 2 item's label (lowercased) since the API-driven `link`
 * for a Level 2 row is a legacy Laravel route name/slug, not something a
 * dashboard route can be reliably derived from. Only modules that actually
 * have a dashboard page belong here.
 */
export const MODULE_DASHBOARD_ROUTES: Record<string, string> = {
  fees: '/fees/dashboard',
  fee: '/fees/dashboard',
  admissions: '/admissions/dashboard',
  admission: '/admissions/dashboard',
  students: '/students/dashboard',
  student: '/students/dashboard',
  library: '/library/dashboard',
  hostel: '/hostel/dashboard',
  transportation: '/Transportation/dashboard',
  transport: '/Transportation/dashboard',
  // The Document module's dashboard entry lands on the IDMS library, matching the
  // Platform Services menu. /documents still exists but is the legacy
  // aggregation view, not what the module advertises.
  document: '/documents_new',
  documents: '/documents_new',
  // Engagement lands on New PAL Gamification: staff are asked to pick a learner
  // there, a student sees their own record straight away.
  engagement: '/pal/new/gamification',

  // Modules whose dashboard page already exists but was never listed, so choosing them in the menu skipped it.
  'alumni management': '/alumni/dashboard',
  'task management': '/task-management/dashboard',
  'platform services': '/platform-services/dashboard',

  // Every other module with a folder of screens opens on its own dashboard, one shared page
  // (app/modules/[moduleKey]/dashboard) whose figures come from the module's own read tools. The slug is the module's
  // `fees_menu_categories.module_name`; the key is the Level 2 menu label, lowercased and trimmed ("PTM " -> "ptm").
  attendance: '/modules/attendance/dashboard',
  exam: '/modules/exam/dashboard',
  timetable: '/modules/timetable/dashboard',
  inventory: '/modules/inventory/dashboard',
  complaint: '/modules/complaint/dashboard',
  'visitor management': '/modules/visitor-management/dashboard',
  'petty cash': '/modules/petty-cash/dashboard',
  ptm: '/modules/ptm/dashboard',
  consent: '/modules/consent/dashboard',
  'inward outward': '/modules/inward-outward/dashboard',
  communication: '/modules/communication/dashboard',
  'front desk': '/modules/front-desk/dashboard',
  utility: '/modules/utility/dashboard',
  'mobile apps': '/modules/mobile-apps/dashboard',
};

export function resolveModuleDashboardRoute(label: string | null | undefined): string | undefined {
  if (!label) return undefined;
  return MODULE_DASHBOARD_ROUTES[label.trim().toLowerCase()];
}
