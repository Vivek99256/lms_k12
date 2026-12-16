import type { RoleWorkspaceWidgets } from '@/app/dashboard/_lib/dashboard-api';

/**
 * The dashboard asks Laravel for its widgets in stages instead of one huge call, so the first screen
 * does not wait for charts and lists far below it.
 *
 *   top          the headline figures — requested at once
 *   focus        priorities, progress, intelligence and the board panels (also what feeds the "needs attention" list) — requested at once, in parallel
 *   work         lists further down the page — requested when the user scrolls near them
 *   performance  charts further down the page — requested when the user scrolls near them
 *   history      decisions and results at the very bottom — requested when the user scrolls near them
 *
 * The server only ever returns widgets the signed-in role is allowed (it intersects this list with its own),
 * so one role-agnostic list is safe. A widget that appears in no group is never loaded: keep every key of
 * `RoleWorkspaceWidgets` in exactly one group (workspace-groups.test.ts checks the "exactly one" half).
 */
type WidgetKey = keyof RoleWorkspaceWidgets;

export type WidgetGroup = 'top' | 'focus' | 'work' | 'performance' | 'history';

export const WORKSPACE_GROUPS: Record<WidgetGroup, readonly WidgetKey[]> = {
  top: [
    'students_total', 'staff_total', 'attendance_today', 'attendance_trend', 'staff_on_leave_today', 'leaves_pending', 'my_leaves_pending',
    'fees_today', 'fees_period', 'fee_trend', 'admissions_year', 'admissions_period', 'parent_msgs_pending', 'visitors_today', 'visitors_period',
    'complaints', 'tasks_pending_all', 'tasks_pending_me', 'inward_month', 'outward_month', 'petty_cash_month',
    'requisitions', 'po_status', 'items_total', 'vendors_total', 'purchases_month', 'upcoming_exams', 'exam_evaluation',
    'my_classes', 'today_schedule', 'homework_pending', 'assignments_to_grade', 'my_work', 'my_exams', 'my_mastery', 'my_streak',
  ],
  focus: [
    'progress', 'signals', 'intelligence_loop', 'support_students', 'my_insights', 'my_next',
    'payroll', 'health', 'year_compare', 'decisions_for_me', 'management_delivery', 'data_trust',
    // Inputs of the "needs attention" list.
    'class_attendance', 'substitutes_needed', 'chronic_absentees', 'library_overdue', 'parent_msg_age', 'task_aging', 'followups_due',
    'stock_reorder', 'attendance_pending', 'pending_approvals',
  ],
  work: [
    'absent_today', 'staff_on_leave_list', 'recent_fee_receipts', 'recent_enquiries', 'recent_parent_messages', 'recent_circulars',
    'recent_requisitions', 'class_circulars', 'upcoming_events', 'birthdays',
  ],
  performance: [
    'fees_month', 'admission_funnel', 'exam_results', 'gender_split', 'students_by_class', 'homework_rate', 'strength_changes',
    'transport_summary', 'hostel_summary', 'teaching_impact', 'class_mastery',
  ],
  history: ['history'],
};

/** Groups that wait for the user to scroll near them. */
export const LAZY_GROUPS = ['work', 'performance', 'history'] as const satisfies readonly WidgetGroup[];
export type LazyGroup = (typeof LAZY_GROUPS)[number];
