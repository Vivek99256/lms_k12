'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, BookOpen, BookOpenCheck, BrainCircuit, Briefcase, CalendarCheck, CalendarClock, Cake, ClipboardCheck, ClipboardList, DoorOpen, Download, FileText, Filter, GraduationCap,
  Compass, Flame, Gauge, History, Inbox, LineChart, ListChecks, Megaphone, MessageCircleWarning, MessageSquareText, Package, PenLine, Phone, PieChart, Printer,
  ReceiptIndianRupee, RefreshCw, RotateCcw, ShieldCheck, Store, TriangleAlert, Trophy, UserMinus, UserRoundX, UserX, Users, Wallet, Zap, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  DashboardAuthError, fetchCustomWidgets, fetchRoleWorkspace, fetchWorkspaceFees, getDashboardSession,
  type CustomWidget, type RoleWorkspaceSummary, type RoleWorkspaceWidgets, type WorkspaceFees, type WorkspaceListItem, type WorkspacePeriod,
} from '@/app/dashboard/_lib/dashboard-api';
import {
  AreaChart, BarList, Delta, Donut, EmptyNote, Funnel, Hero, HeroStat, Legend, Panel, PanelsSkeleton, Pill, PremiumSkeleton, RateBars, RowList,
  Segmented, StatStrip, SURFACE, type Row, type Tone,
} from '@/app/dashboard/_components/PremiumKit';
import { LazyGroup, LazyMount } from '@/app/dashboard/_components/LazyGroup';
import { LAZY_GROUPS, WORKSPACE_GROUPS, type LazyGroup as LazyGroupName, type WidgetGroup } from '@/app/dashboard/_lib/workspace-groups';
import {
  AskBar, HistoryEmpty, historyRows, InsightCard, LoopStrip, NextStepCard, PrioritiesCard, ProgressCard, SectionBlock, SignalCard, TopInsightCard, TopSignalCard,
  type PriorityItem,
} from '@/app/dashboard/_components/StakeholderHome';
import { DashboardError } from '@/app/dashboard/_components/DashboardPrimitives';
import { DecisionsCard, DeliveryCard, HealthCard, PayrollCard, TrustCard } from '@/app/dashboard/_components/TrusteeBoard';
import {
  AlertLimit, ClassMasteryPanel, HomeworkPanel, HostelPanel, ImpactPanel, MovablePanel, MyMasteryPanel, ParentWaitPanel, StreakPanel, StrengthPanel, StudentFinder,
  TaskAgePanel, TransportPanel, usePanelOrder,
} from '@/app/dashboard/_components/WorkspaceExtras';
import { useRegisterPageAiContext } from '@/contexts/PageAiContext';
import { RoleQuickActions, type QuickActionId } from '@/app/dashboard/_components/RoleQuickActions';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { CustomWidgetsSection, DashboardAssistant } from '@/app/dashboard/_components/DashboardAssistant';
import { ExploreSlot, exploreStore, prefetchRelated, topicOfKey } from '@/app/dashboard/_components/ExploreStack';
import { MasonryColumns } from '@/app/dashboard/_components/MasonryColumns';
import { useDrill } from '@/app/dashboard/_components/useDrill';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { fetchLibraryDashboardSummary, type LibraryDashboardPayload } from '@/app/library/_lib/library-dashboard-api';
import { friendlyError } from '@/lib/user-messages';

/*
 * One dashboard per role, driven by data:
 *   KPIS / LISTS  — every figure and list a role dashboard can show, and how to read it.
 *   ROLE_LAYOUTS  — which of them each role gets, in what order, plus its shortcuts.
 * The server decides which role the caller is and sends only that role's figures
 * (RoleWorkspaceApiController), so a layout can never reveal data the role may not read.
 * A figure the server could not compute is null and is simply not drawn — never shown as 0.
 * Clicking a figure opens the screen behind it, but only if that screen is in the user's own menu.
 */

/* ---------- formatting ---------- */

const formatCurrency = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

function formatCurrencyCompact(amount: number) {
  const abs = Math.abs(amount);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (abs >= 1e7) return `₹${trim(amount / 1e7)}Cr`;
  if (abs >= 1e5) return `₹${trim(amount / 1e5)}L`;
  if (abs >= 1e3) return `₹${trim(amount / 1e3)}K`;
  return `₹${Math.round(amount)}`;
}

const formatPercent = (value: number) => `${Math.round(value)}%`;
const num = (n: number) => n.toLocaleString('en-IN');

function parseLocalDate(value: string | null | undefined): Date | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Today" / "Tomorrow" / "Yesterday" / "12 Oct" — works for past and future dates. */
function formatRelativeDay(value: string | null | undefined) {
  const date = parseLocalDate(value);
  if (!date) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}

function greeting(now: Date) {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const shortDate = (iso: string) => parseLocalDate(iso)?.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) ?? iso;

const PERIOD_NAME: Record<WorkspacePeriod, string> = { today: 'today', week: 'this week', month: 'this month', year: 'this year' };

/* ---------- figures ---------- */

type DeltaInfo = { direction: 'up' | 'down' | 'flat'; tone: Tone; text: string };

type Figure = {
  value: string;
  context?: string;
  delta?: DeltaInfo;
  spark?: Array<number | null>;
  sparkLabel?: string;
} | null;

type KpiDef = {
  label: string;
  icon: LucideIcon;
  /** Screens (menu names) this figure opens when clicked. */
  drill?: readonly string[];
  /** A label that follows the chosen period, e.g. "Fees collected this week". */
  title?: (w: RoleWorkspaceWidgets, p: WorkspacePeriod) => string;
  figure: (w: RoleWorkspaceWidgets, p: WorkspacePeriod) => Figure;
};

const last7 = <T,>(a: T[] | null | undefined) => (a ?? []).slice(-7);

/** Change against the previous period of the same length. `up` is good unless `lowerIsBetter`. */
function versus(current: number, previous: number, previousName: string, format: (n: number) => string): DeltaInfo | undefined {
  if (previous <= 0) return current > 0 ? { direction: 'up', tone: 'neutral', text: `New — none ${previousName}` } : undefined;
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 1) return { direction: 'flat', tone: 'neutral', text: `Same as ${previousName}` };
  return { direction: pct > 0 ? 'up' : 'down', tone: pct > 0 ? 'good' : 'watch', text: `${Math.abs(Math.round(pct))}% vs ${previousName} (${format(previous)})` };
}

const PREVIOUS_NAME: Record<WorkspacePeriod, string> = { today: 'yesterday', week: 'last week', month: 'last month', year: 'last year' };

const KPIS = {
  students_total: {
    label: 'Total students', icon: GraduationCap, drill: ['search/edit student'],
    figure: (w) => (w.students_total == null ? null : { value: num(w.students_total), context: 'Enrolled this academic year' }),
  },
  staff_total: {
    label: 'Total staff', icon: Users, drill: ['user master'],
    figure: (w) => (w.staff_total == null ? null : { value: num(w.staff_total), context: 'Active staff accounts' }),
  },
  attendance_today: {
    label: "Today's attendance", icon: CalendarCheck, drill: ['student attendance'],
    figure: (w) => {
      const a = w.attendance_today;
      if (!a) return null;
      const marked = a.present + a.absent;
      const rates = last7(w.attendance_trend).map((r) => r.rate);
      const earlier = rates.slice(0, -1).filter((r): r is number => r != null);
      const rate = marked > 0 ? (a.present / marked) * 100 : null;
      let delta: DeltaInfo | undefined;
      if (rate != null && earlier.length > 0) {
        const diff = rate - earlier[earlier.length - 1];
        delta = Math.abs(diff) < 0.5
          ? { direction: 'flat', tone: 'neutral', text: 'Same as last marked day' }
          : { direction: diff > 0 ? 'up' : 'down', tone: diff > 0 ? 'good' : 'act', text: `${Math.abs(diff).toFixed(1)} pts vs last marked day` };
      }
      return {
        value: rate == null ? 'Not marked' : formatPercent(rate),
        context: rate == null ? 'No class has marked attendance yet' : `${num(a.present)} present · ${num(a.absent)} absent`,
        delta,
        spark: rates,
        sparkLabel: 'Attendance rate, last 7 days',
      };
    },
  },
  staff_on_leave_today: {
    label: 'Staff on leave today', icon: UserMinus, drill: ['leave application'],
    figure: (w) => (w.staff_on_leave_today == null ? null : { value: num(w.staff_on_leave_today), context: 'Approved leave covering today' }),
  },
  leaves_pending: {
    label: 'Leave requests pending', icon: CalendarClock, drill: ['leave application'],
    figure: (w) => (w.leaves_pending == null ? null : { value: num(w.leaves_pending), context: 'Waiting for a decision' }),
  },
  my_leaves_pending: {
    label: 'My leave requests', icon: CalendarClock, drill: ['leave application'],
    figure: (w) => (w.my_leaves_pending == null ? null : { value: num(w.my_leaves_pending), context: 'Pending approval' }),
  },
  fees_today: {
    label: 'Fees collected', icon: Wallet, drill: ['fees collection report', 'fees collect'],
    title: (_w, p) => `Fees collected ${PERIOD_NAME[p]}`,
    figure: (w, p) => {
      if (w.fees_today == null && !w.fees_period) return null;
      const fp = w.fees_period;
      if (p !== 'today' && fp) {
        return { value: formatCurrency(fp.amount), delta: versus(fp.amount, fp.previous, PREVIOUS_NAME[p], formatCurrencyCompact), context: fp.previous > 0 ? undefined : `Nothing ${PREVIOUS_NAME[p]}` };
      }
      const today = w.fees_today ?? fp?.amount ?? 0;
      const trend = last7(w.fee_trend);
      const earlier = trend.slice(0, -1);
      const avg = earlier.length > 0 ? earlier.reduce((s, r) => s + r.amount, 0) / earlier.length : 0;
      let delta: DeltaInfo | undefined;
      if (avg > 0) {
        const pct = ((today - avg) / avg) * 100;
        delta = Math.abs(pct) < 1
          ? { direction: 'flat', tone: 'neutral', text: 'In line with 6-day average' }
          : { direction: pct > 0 ? 'up' : 'down', tone: pct > 0 ? 'good' : 'watch', text: `${Math.abs(Math.round(pct))}% vs 6-day average` };
      } else if (fp && fp.previous > 0) {
        delta = versus(today, fp.previous, 'yesterday', formatCurrencyCompact);
      }
      const week = trend.reduce((s, r) => s + r.amount, 0);
      return {
        value: formatCurrency(today),
        context: delta ? undefined : trend.length > 0 ? `${formatCurrencyCompact(week)} in the last 7 days` : today > 0 ? 'Collected so far today' : 'Nothing collected yet today',
        delta,
        spark: trend.map((r) => r.amount),
        sparkLabel: 'Fees collected, last 7 days',
      };
    },
  },
  admissions_year: {
    label: 'Admission enquiries', icon: ClipboardList, drill: ['admission inquiry'],
    title: (_w, p) => (p === 'today' ? 'Admission enquiries' : `Enquiries ${PERIOD_NAME[p]}`),
    figure: (w, p) => {
      const ap = w.admissions_period;
      if (p !== 'today' && ap) return { value: num(ap.count), delta: versus(ap.count, ap.previous, PREVIOUS_NAME[p], num) };
      return w.admissions_year == null ? null : { value: num(w.admissions_year), context: 'This academic year' };
    },
  },
  parent_msgs_pending: {
    label: 'Parent messages awaiting reply', icon: MessageCircleWarning, drill: ['parent communication'],
    figure: (w) => (w.parent_msgs_pending == null ? null : { value: num(w.parent_msgs_pending) }),
  },
  visitors_today: {
    label: 'Visitors today', icon: DoorOpen, drill: ['add visitor', 'visitor report'],
    title: (_w, p) => `Visitors ${PERIOD_NAME[p]}`,
    figure: (w, p) => {
      const vp = w.visitors_period;
      if (p !== 'today' && vp) return { value: num(vp.count), delta: versus(vp.count, vp.previous, PREVIOUS_NAME[p], num) };
      return w.visitors_today == null ? null : { value: num(w.visitors_today.total), context: `${w.visitors_today.inside} not signed out yet` };
    },
  },
  complaints: {
    label: 'Open complaints', icon: TriangleAlert, drill: ['complaint management'],
    figure: (w) => (w.complaints == null ? null : { value: num(w.complaints.open), context: `${num(w.complaints.total)} logged in total` }),
  },
  tasks_pending_all: {
    label: 'Open tasks', icon: ListChecks, drill: ['task management'],
    figure: (w) => (w.tasks_pending_all == null ? null : { value: num(w.tasks_pending_all), context: 'Pending or in progress' }),
  },
  tasks_pending_me: {
    label: 'My open tasks', icon: ListChecks, drill: ['task management'],
    figure: (w) => (w.tasks_pending_me == null ? null : { value: num(w.tasks_pending_me.count), context: 'Assigned to you' }),
  },
  inward_month: {
    label: 'Inward this month', icon: Inbox, drill: ['add inward'],
    figure: (w) => (w.inward_month == null ? null : { value: num(w.inward_month) }),
  },
  outward_month: {
    label: 'Outward this month', icon: Inbox, drill: ['add outward'],
    figure: (w) => (w.outward_month == null ? null : { value: num(w.outward_month) }),
  },
  petty_cash_month: {
    label: 'Petty cash this month', icon: Wallet, drill: ['petty cash'],
    figure: (w) => (w.petty_cash_month == null ? null : { value: formatCurrency(w.petty_cash_month) }),
  },
  requisitions: {
    label: 'Requisitions pending', icon: FileText, drill: ['requisition form approved', 'requisition form'],
    figure: (w) => {
      const r = w.requisitions;
      return r ? { value: num(r.pending), context: `${r.approved} approved · ${r.on_hold} on hold · ${r.rejected} rejected` } : null;
    },
  },
  po_status: {
    label: 'Purchase orders awaiting decision', icon: Package, drill: ['generat po'],
    figure: (w) => (w.po_status == null ? null : { value: num(w.po_status.awaiting), context: `${w.po_status.decided} decided` }),
  },
  items_total: {
    label: 'Inventory items', icon: Store, drill: ['inventory item master'],
    figure: (w) => (w.items_total == null ? null : { value: num(w.items_total) }),
  },
  vendors_total: {
    label: 'Vendors', icon: Users, drill: ['vendor master'],
    figure: (w) => (w.vendors_total == null ? null : { value: num(w.vendors_total) }),
  },
  purchases_month: {
    label: 'Direct purchases this month', icon: ReceiptIndianRupee, drill: ['item direct purchase'],
    figure: (w) => (w.purchases_month == null ? null : { value: formatCurrency(w.purchases_month.amount), context: `${w.purchases_month.count} purchase(s)` }),
  },
  upcoming_exams: {
    label: 'Upcoming exams', icon: CalendarClock, drill: ['exam schedule'],
    figure: (w) => (w.upcoming_exams == null ? null : { value: num(w.upcoming_exams.count), context: 'Scheduled from today onwards' }),
  },
  my_students: {
    label: 'My students', icon: GraduationCap, drill: ['student attendance'],
    figure: (w) => (w.students_total == null ? null : { value: num(w.students_total), context: 'In the classes I teach' }),
  },
  my_classes: {
    label: 'My classes', icon: Users, drill: ['timetable'],
    figure: (w) => (w.my_classes == null ? null : { value: num(w.my_classes.classes), context: `${num(w.my_classes.students)} students in total` }),
  },
  periods_today: {
    label: 'Classes today', icon: CalendarClock, drill: ['timetable'],
    figure: (w) => {
      const t = w.today_schedule;
      if (!t) return null;
      const first = t.items[0];
      return { value: num(t.total), context: t.total === 0 ? 'No classes on the timetable today' : first ? `First: ${first.title}${first.time ? ` at ${first.time.split('–')[0]}` : ''}` : undefined };
    },
  },
  homework_pending: {
    label: 'Homework pending', icon: ClipboardList, drill: ['student homework'],
    figure: (w) => (w.homework_pending == null ? null : { value: num(w.homework_pending.total), context: `${num(w.homework_pending.students)} students` }),
  },
  grade_pending: {
    label: 'Assignments to grade', icon: PenLine, drill: ['assignment submission', 'student homework'],
    figure: (w) => (w.assignments_to_grade == null ? null : { value: num(w.assignments_to_grade.count), context: 'Submitted by students' }),
  },
  pending_work: {
    label: 'Work due', icon: BookOpenCheck,
    figure: (w) => {
      const m = w.my_work;
      return m ? { value: num(m.total), context: `${num(m.homework)} homework · ${num(m.assignments)} assignments`, delta: m.overdue > 0 ? { direction: 'up' as const, tone: 'act' as Tone, text: `${m.overdue} overdue` } : undefined } : null;
    },
  },
  concepts_mastered: {
    label: 'Concepts mastered', icon: GraduationCap,
    figure: (w) => (w.my_mastery == null ? null : { value: num(w.my_mastery.mastered), context: w.my_mastery.total > 0 ? `of ${num(w.my_mastery.total)} you have practised` : 'Practise a concept to begin' }),
  },
  streak_days: {
    label: 'Learning streak', icon: Flame,
    figure: (w) => (w.my_streak == null ? null : { value: `${num(w.my_streak.current)} day${w.my_streak.current === 1 ? '' : 's'}`, context: `Longest ${num(w.my_streak.longest)} · ${num(w.my_streak.badge_total)} badge${w.my_streak.badge_total === 1 ? '' : 's'}` }),
  },
  my_exams_count: {
    label: 'Exams coming up', icon: CalendarClock,
    figure: (w) => (w.my_exams == null ? null : { value: num(w.my_exams.count), context: 'For my class, from today' }),
  },
  exam_evaluation: {
    label: 'Answer sheets evaluated', icon: PenLine, drill: ['mark entry'],
    figure: (w) => {
      const e = w.exam_evaluation;
      return e ? { value: `${num(e.evaluated)} / ${num(e.sheets)}`, context: `${e.batches} batch(es) · ${e.approved} approved` } : null;
    },
  },
} as const satisfies Record<string, KpiDef>;

type KpiKey = keyof typeof KPIS;

type ChartKey =
  | 'attendance_trend' | 'fee_trend' | 'fees_overview' | 'class_attendance' | 'fees_month' | 'admission_funnel' | 'exam_results' | 'gender_split' | 'students_by_class'
  | 'parent_msg_age' | 'task_aging' | 'homework_rate' | 'strength_changes' | 'transport_summary' | 'hostel_summary'
  | 'teaching_impact' | 'class_mastery' | 'my_mastery' | 'my_streak';

const CHART_LABEL: Record<ChartKey, string> = {
  attendance_trend: 'Attendance trend',
  fee_trend: 'Fee collection trend',
  fees_overview: 'Fees: collected vs outstanding',
  class_attendance: 'Attendance by class',
  fees_month: 'Fees this month vs last month',
  admission_funnel: 'Admission pipeline',
  exam_results: 'Exam results by class',
  gender_split: 'Gender split',
  students_by_class: 'Students by class',
  parent_msg_age: 'Parent messages: waiting time',
  task_aging: 'Open tasks: age',
  homework_rate: 'Homework completion',
  strength_changes: 'Student strength changes',
  transport_summary: 'Transport',
  hostel_summary: 'Hostel',
  teaching_impact: 'Is my teaching helping?',
  class_mastery: 'Concepts my students find hard',
  my_mastery: 'What I have learned',
  my_streak: 'My streak and badges',
};

type ListKey =
  | 'recent_circulars' | 'recent_enquiries' | 'recent_parent_messages' | 'my_tasks' | 'upcoming_exams_list' | 'recent_requisitions' | 'recent_fee_receipts'
  | 'pending_approvals' | 'absent_today' | 'staff_on_leave' | 'birthdays' | 'upcoming_events' | 'followups_due' | 'library_overdue' | 'stock_reorder'
  | 'chronic_absentees' | 'substitutes_needed'
  | 'today_schedule' | 'attendance_pending' | 'assignments_list' | 'my_work_list' | 'my_exams_list' | 'class_circulars' | 'my_classes_list';

type ListDef = {
  label: string; title: string; description: string | ((w: RoleWorkspaceWidgets) => string); icon: LucideIcon; empty: string;
  rows: (w: RoleWorkspaceWidgets) => Row[] | null;
};

const dated = (items: WorkspaceListItem[] | null | undefined): Row[] | null =>
  items == null ? null : items.map((i) => ({ id: i.id, title: i.title, detail: i.detail, trailing: formatRelativeDay(i.date) }));

const callLink = (phone: string | null | undefined) =>
  phone ? (
    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50" onClick={(e) => e.stopPropagation()}>
      <Phone size={11} aria-hidden /> Call
    </a>
  ) : undefined;

const LISTS: Record<ListKey, ListDef> = {
  recent_circulars: {
    label: 'Recent circulars', title: 'Recent circulars', description: 'Latest notices sent out', icon: Megaphone,
    empty: 'No circulars this academic year.', rows: (w) => dated(w.recent_circulars),
  },
  recent_enquiries: {
    label: 'Recent admission enquiries', title: 'Recent enquiries', description: 'Newest admission enquiries', icon: ClipboardList,
    empty: 'No admission enquiries this academic year.', rows: (w) => dated(w.recent_enquiries),
  },
  recent_parent_messages: {
    label: 'Parent messages', title: 'Parent messages', description: 'Latest messages from parents', icon: MessageSquareText,
    empty: 'No parent messages yet.',
    rows: (w) => (w.recent_parent_messages == null ? null : w.recent_parent_messages.map((i) => ({
      id: i.id, title: i.title, detail: i.detail, trailing: formatRelativeDay(i.date),
      badge: i.done ? { tone: 'good' as Tone, text: 'Replied' } : { tone: 'watch' as Tone, text: 'Awaiting reply' },
    }))),
  },
  my_tasks: {
    label: 'My tasks', title: 'My open tasks', description: 'Pending or in progress, assigned to you — by due date', icon: ListChecks,
    empty: 'Nothing is assigned to you right now.',
    rows: (w) => (w.tasks_pending_me == null ? null : w.tasks_pending_me.items.map((i) => ({
      id: i.id, title: i.title, trailing: i.date ? `Due ${formatRelativeDay(i.date)}` : 'No due date',
      badge: { tone: (i.detail === 'IN-PROGRESS' ? 'brand' : 'watch') as Tone, text: i.detail === 'IN-PROGRESS' ? 'In progress' : 'Pending' },
    }))),
  },
  upcoming_exams_list: {
    label: 'Upcoming exams', title: 'Upcoming exams', description: 'Next scheduled exams', icon: CalendarClock,
    empty: 'No exams are scheduled from today onwards.', rows: (w) => dated(w.upcoming_exams?.items),
  },
  recent_requisitions: {
    label: 'Recent requisitions', title: 'Recent requisitions', description: 'Latest requests for stock', icon: FileText,
    empty: 'No requisitions this academic year.', rows: (w) => dated(w.recent_requisitions),
  },
  recent_fee_receipts: {
    label: 'Recent fee receipts', title: 'Recent fee receipts', description: 'Latest payments received', icon: ReceiptIndianRupee,
    empty: 'No fee receipts yet this academic year.',
    rows: (w) => (w.recent_fee_receipts == null ? null : w.recent_fee_receipts.map((r) => ({
      id: r.id, title: r.student_name, detail: `Receipt ${r.receipt_no}`, trailing: formatRelativeDay(r.date),
      badge: { tone: 'neutral' as Tone, text: formatCurrency(r.amount) },
    }))),
  },
  pending_approvals: {
    label: 'Waiting for your decision', title: 'Waiting for your decision', icon: ShieldCheck,
    description: (w) => (w.pending_approvals ? `${num(w.pending_approvals.total)} item(s) across leave, requisitions and purchase orders` : 'Leave, requisitions and purchase orders'),
    empty: 'Nothing is waiting.',
    rows: (w) => {
      const p = w.pending_approvals;
      if (!p) return null;
      const row = (id: string, title: string, n: number): Row => ({ id, title, detail: n > 0 ? 'Waiting for a decision' : 'All clear', badge: { tone: n > 0 ? 'watch' : 'good', text: String(n) } });
      return [row('leaves', 'Leave requests', p.leaves), row('req', 'Requisitions', p.requisitions), row('po', 'Purchase orders', p.purchase_orders)];
    },
  },
  absent_today: {
    label: 'Absent students', title: 'Absent students', icon: UserX,
    description: (w) => (w.absent_today?.date ? `${num(w.absent_today.total)} absent · ${formatRelativeDay(w.absent_today.date)}` : 'Marked absent on the latest attendance day'),
    empty: 'No student is marked absent.',
    rows: (w) => (w.absent_today == null ? null : w.absent_today.items.map((i) => ({
      id: i.id, title: i.name, detail: [i.class_name, i.phone].filter(Boolean).join(' · '), trailing: callLink(i.phone),
    }))),
  },
  today_schedule: {
    label: 'Today’s timetable', title: 'Today’s timetable', icon: CalendarClock,
    description: (w) => (w.today_schedule ? `${num(w.today_schedule.total)} period${w.today_schedule.total === 1 ? '' : 's'}` : 'Periods today'),
    empty: 'Nothing is on the timetable today.',
    rows: (w) => (w.today_schedule == null ? null : w.today_schedule.items.map((i) => ({ id: i.id, title: i.title, detail: i.detail, trailing: i.time ?? undefined }))),
  },
  attendance_pending: {
    label: 'Attendance to mark', title: 'Attendance not marked yet', icon: CalendarCheck,
    description: (w) => (w.attendance_pending ? `${num(w.attendance_pending.total)} of my class${w.attendance_pending.total === 1 ? '' : 'es'} today` : 'My classes today'),
    empty: 'Attendance is marked for all your classes today.',
    rows: (w) => (w.attendance_pending == null ? null : w.attendance_pending.items.map((i) => ({ id: i.label, title: `Class ${i.label}`, badge: { tone: 'watch' as Tone, text: 'Not marked' } }))),
  },
  assignments_list: {
    label: 'Assignments to grade', title: 'Assignments to grade', description: 'Submitted by students, newest first', icon: PenLine,
    empty: 'Nothing is waiting to be graded.', rows: (w) => dated(w.assignments_to_grade?.items),
  },
  my_work_list: {
    label: 'My work', title: 'My homework and assignments', description: 'Nearest due date first', icon: BookOpenCheck,
    empty: 'You have nothing due. Well done.',
    rows: (w) => (w.my_work == null ? null : w.my_work.items.map((i) => ({
      id: i.id, title: i.title, detail: i.detail, trailing: i.date ? `Due ${formatRelativeDay(i.date)}` : 'No due date',
      badge: i.overdue ? { tone: 'act' as Tone, text: 'Overdue' } : undefined,
    }))),
  },
  my_exams_list: {
    label: 'My exams', title: 'My exams', description: 'Scheduled for my class', icon: CalendarClock,
    empty: 'No exam is scheduled from today onwards.', rows: (w) => dated(w.my_exams?.items),
  },
  class_circulars: {
    label: 'Notices for my classes', title: 'Notices for my classes', description: 'Latest circulars', icon: Megaphone,
    empty: 'No circulars for your classes yet.', rows: (w) => dated(w.class_circulars),
  },
  my_classes_list: {
    label: 'My classes list', title: 'The classes I teach', description: 'Class teacher and timetable classes', icon: Users,
    empty: 'No class is assigned to you yet.',
    rows: (w) => (w.my_classes == null ? null : w.my_classes.items.map((i) => ({ id: i.label, title: `Class ${i.label}`, detail: `${num(i.students)} students` }))),
  },
  chronic_absentees: {
    label: 'Repeated absence', title: 'Repeated absence', icon: UserRoundX,
    description: (w) => (w.chronic_absentees ? `${num(w.chronic_absentees.total)} student(s) absent ${w.chronic_absentees.threshold}+ of the last ${w.chronic_absentees.days} marked days` : 'Absent most of the last 10 marked days'),
    empty: 'No student has been absent on 5 or more of the last 10 marked days.',
    rows: (w) => (w.chronic_absentees == null ? null : w.chronic_absentees.items.map((i) => ({
      id: i.id, title: i.name, detail: [i.class_name, i.phone].filter(Boolean).join(' · '), trailing: callLink(i.phone),
      badge: { tone: (i.absences >= 8 ? 'act' : 'watch') as Tone, text: `${i.absences} of ${w.chronic_absentees?.days ?? 10} days` },
    }))),
  },
  substitutes_needed: {
    label: 'Substitutes needed', title: 'Substitutes needed today', icon: UserMinus,
    description: (w) => (w.substitutes_needed ? `${num(w.substitutes_needed.uncovered)} of ${num(w.substitutes_needed.periods)} period(s) without a proxy` : 'Periods of teachers on leave'),
    empty: 'Every period of a teacher on leave is covered.',
    rows: (w) => (w.substitutes_needed == null ? null : w.substitutes_needed.items.map((i) => ({ id: i.id, title: i.title, detail: i.detail, badge: { tone: 'act' as Tone, text: 'No proxy' } }))),
  },
  staff_on_leave: {
    label: 'Staff on leave', title: 'Staff on leave today', icon: UserMinus,
    description: (w) => (w.staff_on_leave_list ? `${num(w.staff_on_leave_list.total)} on approved leave` : 'Approved leave covering today'),
    empty: 'Nobody is on approved leave today.',
    rows: (w) => (w.staff_on_leave_list == null ? null : w.staff_on_leave_list.items.map((i) => ({ id: i.id, title: i.name, detail: `Back after ${formatRelativeDay(i.until)}`.replace('Back after Today', 'Last day today') }))),
  },
  birthdays: {
    label: 'Birthdays', title: 'Birthdays this week', icon: Cake, description: 'Students and staff, next 7 days',
    empty: 'No birthdays in the next 7 days.',
    rows: (w) => {
      const b = w.birthdays;
      if (!b) return null;
      const pack = (kind: string, list: typeof b.students): Row[] => list.map((i) => ({
        id: `${kind}-${i.id}`, title: i.name, detail: kind, trailing: i.in_days === 0 ? undefined : i.in_days === 1 ? 'Tomorrow' : shortDate(i.date),
        badge: i.in_days === 0 ? { tone: 'brand' as Tone, text: 'Today' } : undefined,
      }));
      return [...pack('Student', b.students), ...pack('Staff', b.staff)].slice(0, 10);
    },
  },
  upcoming_events: {
    label: 'Calendar', title: 'Coming up', icon: CalendarClock, description: 'School events and holidays',
    empty: 'No events or holidays are scheduled.',
    rows: (w) => (w.upcoming_events == null ? null : w.upcoming_events.map((e) => ({
      id: e.id, title: e.title, detail: e.kind, trailing: formatRelativeDay(e.date),
      badge: e.kind === 'Holiday' ? { tone: 'good' as Tone, text: 'Holiday' } : undefined,
    }))),
  },
  followups_due: {
    label: 'Enquiry follow-ups due', title: 'Follow-ups due', icon: Phone,
    description: (w) => (w.followups_due ? `${num(w.followups_due.total)} enquiries to call, not yet registered` : 'Enquiries to call'),
    empty: 'No follow-ups are due.',
    rows: (w) => (w.followups_due == null ? null : w.followups_due.items.map((i) => {
      const overdue = (parseLocalDate(i.date)?.getTime() ?? 0) < new Date().setHours(0, 0, 0, 0);
      return { id: i.id, title: i.name, detail: [i.detail, i.phone].filter(Boolean).join(' · '), trailing: callLink(i.phone), badge: { tone: (overdue ? 'act' : 'watch') as Tone, text: overdue ? 'Overdue' : 'Due today' } };
    })),
  },
  library_overdue: {
    label: 'Overdue books', title: 'Overdue books', icon: BookOpen,
    description: (w) => (w.library_overdue ? `${num(w.library_overdue.total)} not returned after the due date` : 'Not returned after the due date'),
    empty: 'No book is overdue.',
    rows: (w) => (w.library_overdue == null ? null : w.library_overdue.items.map((i) => ({
      id: i.id, title: i.title, detail: i.detail, badge: { tone: (i.days > 30 ? 'act' : 'watch') as Tone, text: `${i.days} days late` },
    }))),
  },
  stock_reorder: {
    label: 'Reorder level', title: 'At or below reorder level', icon: Package,
    description: 'Recorded stock vs reorder level — no running balance is kept',
    empty: 'No item is at or below its reorder level.',
    rows: (w) => (w.stock_reorder == null ? null : w.stock_reorder.items.map((i) => ({
      id: i.id, title: i.title, detail: `Recorded ${num(i.recorded)} · reorder at ${num(i.reorder_at)}`, badge: { tone: 'watch' as Tone, text: 'Check stock' },
    }))),
  },
};

/* ---------- what needs a person, and the one-line read of the day ---------- */

type AttentionDef = { key: string; icon: LucideIcon; count: number; display?: string; text: string; tone: Tone; drill?: readonly string[] };

const DEFAULT_ATTENDANCE_TARGET = 85;

/** Built only from figures the server sent for this role, so a role never sees another's alerts. */
function attentionFor(w: RoleWorkspaceWidgets, target: number): AttentionDef[] {
  const out: AttentionDef[] = [];
  const add = (key: string, icon: LucideIcon, count: number | null | undefined, text: string, tone: Tone, drill?: readonly string[]) => {
    if (count && count > 0) out.push({ key, icon, count, text, tone, drill });
  };
  const a = w.attendance_today;
  if (a && a.present + a.absent > 0) {
    const rate = (a.present / (a.present + a.absent)) * 100;
    if (rate < target) out.push({ key: 'lowrate', icon: CalendarCheck, count: Math.round(rate), display: formatPercent(rate), text: `attendance today — below your ${target}% limit`, tone: 'act', drill: ['student attendance'] });
  }
  add('complaints', TriangleAlert, w.complaints?.open, 'complaints are still open', 'act', ['complaint management']);
  const lowClasses = w.class_attendance?.rows.filter((r) => r.rate != null && r.rate < 75).length;
  add('lowclass', CalendarCheck, lowClasses, 'classes are below 75% attendance', 'act', ['student attendance']);
  add('substitutes', UserMinus, w.substitutes_needed?.uncovered, 'periods have no substitute today', 'act', ['proxy management']);
  add('chronic', UserRoundX, w.chronic_absentees?.total, 'students keep missing school', 'act', ['student attendance']);
  add('library', BookOpen, w.library_overdue?.total, 'books are overdue', 'act', ['issue/overdue report']);
  add('waiting', MessageCircleWarning, w.parent_msg_age?.gt7, 'parent messages have waited over a week', 'act', ['parent communication']);
  add('oldtasks', ListChecks, w.task_aging?.late_over, 'tasks are more than 30 days overdue', 'watch', ['task management']);
  add('followups', Phone, w.followups_due?.total, 'enquiry follow-ups are due', 'watch', ['admission inquiry']);
  add('parent', MessageCircleWarning, w.parent_msgs_pending, 'parent messages are waiting for a reply', 'watch', ['parent communication']);
  add('leaves', CalendarClock, w.leaves_pending, 'leave requests need a decision', 'watch', ['leave application']);
  add('requisitions', FileText, w.requisitions?.pending, 'requisitions are pending approval', 'watch', ['requisition form approved', 'requisition form']);
  add('po', Package, w.po_status?.awaiting, 'purchase orders await a decision', 'watch', ['generat po']);
  add('stock', Package, w.stock_reorder?.total, 'items are at their reorder level', 'watch', ['inventory item master']);
  add('visitors', DoorOpen, w.visitors_today?.inside, 'visitors have not signed out', 'watch', ['add visitor']);
  add('tasks', ListChecks, w.tasks_pending_me?.count, 'tasks are assigned to you', 'watch', ['task management']);
  if (a && a.present + a.absent > 0) add('attendance', CalendarCheck, a.not_marked, 'students have no attendance marked yet', 'watch', ['student attendance']);

  add('pending-attendance', CalendarCheck, w.attendance_pending?.total, 'of my classes have no attendance marked today', 'watch', ['student attendance']);
  add('to-grade', PenLine, w.assignments_to_grade?.count, 'submitted assignments are waiting to be graded', 'watch', ['assignment submission']);
  add('my-overdue', BookOpenCheck, w.my_work?.overdue, 'pieces of my work are past the due date', 'act');

  return out.slice(0, 6);
}

/** A sentence built only from figures that are present — nothing is guessed. */
function insightFor(w: RoleWorkspaceWidgets, fallback: string): string {
  const parts: string[] = [];
  const a = w.attendance_today;
  if (a) {
    const marked = a.present + a.absent;
    parts.push(marked > 0 ? `Attendance is ${formatPercent((a.present / marked) * 100)} across ${num(marked)} students marked today.` : 'No class has marked attendance yet today.');
  }
  if (w.fees_today != null) parts.push(w.fees_today > 0 ? `${formatCurrency(w.fees_today)} collected in fees so far.` : 'No fees collected yet today.');
  if (w.requisitions) parts.push(`${w.requisitions.pending} requisition(s) waiting for approval.`);
  if (w.library_overdue && parts.length < 2) parts.push(`${w.library_overdue.total} book(s) overdue.`);
  if (w.tasks_pending_me && parts.length < 2) parts.push(w.tasks_pending_me.count > 0 ? `You have ${w.tasks_pending_me.count} open task(s).` : 'You have no open tasks.');

  if (w.today_schedule && parts.length < 2) parts.push(w.today_schedule.total > 0 ? `You have ${w.today_schedule.total} period${w.today_schedule.total === 1 ? '' : 's'} on the timetable today.` : 'There are no periods on the timetable today.');
  if (w.my_work && parts.length < 2) parts.push(w.my_work.total > 0 ? `${w.my_work.total} piece${w.my_work.total === 1 ? '' : 's'} of work to do${w.my_work.overdue > 0 ? `, ${w.my_work.overdue} past the due date` : ''}.` : 'You have no work due.');

  return parts.length > 0 ? parts.slice(0, 2).join(' ') : fallback;
}

/** Questions worth asking first, per role. They are sent to the assistant exactly as typed. */
const ASK: Record<string, string[]> = {
  admin: ['What are the three most important things I should do today?', 'Which classes or departments need my attention, and why?', 'What changed since yesterday?'],
  assistant_admin: ['What are the three most important things I should do today?', 'Which follow-ups should I make first?', 'Who is absent or on leave that affects today?'],
  principal: ['What are the three most important things I should do today?', 'Which classes need my attention today, and why?', 'Summarise the biggest risks to the school this week.'],
  vice_principal: ['What are the three most important things I should do today?', 'Which classes need my attention today, and why?', 'Which periods have no substitute?'],
  trustee: ['What decisions need my approval?', 'Is the school healthy? Where should I intervene?', 'Why is fee collection where it is?'],
  counsellor: ['Which students need guidance this week?', 'Which students keep missing school?', 'Which parent messages are most overdue?'],
  clerk: ['Which fee issues should I follow up first?', 'Which enquiries should I call today?', 'What is waiting on me at the desk?'],
  assistant_clerk: ['Which enquiries should I call today?', 'What is waiting on me at the desk?'],
  librarian: ['Which overdue books should I chase first?', 'What is waiting on me today?'],
  store_keeper: ['What needs ordering or approving?', 'Which requisitions are waiting the longest?'],
  exam_department: ['Which exams need preparation next?', 'Which classes have marks still to enter?'],
  teacher: ['Which of my students need help this week, and why?', 'What should I teach differently for the concepts my students find hard?', 'What do I need to do today?'],
  student: ['What should I learn today?', 'Which concepts am I weak at, and how can I improve?', 'Which homework is due first?'],
  peon: ['What are my tasks today?'],
  workspace: ['What are my tasks today?'],
};

/* ---------- role layouts ---------- */

type Layout = {
  subtitle: string;
  /** Headline figures at the top (up to four). */
  primary: KpiKey[];
  /** Smaller figures in the strip beneath. */
  glance: KpiKey[];
  charts: ChartKey[];
  lists: ListKey[];
  /** Shortcuts, shown only for screens the role can actually open. */
  actions: QuickActionId[];
  /** Panel fed by an existing module dashboard. */
  module?: 'library';
  /** Personal dashboards: whose insights these are. */
  audience?: 'teacher' | 'student' | 'trustee';
};

const LEADERSHIP: Layout = {
  subtitle: "Here's how the school is running today.",
  primary: ['students_total', 'attendance_today', 'fees_today', 'staff_on_leave_today'],
  glance: ['staff_total', 'admissions_year', 'parent_msgs_pending', 'complaints', 'leaves_pending'],
  charts: ['attendance_trend', 'fee_trend', 'fees_overview', 'class_attendance', 'homework_rate', 'fees_month', 'admission_funnel', 'strength_changes', 'exam_results', 'parent_msg_age', 'task_aging', 'transport_summary', 'hostel_summary', 'gender_split', 'students_by_class'],
  lists: ['pending_approvals', 'substitutes_needed', 'absent_today', 'chronic_absentees', 'staff_on_leave', 'birthdays', 'upcoming_events', 'upcoming_exams_list', 'recent_circulars'],
  actions: ['circular', 'parent-comm', 'attendance', 'timetable', 'fees-report', 'strength', 'exam-schedule', 'complaint'],
};

const ROLE_LAYOUTS: Record<string, Layout> = {
  admin: {
    subtitle: "Here's today's overview across the school.",
    primary: ['students_total', 'attendance_today', 'fees_today', 'admissions_year'],
    glance: ['staff_total', 'staff_on_leave_today', 'visitors_today', 'complaints', 'tasks_pending_all', 'parent_msgs_pending', 'leaves_pending'],
    charts: ['attendance_trend', 'fee_trend', 'fees_overview', 'class_attendance', 'homework_rate', 'fees_month', 'admission_funnel', 'strength_changes', 'exam_results', 'parent_msg_age', 'task_aging', 'transport_summary', 'hostel_summary', 'gender_split', 'students_by_class'],
    lists: ['pending_approvals', 'substitutes_needed', 'absent_today', 'chronic_absentees', 'followups_due', 'staff_on_leave', 'birthdays', 'upcoming_events', 'recent_fee_receipts', 'recent_enquiries', 'upcoming_exams_list', 'recent_circulars'],
    actions: ['add-student', 'search-student', 'collect-fees', 'enquiry', 'circular', 'notify', 'attendance', 'timetable', 'fees-report', 'strength', 'result', 'task'],
  },
  teacher: {
    subtitle: 'Your classes, your students and what they need from you.',
    primary: ['periods_today', 'my_students', 'attendance_today', 'homework_pending'],
    glance: ['my_classes', 'grade_pending', 'tasks_pending_me', 'my_leaves_pending'],
    charts: ['attendance_trend', 'teaching_impact', 'class_mastery'],
    lists: ['today_schedule', 'attendance_pending', 'assignments_list', 'absent_today', 'chronic_absentees', 'my_tasks', 'my_classes_list', 'class_circulars', 'birthdays', 'upcoming_events'],
    actions: ['attendance', 'timetable', 'task', 'leave'],
    audience: 'teacher',
  },
  student: {
    subtitle: 'What to learn today, how you are doing, and what to do next.',
    primary: ['pending_work', 'concepts_mastered', 'streak_days', 'periods_today'],
    glance: ['my_exams_count'],
    charts: ['my_mastery', 'my_streak'],
    lists: ['today_schedule', 'my_work_list', 'my_exams_list', 'class_circulars', 'upcoming_events'],
    actions: [],
    audience: 'student',
  },
  principal: LEADERSHIP,
  vice_principal: LEADERSHIP,
  assistant_admin: {
    subtitle: "Here's what needs attention across the school today.",
    primary: ['students_total', 'attendance_today', 'fees_today', 'admissions_year'],
    glance: ['staff_total', 'visitors_today', 'complaints', 'tasks_pending_all', 'parent_msgs_pending'],
    charts: ['attendance_trend', 'fees_overview', 'class_attendance', 'fees_month', 'admission_funnel', 'strength_changes', 'parent_msg_age', 'task_aging', 'gender_split'],
    lists: ['pending_approvals', 'substitutes_needed', 'absent_today', 'chronic_absentees', 'followups_due', 'staff_on_leave', 'birthdays', 'upcoming_events', 'recent_enquiries', 'recent_circulars'],
    actions: ['add-student', 'search-student', 'collect-fees', 'enquiry', 'circular', 'notify', 'visitor', 'task'],
  },
  clerk: {
    subtitle: "Today's collections, enquiries and office work.",
    primary: ['fees_today', 'students_total', 'admissions_year', 'visitors_today'],
    glance: ['inward_month', 'outward_month', 'petty_cash_month', 'tasks_pending_me'],
    charts: ['fee_trend', 'fees_overview', 'fees_month', 'admission_funnel'],
    lists: ['recent_fee_receipts', 'followups_due', 'recent_enquiries', 'my_tasks', 'birthdays', 'upcoming_events', 'recent_circulars'],
    actions: ['collect-fees', 'search-student', 'add-student', 'enquiry', 'visitor', 'inward', 'petty-cash', 'fees-report', 'defaulters'],
  },
  assistant_clerk: {
    subtitle: "Today's collections, enquiries and visitors.",
    primary: ['fees_today', 'admissions_year', 'visitors_today', 'tasks_pending_me'],
    glance: ['inward_month'],
    charts: ['fee_trend', 'fees_overview', 'fees_month', 'admission_funnel'],
    lists: ['recent_fee_receipts', 'followups_due', 'recent_enquiries', 'birthdays', 'upcoming_events', 'recent_circulars'],
    actions: ['collect-fees', 'search-student', 'add-student', 'enquiry', 'visitor', 'inward', 'front-desk'],
  },
  counsellor: {
    subtitle: 'Students who may need support, and messages waiting for a reply.',
    primary: ['students_total', 'attendance_today', 'parent_msgs_pending', 'tasks_pending_me'],
    glance: ['upcoming_exams'],
    charts: ['exam_results', 'parent_msg_age'],
    lists: ['chronic_absentees', 'absent_today', 'recent_parent_messages', 'upcoming_exams_list', 'birthdays', 'upcoming_events', 'recent_circulars'],
    actions: ['search-student', 'parent-comm', 'circular', 'timetable', 'result'],
  },
  librarian: {
    subtitle: 'Books out, books overdue and your day at the desk.',
    primary: ['tasks_pending_me', 'my_leaves_pending'],
    glance: [],
    charts: [],
    lists: ['library_overdue', 'birthdays', 'upcoming_events', 'recent_circulars'],
    actions: ['book-resources', 'quick-return', 'scan-book', 'overdue', 'search-student', 'leave', 'task'],
    module: 'library',
  },
  store_keeper: {
    subtitle: 'Requisitions, purchase orders and stock.',
    primary: ['requisitions', 'po_status', 'items_total', 'purchases_month'],
    glance: ['vendors_total', 'tasks_pending_me'],
    charts: [],
    lists: ['stock_reorder', 'recent_requisitions', 'my_tasks', 'upcoming_events', 'recent_circulars'],
    actions: ['requisition', 'requisition-approved', 'po', 'receivable', 'item-master', 'task'],
  },
  exam_department: {
    subtitle: 'Exam schedule, evaluation and results.',
    primary: ['upcoming_exams', 'exam_evaluation', 'students_total', 'attendance_today'],
    glance: ['tasks_pending_me'],
    charts: ['exam_results'],
    lists: ['upcoming_exams_list', 'upcoming_events', 'recent_circulars'],
    actions: ['mark-entry', 'exam-schedule', 'exam-creation', 'result', 'search-student', 'circular'],
  },
  trustee: {
    subtitle: 'The school at a glance.',
    primary: ['students_total', 'fees_today', 'attendance_today', 'admissions_year'],
    glance: ['staff_total', 'complaints'],
    charts: ['attendance_trend', 'fee_trend', 'fees_overview', 'class_attendance', 'fees_month', 'admission_funnel', 'strength_changes', 'exam_results', 'transport_summary', 'hostel_summary', 'gender_split', 'students_by_class'],
    lists: ['upcoming_events', 'recent_circulars'],
    actions: ['fees-report', 'strength', 'result', 'circular'],
    audience: 'trustee',
  },
  peon: {
    subtitle: "Your tasks and today's notices.",
    primary: ['tasks_pending_me', 'visitors_today', 'my_leaves_pending'],
    glance: [],
    charts: [],
    lists: ['my_tasks', 'birthdays', 'upcoming_events', 'recent_circulars'],
    actions: ['circular', 'task', 'leave', 'front-desk'],
  },
  workspace: {
    subtitle: 'Your tasks and notices.',
    primary: ['tasks_pending_me', 'my_leaves_pending'],
    glance: [],
    charts: [],
    lists: ['my_tasks', 'upcoming_events', 'recent_circulars'],
    actions: ['task', 'leave', 'circular'],
  },
};

/** Ids a user can hide, per layout. Ids are stored per user — don't rename them. */
function widgetsFor(layout: Layout, w?: RoleWorkspaceWidgets): DashboardWidget[] {
  const out: DashboardWidget[] = [{ id: 'panel.focus', label: 'Today’s focus: priorities, progress, top signal', group: 'panel' }];
  if (w?.signals || w?.support_students || w?.my_insights) out.push({ id: 'panel.signals', label: 'My intelligence', group: 'panel' });
  if (w?.history) out.push({ id: 'panel.history', label: 'My history (decisions and results)', group: 'panel' });
  for (const k of [...layout.primary, ...layout.glance]) out.push({ id: `kpi.${k}`, label: KPIS[k].label, group: 'kpi' });
  for (const c of layout.charts) out.push({ id: `chart.${c}`, label: CHART_LABEL[c], group: 'chart' });
  for (const l of layout.lists) out.push({ id: `panel.${l}`, label: LISTS[l].label, group: 'panel' });
  if (layout.module === 'library') out.push({ id: 'panel.library', label: 'Library at a glance', group: 'panel' });
  out.push({ id: 'panel.quick_actions', label: 'Quick actions', group: 'panel' });

  return out;
}

/* ---------- pieces ---------- */

type Range = '7' | '14' | '30';

/** Attendance and fee trends share one card; the user picks the series and the window. */
function TrendPanel({ w, show }: { w: RoleWorkspaceWidgets; show: { attendance: boolean; fees: boolean } }) {
  const series = [
    ...(show.attendance && w.attendance_trend ? [{ id: 'attendance' as const, label: 'Attendance' }] : []),
    ...(show.fees && w.fee_trend ? [{ id: 'fees' as const, label: 'Fees' }] : []),
  ];
  const [which, setWhich] = useState<'attendance' | 'fees'>(series[0]?.id ?? 'attendance');
  const [range, setRange] = useState<Range>('14');
  if (series.length === 0) return null;
  const active = series.some((s) => s.id === which) ? which : series[0].id;
  const n = Number(range);

  const raw: Array<{ date: string; value: number | null }> = active === 'attendance'
    ? (w.attendance_trend ?? []).map((r) => ({ date: r.date, value: r.rate }))
    : (w.fee_trend ?? []).map((r) => ({ date: r.date, value: r.amount }));

  const slice = raw.slice(-n);
  const before = n * 2 <= raw.length ? raw.slice(-n * 2, -n) : null;
  const points = slice.map((p) => ({
    label: n <= 7 ? (parseLocalDate(p.date)?.toLocaleDateString('en-IN', { weekday: 'short' }) ?? p.date) : shortDate(p.date),
    value: p.value,
  }));

  const real = slice.map((p) => p.value).filter((v): v is number => v != null);
  const prevReal = (before ?? []).map((p) => p.value).filter((v): v is number => v != null);
  const isRate = active === 'attendance';
  const headline = isRate
    ? (real.length ? real.reduce((s, v) => s + v, 0) / real.length : null)
    : real.reduce((s, v) => s + v, 0);
  const baseline = isRate
    ? (prevReal.length ? prevReal.reduce((s, v) => s + v, 0) / prevReal.length : null)
    : (before ? prevReal.reduce((s, v) => s + v, 0) : null);

  let delta: React.ReactNode = null;
  if (headline != null && baseline != null && baseline > 0) {
    if (isRate) {
      const diff = headline - baseline;
      delta = Math.abs(diff) < 0.5
        ? <Delta direction="flat" tone="neutral">Steady vs previous {n} days</Delta>
        : <Delta direction={diff > 0 ? 'up' : 'down'} tone={diff > 0 ? 'good' : 'act'}>{Math.abs(diff).toFixed(1)} pts vs previous {n} days</Delta>;
    } else {
      const pct = ((headline - baseline) / baseline) * 100;
      delta = Math.abs(pct) < 1
        ? <Delta direction="flat" tone="neutral">Steady vs previous {n} days</Delta>
        : <Delta direction={pct > 0 ? 'up' : 'down'} tone={pct > 0 ? 'good' : 'watch'}>{Math.abs(Math.round(pct))}% vs previous {n} days</Delta>;
    }
  }

  const empty = real.length === 0 || (!isRate && real.every((v) => v === 0));
  return (
    <Panel
      title="Trends"
      description={isRate ? 'Share of marked students present' : 'Fees collected per day'}
      icon={LineChart}
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {series.length > 1 && <Segmented label="Series" value={active} onChange={setWhich} options={series} />}
          <Segmented label="Range" value={range} onChange={setRange} options={[{ id: '7', label: '7D' }, { id: '14', label: '14D' }, { id: '30', label: '30D' }]} />
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-1">
        <span className="text-3xl font-semibold tracking-tight tabular-nums text-slate-900">
          {headline == null ? '—' : isRate ? formatPercent(headline) : formatCurrency(headline)}
        </span>
        <span className="pb-1 text-xs text-slate-500">{isRate ? `average, last ${n} days` : `collected, last ${n} days`}</span>
        <span className="pb-0.5">{delta}</span>
      </div>
      {empty ? (
        <EmptyNote icon={LineChart}>{isRate ? `No attendance was marked in the last ${n} days.` : `No fees were collected in the last ${n} days.`}</EmptyNote>
      ) : (
        <AreaChart
          points={points}
          previous={before ? before.map((p) => p.value) : undefined}
          format={isRate ? formatPercent : formatCurrencyCompact}
          domain={isRate ? [0, 100] : undefined}
          unit={isRate ? `Attendance rate, last ${n} days` : `Fees collected, last ${n} days`}
          previousLabel={`Previous ${n} days`}
        />
      )}
      {!empty && before && (
        <p className="mt-2 flex items-center gap-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-indigo-600" aria-hidden /> Last {n} days</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-slate-400" aria-hidden /> Previous {n} days</span>
        </p>
      )}
    </Panel>
  );
}

function FeesMonthPanel({ data }: { data: NonNullable<RoleWorkspaceWidgets['fees_month']> }) {
  const { this_month: now, last_month_same_days: before } = data;
  const top = Math.max(now, before, 1);
  const pct = before > 0 ? ((now - before) / before) * 100 : null;
  return (
    <Panel title={`Fees in ${data.month_label}`} description={`Against the same days of ${data.last_month_label}`} icon={ReceiptIndianRupee}>
      <div className="flex flex-wrap items-end gap-x-3">
        <span className="text-3xl font-semibold tracking-tight tabular-nums text-slate-900">{formatCurrency(now)}</span>
        {pct != null && (
          <span className="pb-1">
            {Math.abs(pct) < 1
              ? <Delta direction="flat" tone="neutral">Same as {data.last_month_label}</Delta>
              : <Delta direction={pct > 0 ? 'up' : 'down'} tone={pct > 0 ? 'good' : 'watch'}>{Math.abs(Math.round(pct))}% vs {data.last_month_label}</Delta>}
          </span>
        )}
      </div>
      <div className="mt-4 space-y-3">
        {[{ label: data.month_label, value: now, solid: true }, { label: data.last_month_label, value: before, solid: false }].map((r) => (
          <div key={r.label} className="grid grid-cols-[5rem_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-slate-600">{r.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <span className={`block h-full rounded-full ${r.solid ? 'bg-gradient-to-r from-indigo-500 to-violet-500' : 'bg-slate-300'}`} style={{ width: `${(r.value / top) * 100}%` }} />
            </span>
            <span className="w-16 text-right font-semibold tabular-nums text-slate-900">{formatCurrencyCompact(r.value)}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/**
 * Collected vs outstanding and how parents paid — loaded on its own, only for roles allowed to see fees.
 * Figures come from the existing Fees dashboard summary, so they match that screen. There is no
 * defaulter list here: that report takes about 20 minutes on a school this size, so the panel links
 * to the Fees defaulter report instead.
 */
function FeesOverviewPanel({ openReport }: { openReport?: () => void }) {
  const [data, setData] = useState<WorkspaceFees | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkspaceFees(getDashboardSession(), controller.signal)
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(friendlyError(err, "We couldn't load the fee summary."));
      });
    return () => controller.abort();
  }, []);

  const s = data?.summary;
  const action = openReport ? (
    <button type="button" onClick={openReport} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 outline-none hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500/40">
      Defaulter report <ArrowUpRight size={13} aria-hidden />
    </button>
  ) : undefined;

  return (
    <Panel title="Fees this year" description="Collected against total demand" icon={ReceiptIndianRupee} action={action}>
      {error ? (
        <p className="text-sm text-slate-500">{error}</p>
      ) : !data ? (
        <div className="flex items-center gap-5" aria-busy="true">
          <div className="h-[136px] w-[136px] animate-pulse rounded-full bg-slate-100" />
          <div className="flex-1 space-y-2.5">{[0, 1, 2].map((i) => <div key={i} className="h-5 animate-pulse rounded bg-slate-100" />)}</div>
        </div>
      ) : s ? (
        <div className="grid gap-6 @3xl:grid-cols-2">
          <div className="flex items-center gap-5">
            <Donut
              size={136}
              center={`${Math.round(s.collection_rate)}%`}
              centerLabel="collected"
              segments={[
                { label: 'Collected', value: Math.max(s.collected_amount, 0), color: '#4f46e5' },
                { label: 'Outstanding', value: Math.max(s.outstanding_amount, 0), color: '#cbd5e1' },
              ]}
            />
            <Legend
              items={[
                { label: 'Collected', value: formatCurrencyCompact(s.collected_amount), color: '#4f46e5' },
                { label: 'Outstanding', value: formatCurrencyCompact(s.outstanding_amount), color: '#cbd5e1' },
                { label: 'Total demand', value: formatCurrencyCompact(s.demand_amount), color: '#e2e8f0' },
              ]}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">How parents paid</p>
            {data.payment_mode_mix.length === 0
              ? <p className="text-sm text-slate-500">No payments recorded yet.</p>
              : <BarList rows={data.payment_mode_mix.map((m) => ({ label: m.payment_mode, value: m.amount }))} format={formatCurrencyCompact} />}
          </div>
        </div>
      ) : (
        <EmptyNote icon={ReceiptIndianRupee}>The fee summary is not available.</EmptyNote>
      )}
    </Panel>
  );
}

function ExamResultsPanel({ data }: { data: NonNullable<RoleWorkspaceWidgets['exam_results']> }) {
  return (
    <Panel title="Exam results by class" description={data.exam ? `${data.exam} · average %, absent students left out` : 'Average % per class'} icon={Trophy}>
      {data.rows.length === 0
        ? <EmptyNote icon={Trophy}>No exam marks have been entered yet.</EmptyNote>
        : <BarList showShare={false} format={(v) => `${v.toFixed(1)}%`} rows={data.rows.map((r) => ({ label: `${r.standard_name} · best ${r.best.toFixed(0)}%`, value: r.average }))} />}
    </Panel>
  );
}

function GenderPanel({ data }: { data: NonNullable<RoleWorkspaceWidgets['gender_split']> }) {
  const total = data.Male + data.Female + data['Not recorded'];
  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '');
  const segments = [
    { label: 'Male', value: data.Male, color: '#4f46e5' },
    { label: 'Female', value: data.Female, color: '#a78bfa' },
    { label: 'Not recorded', value: data['Not recorded'], color: '#cbd5e1' },
  ];
  return (
    <Panel title="Gender split" description="As recorded on student profiles" icon={PieChart}>
      <div className="flex items-center gap-5">
        <Donut segments={segments} center={num(total)} centerLabel="students" size={136} />
        <Legend items={segments.map((s) => ({ label: s.label, value: num(s.value), color: s.color, sub: pct(s.value) }))} />
      </div>
    </Panel>
  );
}

function LibraryPanel() {
  const [data, setData] = useState<LibraryDashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const session = getDashboardSession();
    fetchLibraryDashboardSummary(session, { sub_institute_id: session.subInstituteId, syear: session.academicYearId, user_id: session.userId }, controller.signal)
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(friendlyError(err, "We couldn't load the library summary."));
      });
    return () => controller.abort();
  }, []);

  const open = (
    <a href="/library/dashboard" className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 outline-none hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500/40">
      Open library <ArrowUpRight size={13} aria-hidden />
    </a>
  );

  return (
    <Panel title="Library at a glance" description="Books and circulation this academic year" icon={BookOpen} action={open} flush>
      {error ? (
        <p className="p-5 text-sm text-slate-500">{error}</p>
      ) : !data ? (
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 divide-x divide-y divide-slate-100 border-b border-slate-100 sm:grid-cols-4 sm:divide-y-0">
            {[
              { label: 'Book titles', value: data.summary.total_titles, icon: BookOpen },
              { label: 'Copies', value: data.summary.total_items, icon: Package },
              { label: 'Currently issued', value: data.summary.currently_issued, icon: ClipboardCheck },
              { label: 'Overdue', value: data.summary.overdue, icon: TriangleAlert },
            ].map((s) => (
              <div key={s.label} className="px-5 py-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-slate-500"><s.icon size={13} aria-hidden /> {s.label}</dt>
                <dd className="mt-1 flex items-center gap-2 text-xl font-semibold tabular-nums text-slate-900">
                  {num(s.value)}
                  {s.label === 'Overdue' && s.value > 0 && <Pill tone="act">Follow up</Pill>}
                </dd>
              </div>
            ))}
          </dl>
          {data.recent_issues.length === 0 ? (
            <EmptyNote icon={BookOpen}>No books have been issued this academic year.</EmptyNote>
          ) : (
            <RowList icon={BookOpen} rows={data.recent_issues.slice(0, 5).map((r) => ({ id: r.id, title: r.book_title, detail: r.student_name, trailing: `Due ${formatRelativeDay(r.due_date)}` }))} />
          )}
        </>
      )}
    </Panel>
  );
}

const HERO_BTN = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:opacity-50';

function HeroFrame({
  roleLabel, title, insight, loadedAt, busy, onRefresh, customize, tools, children,
}: {
  roleLabel?: string; title: string; insight?: string; loadedAt: Date | null; busy: boolean; onRefresh: () => void; customize?: React.ReactNode; tools?: React.ReactNode; children?: React.ReactNode;
}) {
  const now = loadedAt ?? new Date();
  const academicYear = getDashboardSession().academicYearId;
  return (
    <Hero
      eyebrow={
        <>
          {roleLabel && <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-100">{roleLabel}</span>}
          <span>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          {academicYear && <span aria-hidden className="text-slate-300">·</span>}
          {academicYear && <span>Academic year {academicYear}</span>}
        </>
      }
      title={title}
      insight={insight}
      actions={
        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
          {tools}
          {loadedAt && <span className="hidden text-xs text-slate-400 sm:inline">Updated {loadedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>}
          <button type="button" onClick={onRefresh} disabled={busy} aria-label="Refresh dashboard" title="Refresh" className={`${HERO_BTN} w-9 px-0`}>
            <RefreshCw size={15} className={busy ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden />
          </button>
          {customize}
        </div>
      }
    >
      {children}
    </Hero>
  );
}

/** Downloads what is on screen as a CSV, so a trustee can open it in Excel. */
function downloadCsv(filename: string, rows: string[][]) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- dashboard ---------- */

const PERIOD_OPTIONS: Array<{ id: WorkspacePeriod; label: string }> = [
  { id: 'today', label: 'Today' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' },
];

type GroupStatus = 'idle' | 'loading' | 'done' | 'error';
type GroupStatuses = Record<WidgetGroup, GroupStatus>;
const IDLE_GROUPS: GroupStatuses = { top: 'idle', focus: 'idle', work: 'idle', performance: 'idle', history: 'idle' };

/** What each lazily loaded part is called in a "couldn't load …" message. */
const LAZY_LABEL: Record<LazyGroupName, string> = { work: 'your lists', performance: 'the charts', history: 'your history' };

/**
 * Mounted only once the server has named the role, so the user's saved show/hide choices are read
 * under the right key (`home.<role>`) — never under a placeholder that would flash hidden widgets.
 */
function RoleWorkspaceView({
  data, groups, onNeed, onNeedAll, loadedAt, refreshing, onRefresh, onPeriod, onFilter, extra,
}: {
  data: RoleWorkspaceSummary; groups: GroupStatuses; onNeed: (group: WidgetGroup) => void; onNeedAll: () => Promise<RoleWorkspaceWidgets>;
  loadedAt: Date | null; refreshing: boolean; onRefresh: () => void; onPeriod: (p: WorkspacePeriod) => void; onFilter: (standardId: number) => void; extra?: React.ReactNode;
}) {
  const { user } = useAuth();
  const drill = useDrill();
  const layout = ROLE_LAYOUTS[data.role] ?? ROLE_LAYOUTS.workspace;
  const widgets = useMemo(() => widgetsFor(layout, data.widgets), [layout, data.widgets]);
  const prefs = useDashboardPreferences(`home.${data.role}`, widgets);
  // Widgets this user asked the assistant for. A failure to load them leaves the dashboard as it was.
  const [custom, setCustom] = useState<CustomWidget[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetchCustomWidgets(getDashboardSession(), controller.signal).then((r) => setCustom(r.widgets ?? [])).catch(() => undefined);
    return () => controller.abort();
  }, [data.role]);
  // "More like this": click a figure and the related figures of its subject open underneath, one subject under the other.
  // Each figure or panel has its own place ("anchor") for its open subjects. They live in a small store outside this component,
  // so a click re-renders only that place and not the whole dashboard.
  const toggleExplore = exploreStore.toggle;
  /** The subject of a figure or panel, but only when this role has something to open for it (otherwise a click does what it always did). */
  const exploreTopicOf = (key: string) => {
    const topic = topicOfKey(key);
    return topic && (data.explore_topics ?? []).includes(topic) ? topic : undefined;
  };
  const stackFor = (anchor: string) => <ExploreSlot anchor={anchor} />;
  useEffect(() => () => exploreStore.clear(), []);
  const w = data.widgets;
  const period = data.period ?? 'today';
  const firstName = (user?.name || '').trim().split(/\s+/)[0];
  const hasPeriod = Boolean(w.fees_period || w.admissions_period || w.visitors_period);

  // Per-person, per-browser choices: attendance alert limit and panel order.
  const [target, setTarget] = useState<number>(() => {
    try {
      const n = Number(window.localStorage.getItem('dash-att-target'));
      return Number.isFinite(n) && n >= 50 && n <= 100 ? n : DEFAULT_ATTENDANCE_TARGET;
    } catch {
      return DEFAULT_ATTENDANCE_TARGET;
    }
  });
  const changeTarget = (n: number) => {
    setTarget(n);
    try { window.localStorage.setItem('dash-att-target', String(n)); } catch { /* not remembered */ }
  };
  const order = usePanelOrder(`dash-order:${data.role}:${user?.email ?? 'me'}`);
  const [dragging, setDragging] = useState<string | null>(null);

  const figures = (keys: KpiKey[]) => keys.flatMap((key) => {
    if (!prefs.isVisible(`kpi.${key}`)) return [];
    const def: KpiDef = KPIS[key];
    const fig = def.figure(w, period);
    return fig ? [{ key, def, fig, label: def.title ? def.title(w, period) : def.label }] : [];
  });

  const primaryFigs = figures(layout.primary);
  const glanceFigs = figures(layout.glance);

  // A figure opens its subject's related figures; the full screen it used to open directly stays one click away inside.
  /** Wrap a card so a click on it (not on a control inside it) opens "more like this" right under it. A tile can name its own subject with data-explore. */
  const explorable = (anchor: string, defaultTopic: string | undefined, node: React.ReactNode) => (
    <>
      <div
        title="Click for related figures"
        className="cursor-pointer"
        onMouseOver={(e) => {
          const topic = (e.target as HTMLElement).closest('[data-explore]')?.getAttribute('data-explore') || defaultTopic;
          if (topic) void prefetchRelated(topic).catch(() => undefined);
        }}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, a, input, select, textarea, summary, label, [role=tab], [role=button]')) return;
          const topic = target.closest('[data-explore]')?.getAttribute('data-explore') || defaultTopic;
          if (topic) toggleExplore(anchor, topic);
        }}
      >{node}</div>
      {stackFor(anchor)}
    </>
  );

  const figureClick = (anchor: string, key: string, screens: readonly string[] | undefined) => {
    const open = drill(screens);
    const topic = exploreTopicOf(key);
    return topic ? () => toggleExplore(anchor, topic, open) : open;
  };

  // "More like this" is fetched when the pointer reaches a figure (see `explorable`), not for every headline subject at load:
  // those extra calls competed with the dashboard's own for the first seconds after sign-in.

  const hero = primaryFigs.map(({ key, def, fig, label }) => (
    <HeroStat
      key={key} label={label} icon={def.icon} value={fig.value} context={fig.context} spark={fig.spark} sparkLabel={fig.sparkLabel}
      delta={fig.delta ? <Delta direction={fig.delta.direction} tone={fig.delta.tone}>{fig.delta.text}</Delta> : undefined}
      onClick={figureClick('hero', key, def.drill)}
    />
  ));
  const glanceItems = glanceFigs.map(({ key, def, fig, label }) => ({ key, label, value: fig.value, icon: def.icon, onClick: figureClick('glance', key, def.drill) }));

  const main: React.ReactNode[] = [];
  const mid: React.ReactNode[] = [];
  const side: React.ReactNode[] = [];
  const on = (k: ChartKey) => layout.charts.includes(k) && prefs.isVisible(`chart.${k}`);

  const showAttendance = on('attendance_trend');
  const showFees = on('fee_trend');
  if ((showAttendance && w.attendance_trend) || (showFees && w.fee_trend)) {
    main.push(<TrendPanel key="trends" w={w} show={{ attendance: showAttendance, fees: showFees }} />);
  }

  if (on('fees_overview') && data.can_see_fees) mid.push(<FeesOverviewPanel key="fees-overview" openReport={drill(['fees defaulter report'])} />);

  if (on('class_attendance') && w.class_attendance) {
    const ca = w.class_attendance;
    mid.push(
      <Panel key="class-att" title="Attendance by class" description={ca.date ? `Lowest first · ${shortDate(ca.date)}` : 'Lowest first'} icon={CalendarCheck}>
        {ca.rows.length === 0
          ? <EmptyNote icon={CalendarCheck}>No class has marked attendance in the last 30 days.</EmptyNote>
          : <RateBars rows={ca.rows.map((r) => ({ label: r.standard_name, rate: r.rate ?? 0, detail: `${num(r.present)} of ${num(r.present + r.absent)}` }))} />}
      </Panel>,
    );
  }
  if (on('fees_month') && w.fees_month) mid.push(<FeesMonthPanel key="fees-month" data={w.fees_month} />);
  if (on('admission_funnel') && w.admission_funnel) {
    const f = w.admission_funnel;
    mid.push(
      <Panel key="funnel" title="Admission pipeline" description="Enquiry to admitted" icon={Filter}>
        <Funnel steps={[{ label: 'Enquiries', value: f.enquiries }, { label: 'Registered', value: f.registered }, { label: 'Admitted', value: f.admitted }]} />
      </Panel>,
    );
  }
  if (on('exam_results') && w.exam_results) mid.push(<ExamResultsPanel key="exam-results" data={w.exam_results} />);
  if (on('gender_split') && w.gender_split) mid.push(<GenderPanel key="gender" data={w.gender_split} />);

  if (on('homework_rate') && w.homework_rate) mid.push(<HomeworkPanel key="homework" data={w.homework_rate} />);
  if (on('parent_msg_age') && w.parent_msg_age) mid.push(<ParentWaitPanel key="parent-age" data={w.parent_msg_age} />);
  if (on('task_aging') && w.task_aging) mid.push(<TaskAgePanel key="task-age" data={w.task_aging} />);
  if (on('strength_changes') && w.strength_changes) mid.push(<StrengthPanel key="strength" data={w.strength_changes} />);
  if (on('transport_summary') && w.transport_summary) mid.push(<TransportPanel key="transport" data={w.transport_summary} />);
  if (on('hostel_summary') && w.hostel_summary) mid.push(<HostelPanel key="hostel" data={w.hostel_summary} />);
  if (on('teaching_impact') && w.teaching_impact) mid.push(<ImpactPanel key="impact" data={w.teaching_impact} />);
  if (on('class_mastery') && w.class_mastery) mid.push(<ClassMasteryPanel key="class-mastery" data={w.class_mastery} />);
  if (on('my_mastery') && w.my_mastery) mid.push(<MyMasteryPanel key="my-mastery" data={w.my_mastery} />);
  if (on('my_streak') && w.my_streak) mid.push(<StreakPanel key="streak" data={w.my_streak} />);

  if (on('students_by_class') && w.students_by_class) {
    const rows = w.students_by_class;
    mid.push(
      <Panel key="by-class" title="Students by class" description="Current enrollment distribution" icon={GraduationCap}>
        {rows.length === 0 ? <EmptyNote icon={GraduationCap}>No enrollment data yet.</EmptyNote> : <BarList rows={rows.map((r) => ({ label: r.standard_name, value: Number(r.students) }))} />}
      </Panel>,
    );
  }

  if (layout.module === 'library' && prefs.isVisible('panel.library')) main.push(<LibraryPanel key="library" />);

  layout.lists.forEach((key, i) => {
    if (!prefs.isVisible(`panel.${key}`)) return;
    const def = LISTS[key];
    const rows = def.rows(w);
    if (!rows) return;
    const panel = (
      <Panel key={key} title={def.title} description={typeof def.description === 'function' ? def.description(w) : def.description} icon={def.icon} flush>
        {rows.length === 0 ? <EmptyNote icon={def.icon}>{def.empty}</EmptyNote> : <RowList rows={rows} icon={def.icon} />}
      </Panel>
    );
    // With no chart or module panel to lead the main column, the first list takes it.
    (i === 0 && main.length === 0 && mid.length === 0 ? main : side).push(panel);
  });

  if (prefs.isVisible('panel.quick_actions') && layout.actions.length > 0)
    side.unshift(
      <Panel key="quick" title="Quick actions" description="Shortcuts for your role" icon={Zap} className="print:hidden">
        <RoleQuickActions ids={layout.actions} />
      </Panel>,
    );

  const attentionList = attentionFor(w, target);
  const signals = w.signals ?? null;
  const topSignal = signals?.items[0] ?? null;
  const loop = w.intelligence_loop ?? null;
  const audience = layout.audience ?? null;
  const isBoard = audience === 'trustee';
  const [detailOpen, setDetailOpen] = useState(false);
  // A printed board pack should carry the detail too, not just the summary.
  useEffect(() => {
    const open = () => {
      setDetailOpen(true);
      void onNeedAll(); // best effort: the Print button below waits for it, Ctrl+P cannot
    };
    window.addEventListener('beforeprint', open);
    return () => window.removeEventListener('beforeprint', open);
  }, [onNeedAll]);
  const insights = w.support_students ?? w.my_insights ?? null;
  const topInsight = insights?.items[0] ?? null;
  const highInsights = insights?.items.filter((i) => i.severity === 'high').length ?? 0;
  const openWorkspace = drill(['intelligence workspace', 'signals', 'executive dashboard']);
  const goIntel = () => document.getElementById('my-intelligence')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const criticalSignals = signals?.by_severity?.critical ?? 0;
  const highSignals = signals?.by_severity?.high ?? 0;

  // My priorities: what is urgent, then what needs a decision or an action. Built from the same figures as the rest of the page.
  const toPriority = (a: AttentionDef): PriorityItem => ({ key: a.key, text: a.text, count: a.count, display: a.display, onClick: drill(a.drill) });
  const urgent: PriorityItem[] = [
    ...attentionList.filter((a) => a.tone === 'act').map(toPriority),
    ...(audience === 'teacher' && highInsights > 0 ? [{ key: 'support-high', text: highInsights === 1 ? 'student needs support urgently' : 'students need support urgently', count: highInsights, onClick: goIntel }] : []),
    ...(criticalSignals > 0 ? [{ key: 'critical-signal', text: criticalSignals === 1 ? 'critical signal needs a decision' : 'critical signals need a decision', count: criticalSignals, onClick: goIntel }] : []),
  ];
  const action: PriorityItem[] = [
    ...attentionList.filter((a) => a.tone !== 'act').map(toPriority),
    ...(loop && loop.awaiting_decision > 0 ? [{ key: 'recommendations', text: 'recommendations are waiting for a decision', count: loop.awaiting_decision, onClick: openWorkspace }] : []),
  ];

  const customize = prefs.ready ? (
    <>
      <DashboardAssistant panels={widgets} hidden={prefs.hidden} onSetHidden={prefs.save} onWidgets={setCustom} />
      <CustomizeDashboard widgets={widgets} {...prefs.customizeProps} className="!h-9 bg-white shadow-sm" />
    </>
  ) : undefined;
  const isQuick = (node: React.ReactNode) => React.isValidElement(node) && node.key === 'quick';
  const keyed = [...main, ...side.filter(isQuick), ...mid, ...side.filter((node) => !isQuick(node))]
    .map((node, i) => ({ node, key: String((node as React.ReactElement).key ?? i) }));
  const PERFORMANCE = new Set(['trends', 'fees-overview', 'class-att', 'fees-month', 'funnel', 'exam-results', 'gender', 'by-class', 'homework', 'parent-age', 'task-age', 'strength', 'transport', 'hostel', 'impact', 'class-mastery', 'my-mastery', 'streak']);
  const forSection = (name: 'work' | 'performance') => order.arrange(keyed.filter((x) => (PERFORMANCE.has(x.key) ? 'performance' : 'work') === name));
  const workPanels = forSection('work');
  const performancePanels = forSection('performance');

  const historyNode = w.history && prefs.isVisible('panel.history') ? (
    <Panel key="history" title="Decisions and results" description="What was decided, and what came of it" icon={History} flush>
      {w.history.length === 0 ? <HistoryEmpty /> : <RowList rows={historyRows(w.history, formatRelativeDay)} icon={History} />}
    </Panel>
  ) : null;

  const showIntel = Boolean(signals || insights) && prefs.isVisible('panel.signals');
  const settled = (g: WidgetGroup) => groups[g] === 'done' || groups[g] === 'error';
  const focusReady = settled('focus');
  // Only say "nothing to show" once every part of the page has had its turn, or a part still on its way would be reported as empty.
  const nothing = hero.length === 0 && glanceItems.length === 0 && keyed.length === 0 && !showIntel && !historyNode
    && focusReady && LAZY_GROUPS.every(settled);

  // Tell the assistant what is on screen, so "why is attendance low?" can be answered from these figures.
  const selectedClass = data.standards.find((c) => c.id === data.standard_id)?.name;
  useRegisterPageAiContext({
    pageTitle: `${data.label} dashboard`,
    pageType: 'dashboard',
    filters: selectedClass ? { class: selectedClass, period } : { period },
    metrics: [...primaryFigs, ...glanceFigs].slice(0, 12).map((f) => ({ key: f.key, label: f.label, value: f.fig.value, trend: f.fig.delta?.text })),
    records: signals?.items.map((x) => ({ signal: x.title, severity: x.severity, topic: x.topic, confidence: x.confidence, evidence: x.evidence }))
      ?? insights?.items.map((x) => ({ insight: x.title, severity: x.severity, why: x.why })),
    recordCount: signals?.total ?? insights?.total,
    availableActions: ['Explain a signal', 'Investigate a signal', 'Decide what to do', 'Draft an instruction', 'Change period', 'Filter by class', 'Download CSV', 'Print'],
  });

  const exportCsv = async () => {
    // The file should hold the whole dashboard, including the parts the user has not scrolled to yet.
    const all = await onNeedAll();
    const rows: string[][] = [['Section', 'Item', 'Value', 'Detail']];
    for (const f of [...primaryFigs, ...glanceFigs]) rows.push(['Figures', f.label, f.fig.value, [f.fig.delta?.text, f.fig.context].filter(Boolean).join(' — ')]);
    for (const a of attentionList) rows.push(['Needs attention', a.text, a.display ?? String(a.count), '']);
    for (const x of all.signals?.items ?? []) rows.push(['Signals', x.title, x.severity, [x.why, x.recommendation?.title].filter(Boolean).join(' — ')]);
    for (const x of all.progress ?? []) rows.push(['Progress', x.label, `${x.value}%`, x.detail]);
    for (const key of layout.lists) {
      const def = LISTS[key];
      for (const r of def.rows(all) ?? []) rows.push([def.title, r.title, r.badge?.text ?? '', r.detail ?? '']);
    }
    if (all.attendance_trend) for (const r of all.attendance_trend) rows.push(['Attendance trend', r.date, r.rate == null ? '' : `${r.rate}%`, `${r.present} present, ${r.absent} absent`]);
    if (all.fee_trend) for (const r of all.fee_trend) rows.push(['Fee trend', r.date, String(r.amount), '']);
    downloadCsv(`${data.role}-dashboard-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const printAll = async () => {
    await onNeedAll();
    // Let React draw what just arrived before the browser takes its snapshot.
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.print();
  };

  const tools = (
    <>
      {data.can_find_student && <StudentFinder openSearch={drill(['search/edit student'])} />}
      {data.standards.length > 0 && w.students_total != null && (
        <label className="inline-flex items-center">
          <span className="sr-only">Show one class</span>
          <select
            value={data.standard_id}
            onChange={(e) => onFilter(Number(e.target.value))}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
          >
            <option value={0}>All classes</option>
            {data.standards.map((c) => <option key={c.id} value={c.id}>Class {c.name}</option>)}
          </select>
        </label>
      )}
      {hasPeriod && <Segmented label="Period" value={period} onChange={onPeriod} options={PERIOD_OPTIONS} />}
      {w.attendance_today && <AlertLimit value={target} onChange={changeTarget} />}
      {order.custom && <button type="button" onClick={order.reset} className={HERO_BTN} title="Put the panels back in their original order"><RotateCcw size={15} aria-hidden /> <span className="hidden md:inline">Reset layout</span></button>}
      <button type="button" onClick={() => void exportCsv()} className={HERO_BTN} title="Download these figures as a CSV file"><Download size={15} aria-hidden /> <span className="hidden md:inline">CSV</span></button>
      <button type="button" onClick={() => void printAll()} className={HERO_BTN} title="Print, or save as PDF"><Printer size={15} aria-hidden /> <span className="hidden md:inline">Print</span></button>
    </>
  );

  // Panels flow into as many columns as the width allows (about 28rem each), so the layout follows the
  // window, browser zoom and big monitors without any breakpoint to maintain.
  const columns = (items: Array<{ node: React.ReactNode; key: string }>, movable = true) => {
    const keys = items.map((x) => x.key);
    return (
      <MasonryColumns>
        {items.map(({ node, key }) => {
          const topic = exploreTopicOf(key);
          // Anywhere on the panel that is not itself a control opens more like it, right under the panel.
          const shown = topic ? explorable(key, topic, node) : node;
          return movable
            ? <MovablePanel key={key} id={key} keys={keys} dragging={dragging} setDragging={setDragging} move={order.move} nudge={order.nudge}>{shown}</MovablePanel>
            : <div key={key} className="mb-4 break-inside-avoid">{shown}</div>;
        })}
      </MasonryColumns>
    );
  };

  const sections: Record<'intelligence' | 'work' | 'performance' | 'history', React.ReactNode> = {
    intelligence: showIntel ? (
      <SectionBlock
        key="intelligence" id="my-intelligence" icon={BrainCircuit} title="My intelligence"
        subtitle={audience === 'student'
          ? 'Things in your own record that are worth acting on, and exactly what to do about each'
          : audience === 'teacher'
            ? 'Students who need support, with the reasons and a next step — and what the school’s systems have noticed about teaching'
            : isBoard
              ? 'Material risks only — high and critical findings from the school’s own data'
              : 'What the system noticed that matters to your role — ranked by severity, confidence and whether someone is already acting on it'}
        badge={signals && criticalSignals + highSignals > 0 ? <Pill tone="act">{num(criticalSignals + highSignals)} critical or high</Pill> : highInsights > 0 ? <Pill tone="act">{num(highInsights)} urgent</Pill> : undefined}
      >
        {loop && <LoopStrip loop={loop} />}
        {insights && (
          insights.items.length === 0
            ? <div className={`${SURFACE} mb-4`}><EmptyNote icon={BrainCircuit}>{audience === 'student' ? 'Nothing needs your attention. Keep it up.' : 'None of your students is flagged right now.'}</EmptyNote></div>
            : (
              <div className="mb-4 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,30rem),1fr))]">
                {insights.items.map((x) => <InsightCard key={x.id} s={x} audience={audience === 'student' ? 'student' : 'teacher'} onCall={x.phone ? <a href={`tel:${x.phone.replace(/[^0-9+]/g, '')}`} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"><Phone size={11} aria-hidden /> Call parent</a> : undefined} />)}
              </div>
            )
        )}
        {insights && insights.total > insights.items.length && <p className="mb-4 -mt-2 text-xs text-slate-500">Showing the {insights.items.length} with the most reasons, of {num(insights.total)}.</p>}
        {signals && signals.items.length > 0 && (
          <>
            {insights && <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Wider school signals</p>}
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,34rem),1fr))]">{signals.items.map((x) => <SignalCard key={x.id} s={x} open={openWorkspace} canAssign={data.can_assign_followup} onAssigned={onRefresh} />)}</div>
            {signals.total > signals.items.length && <p className="mt-2 text-xs text-slate-500">Showing the {signals.items.length} most important of {num(signals.total)}.</p>}
          </>
        )}
        {signals && signals.items.length === 0 && !insights && <div className={SURFACE}><EmptyNote icon={BrainCircuit}>No signal needs your attention right now.</EmptyNote></div>}
      </SectionBlock>
    ) : null,
    work: workPanels.length > 0 ? (
      <SectionBlock key="work" id="my-work" icon={Briefcase} title="My work" subtitle="What you need to do, follow up or know today">{columns(workPanels)}</SectionBlock>
    ) : null,
    performance: performancePanels.length > 0 ? (
      <SectionBlock key="performance" id="my-performance" icon={Gauge} title="My performance" subtitle="How things are going, with the trend and the comparison">{columns(performancePanels)}</SectionBlock>
    ) : null,
    history: historyNode ? (
      <SectionBlock key="history" id="my-history" icon={History} title="My history" subtitle="What was decided and what came of it">{columns([{ node: historyNode, key: 'history' }], false)}</SectionBlock>
    ) : null,
  };
  // With something urgent, intelligence leads. Otherwise the day's work and performance come first.
  const sequence: Array<keyof typeof sections> = urgent.length > 0 ? ['intelligence', 'work', 'performance', 'history'] : ['work', 'performance', 'intelligence', 'history'];

  // Lists, charts and history are fetched when the user scrolls near them. Where a role has no lists or no charts at all,
  // or for history (which many roles do not have), the placeholder stays invisible so no empty box is left behind.
  const show = (name: keyof typeof sections) => {
    if (name === 'intelligence') return sections.intelligence;
    const quiet = name === 'history' || (name === 'work' && layout.lists.length === 0 && !layout.module) || (name === 'performance' && layout.charts.length === 0);
    return (
      <LazyGroup key={name} status={groups[name]} onNear={() => onNeed(name)} label={LAZY_LABEL[name]} quiet={quiet}>
        {sections[name]}
      </LazyGroup>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[2200px] flex-1 px-1 pb-8 sm:px-2">
      <HeroFrame
        roleLabel={data.label}
        title={`${greeting(loadedAt ?? new Date())}${firstName ? `, ${firstName}` : ''}`}
        insight={insightFor(w, layout.subtitle)}
        loadedAt={loadedAt} busy={refreshing} onRefresh={onRefresh} customize={customize} tools={tools}
      >
        {prefs.ready ? hero : undefined}
      </HeroFrame>
      {prefs.ready && stackFor('hero')}

      {/* Wait for the user's layout too, so hidden widgets never flash in. */}
      {!prefs.ready && <PremiumSkeleton />}
      {prefs.ready && !prefs.hasVisible() && <AllWidgetsHiddenNotice />}

      {prefs.ready && (
        <div className="space-y-5">
          <AskBar
            suggestions={ASK[data.role] ?? ASK.workspace}
            placeholder={audience === 'student' ? 'Ask about your learning, homework or progress…' : audience === 'teacher' ? 'Ask about your classes, students or pending work…' : undefined}
          />

          {/* Priorities and intelligence need a second request; until it lands, a placeholder stops "nothing urgent" being claimed too early. */}
          {!focusReady && <div aria-busy="true" aria-label="Loading priorities"><PanelsSkeleton height="h-44" /></div>}
          {groups.top === 'error' && <DashboardError message="We couldn't load the headline figures." onRetry={() => onNeed('top')} />}
          {groups.focus === 'error' && <DashboardError message="We couldn't load your priorities and insights." onRetry={() => onNeed('focus')} />}

          {focusReady && !isBoard && prefs.isVisible('panel.focus') && (
            <div className="grid items-stretch gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
              <PrioritiesCard urgent={urgent} action={action} />
              {w.progress && <ProgressCard items={w.progress} attendanceTarget={target} />}
              {audience === 'teacher' && insights && <TopInsightCard s={topInsight} total={insights.total} title="Who needs me first" description="students need support" seeAll={goIntel} />}
              {audience === 'student' && <NextStepCard next={w.my_next ?? null} />}
              {!audience && signals && <TopSignalCard s={topSignal} total={signals.total} seeAll={goIntel} />}
            </div>
          )}

          <CustomWidgetsSection widgets={custom} onChange={setCustom} />
          {isBoard && w.health && explorable('health', undefined, <HealthCard indicators={w.health} canSet={data.can_set_targets} onSaved={onRefresh} yearCompare={w.year_compare} />)}
          {isBoard && (w.decisions_for_me || w.management_delivery) && (
            <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,30rem),1fr))]">
              {w.decisions_for_me && <div>{explorable('decisions', 'communication', <DecisionsCard data={w.decisions_for_me} open={openWorkspace} canDecide={data.can_decide} onDecided={onRefresh} />)}</div>}
              {(w.management_delivery || w.payroll) && (
                <div className="space-y-4">
                  {w.management_delivery && explorable('delivery', 'communication', <DeliveryCard data={w.management_delivery} />)}
                  {w.payroll && explorable('payroll', 'staff', <PayrollCard data={w.payroll} />)}
                </div>
              )}
            </div>
          )}
          {!isBoard && w.payroll && <PayrollCard data={w.payroll} />}
          {isBoard && sections.intelligence}
          {isBoard && w.data_trust && <TrustCard data={w.data_trust} />}

          {isBoard ? (
            <section aria-label="Operational detail" className="pt-1">
              <button
                type="button" onClick={() => setDetailOpen((o) => !o)} aria-expanded={detailOpen}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-900/[0.08] outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-indigo-500/40 print:hidden"
              >
                {detailOpen ? 'Hide' : 'Show'} operational detail
                <span className="text-xs font-normal text-slate-400">attendance, fees, admissions, results, transport, hostel</span>
              </button>
              {detailOpen && (
                <div className="mt-4 space-y-5">
                  {glanceItems.length > 0 && <>{<StatStrip items={glanceItems} />}{stackFor('glance')}</>}
                  {show('work')}
                  {show('performance')}
                  {show('history')}
                </div>
              )}
            </section>
          ) : (
            <>
              {glanceItems.length > 0 && <>{<StatStrip items={glanceItems} />}{stackFor('glance')}</>}
              {focusReady && sequence.map((name) => show(name))}
            </>
          )}

          {extra && (
            <SectionBlock id="my-learning" icon={Compass} title={data.role === 'teacher' ? 'My scheduled lessons' : 'My learning path'} subtitle={data.role === 'teacher' ? 'Lessons on the timetable and the homework proposed from them' : 'Your adaptive learning, chapter by chapter'}>
              {/* The learning path fetches its own data, so it starts only when the user gets near it. */}
              <LazyMount>{extra}</LazyMount>
            </SectionBlock>
          )}

          {nothing && prefs.hasVisible() && <div className={SURFACE}><EmptyNote icon={History}>There is nothing to show for your role yet.</EmptyNote></div>}
        </div>
      )}
    </div>
  );
}

export default function RoleWorkspaceDashboard({ renderExtra }: { renderExtra?: (role: string) => React.ReactNode } = {}) {
  const { user, logout } = useAuth();
  const [data, setData] = useState<RoleWorkspaceSummary | null>(null);
  const [groups, setGroups] = useState<GroupStatuses>(IDLE_GROUPS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  // Staged loading (see workspace-groups.ts). These are read inside event handlers and replies, never during render.
  const query = useRef<{ period: WorkspacePeriod; standardId: number }>({ period: 'today', standardId: 0 });
  /** Bumped whenever the question changes (new period, class, refresh) or the page goes away, so a late reply to an old question is dropped. */
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const inflight = useRef<Partial<Record<WidgetGroup, Promise<void>>>>({});
  /** Lazy parts the user has scrolled to; they are fetched again on refresh. */
  const asked = useRef<Set<WidgetGroup>>(new Set());
  const widgets = useRef<RoleWorkspaceWidgets>({});

  const fetchGroup = useCallback((group: WidgetGroup): Promise<void> => {
    const mine = generation.current;
    const { period, standardId } = query.current;
    // A part already on screen keeps showing while it is fetched again, instead of dropping back to a placeholder.
    setGroups((g) => (g[group] === 'done' ? g : { ...g, [group]: 'loading' }));
    return fetchRoleWorkspace(getDashboardSession(), controller.current?.signal, period, standardId, WORKSPACE_GROUPS[group])
      .then((payload) => {
        if (mine !== generation.current) return;
        widgets.current = { ...widgets.current, ...payload.widgets };
        setData({ ...payload, widgets: widgets.current });
        if (group === 'top') setLoadedAt(new Date());
        setLoading(false);
        setGroups((g) => ({ ...g, [group]: 'done' }));
      })
      .catch((err: Error) => {
        if (mine !== generation.current) return;
        delete inflight.current[group]; // so asking for it again tries again
        setLoading(false);
        // The stored session is gone/invalid — "Try again" would hit the same empty session.
        if (err instanceof DashboardAuthError) {
          setError('Your session has expired. Signing you out...');
          logout();
          return;
        }
        setError(friendlyError(err, "We couldn't load the dashboard. Please try again."));
        setGroups((g) => ({ ...g, [group]: 'error' }));
      });
  }, [logout]);

  /** Fetch one part of the page, once; asking again while it is running or done returns the same job. */
  const requestGroup = useCallback((group: WidgetGroup): Promise<void> => {
    const running = inflight.current[group];
    if (running) return running;
    asked.current.add(group);
    const job = fetchGroup(group);
    inflight.current[group] = job;
    return job;
  }, [fetchGroup]);

  /** Every lazy part, for CSV and print. Resolves with all the figures gathered so far. */
  const requestAll = useCallback(async () => {
    await Promise.all(LAZY_GROUPS.map((g) => requestGroup(g)));
    return widgets.current;
  }, [requestGroup]);

  const load = useCallback((mode: 'initial' | 'refresh' = 'initial', nextPeriod: WorkspacePeriod = query.current.period, nextStandard: number = query.current.standardId) => {
    generation.current += 1;
    const mine = generation.current;
    controller.current?.abort();
    controller.current = new AbortController();
    query.current = { period: nextPeriod, standardId: nextStandard };
    if (mode === 'initial') {
      setLoading(true);
      asked.current = new Set();
      widgets.current = {};
      setGroups(IDLE_GROUPS);
    } else {
      setRefreshing(true);
    }
    setError(null);
    inflight.current = {};
    // The headline figures and the priorities are fetched at once, in parallel, so the first does not wait for the second.
    // Parts the user has already scrolled to are fetched again too, so everything on screen follows the new period or class.
    const wanted: WidgetGroup[] = ['top', 'focus', ...LAZY_GROUPS.filter((g) => asked.current.has(g))];
    const jobs = wanted.map((g) => {
      const job = fetchGroup(g);
      inflight.current[g] = job;
      return job;
    });
    void Promise.all(jobs).finally(() => {
      if (mine === generation.current) setRefreshing(false);
    });
  }, [fetchGroup]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load('initial', 'today', 0);
    const live = controller;
    const stamp = generation;
    return () => {
      stamp.current += 1; // anything still on its way is for a page that is gone
      live.current?.abort();
    };
    // Only on mount; later changes go through changePeriod / the refresh button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changePeriod = (p: WorkspacePeriod) => load('refresh', p, query.current.standardId);
  const changeFilter = (id: number) => load('refresh', query.current.period, id);

  if (data) {
    // key=role: a different role (e.g. after switching profile) remounts and re-reads its own saved layout.
    return (
      <RoleWorkspaceView
        key={data.role} data={data} groups={groups} onNeed={requestGroup} onNeedAll={requestAll}
        loadedAt={loadedAt} refreshing={refreshing} onRefresh={() => load('refresh')} onPeriod={changePeriod} onFilter={changeFilter} extra={renderExtra?.(data.role)}
      />
    );
  }

  const firstName = (user?.name || '').trim().split(/\s+/)[0];
  return (
    <div className="mx-auto w-full max-w-[2200px] flex-1 px-1 pb-8 sm:px-2">
      <HeroFrame title={`${greeting(new Date())}${firstName ? `, ${firstName}` : ''}`} insight={ROLE_LAYOUTS.workspace.subtitle} loadedAt={null} busy={loading} onRefresh={() => load('initial')} />
      {loading && <PremiumSkeleton />}
      {!loading && error && <DashboardError message={error} onRetry={() => load('initial')} />}
    </div>
  );
}
