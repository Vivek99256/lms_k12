/**
 * Which modules' agents form a working sequential pipeline on the backend, and exactly which registered agents those are.
 *
 * For these modules the Run Log, Dashboard and Analysis are built from the backend's own execution records
 * (`ai_audit_logs` / `ai_agent_runs`, one row per executed agent), because a cycle can be run by the background worker
 * with no browser open and the browser-side store would never see it. The agent ids are the `agent_id` values the backend
 * pipeline reports for each step, so every view lists the same agents the pipeline really runs — and nothing else.
 *
 * Library has no backend pipeline (only on-demand tool agents), so it is deliberately not listed here.
 */

/** Agent Management module key -> backend route segment (`/api/ai/<segment>/agent/history`). */
export const PIPELINE_RUN_MODULES: Record<string, string> = {
  timetable: 'timetable',
  user: 'users',
  attendance: 'attendance',
  fees: 'fees',
  exam: 'exam-flow',
  exam_assessment: 'exam-assessment-flow',
  admissions: 'admission-flow',
  transportation: 'transport-flow',
  inventory: 'inventory-flow',
};

/** The registered agents that are part of each module's working automation, in execution order. */
export const PIPELINE_AGENT_IDS: Record<string, readonly string[]> = {
  timetable: ['agt_tt_data_reader', 'agt_tt_kg_analyst', 'agt_tt_validator', 'agt_tt_recommender', 'agt_tt_summary'],
  user: ['agt_users_directory_reader', 'agt_users_role_mapper', 'agt_users_org_validator', 'agt_users_access_reviewer'],
  attendance: ['agt_attendance_register_reader', 'agt_attendance_roster_validator', 'agt_attendance_pattern_analyst', 'agt_attendance_followup_drafter'],
  exam: ['agt_exam_data_reader', 'agt_exam_kg_analyst', 'agt_exam_validator', 'agt_exam_performance_analyst', 'agt_exam_recommender', 'agt_exam_summary'],
  exam_assessment: ['agt_ea_bank_reader', 'agt_ea_generator', 'agt_ea_builder', 'agt_ea_publisher'],
  admissions: ['agt_admission_data_reader', 'agt_admission_kg_analyst', 'agt_admission_validator', 'agt_admission_funnel_analyst', 'agt_admission_recommender', 'agt_admission_action', 'agt_admission_summary'],
  transportation: ['agt_transport_data_reader', 'agt_transport_kg_analyst', 'agt_transport_validator', 'agt_transport_utilisation_analyst', 'agt_transport_recommender', 'agt_transport_action', 'agt_transport_summary'],
  inventory: ['agt_inventory_data_reader', 'agt_inventory_kg_analyst', 'agt_inventory_validator', 'agt_inventory_procurement_analyst', 'agt_inventory_recommender', 'agt_inventory_action', 'agt_inventory_summary'],
  fees: ['agt_fees_position_reader', 'agt_fees_evidence_analyst', 'agt_fees_reminder_drafter', 'agt_fees_reminder_delivery', 'agt_fees_summary_master'],
};

/** Modules whose agents and runs are not shared with the generic "tenant 1 baseline" rows: strictly the caller's own institute. */
export const STRICT_TENANT_MODULES: ReadonlySet<string> = new Set(['library', ...Object.keys(PIPELINE_RUN_MODULES)]);
