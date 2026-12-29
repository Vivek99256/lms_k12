'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck, Bell, BookOpen, Bot, Boxes, CalendarClock, ChartLine, ChevronDown,
  CirclePlus, ClipboardCheck, FileClock, FileText, GitMerge, GraduationCap, LayoutDashboard,
  LayoutTemplate, Lightbulb, LogOut, Map as MapIcon, Menu, MessageSquareText,
  MessagesSquare, Plug, Rocket, Server, Share2, Shield, ShieldCheck,
  Network, Smartphone, Upload, UserPlus, Waypoints, Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { publishSelectedAcademicYear } from '@/lib/academic-year';
import { useRouter } from 'next/navigation';
import HeaderMenuSearch from '@/app/components/HeaderMenuSearch';
import NotificationBell from '@/app/components/NotificationBell';
import type { MenuItem } from '@/app/data/menuItems';
import type { MenuSearchEntry } from '@/app/data/menuSearch';
import { AI_CAPABILITIES, capabilityHref } from '@shared/ai-intelligence-core';
import { canAccessDocuments } from '@/app/documents/_lib/document-access';
import { canManageRoleAccess } from '@/app/general/role_access/access';
import { LATEST_VERSION } from '@/lib/docs/docs-types';

const platformServicesItems = [
  'RBAC',
  'Workflow',
  'Notification',
  // 'Template',
  'Scheduler',
  'Document',
  'Integration',
  'Audit',
  'Event Bus',
  'Version Docs',
] as const;

/**
 * The glyph each entry wears in the dropdown, so its cards read the same way the
 * sidebar's Level 2 cards do — icon chip, label, one card per destination.
 *
 * These lists are hard-coded in this file rather than served from
 * `tblmenumaster`, so unlike the sidebar there is no `icon` column to resolve;
 * the mapping lives beside the list it describes. A label with no entry here
 * falls back to its own initial, which is what the sidebar does for an
 * unresolvable icon — a missing glyph never costs the row its shape.
 */
const platformServicesIcons: Record<string, LucideIcon> = {
  'RBAC': ShieldCheck,
  'Workflow': Workflow,
  'Notification': Bell,
  'Template': LayoutTemplate,
  'Scheduler': CalendarClock,
  'Document': FileText,
  'Integration': Plug,
  'Audit': ClipboardCheck,
  'Event Bus': Waypoints,
  'Version Docs': BookOpen,
};

/**
 * AI & Intelligence is no longer a hand-written list.
 *
 * It was an array of twelve labels beside a map of twelve routes, ten of which
 * pointed at `/general/coming-soon?module=<label>` — so the menu knew a name and
 * nothing more, and the next product to want these entries could only copy them.
 * Both now come from `packages/ai-intelligence-core`, which G2G and Enterprise
 * Brain can import. Adding or renaming a capability is a registry edit; this file
 * does not change.
 */
/**
 * The central AI Orchestration console. It is added here rather than to the shared capability registry
 * (@shared/ai-intelligence-core), which G2G and Enterprise Brain also import: orchestration of the LMS K12 agents
 * is an LMS K12 screen, and the registry must not advertise it to products that do not have it.
 */
const ORCHESTRATION_MENU_LABEL = 'AI Orchestration';
const ORCHESTRATION_ROUTE = '/ai/orchestration';

const DEV_PILOT_MENU_LABEL = 'Autonomous Development';
const DEV_PILOT_ROUTE = '/ai/dev-pilot';

/**
 * Engine 7 of the Knowledge Graph program ("the detective" — pattern/root-cause/
 * risk findings, each labelled FACT/HYPOTHESIS/PREDICTION). Added here rather than
 * to the shared capability registry for the same reason Orchestration and
 * Autonomous Development are: this is K-12's own screen, and G2G/Enterprise Brain
 * each already have their own equivalent entry point in their own menus — the
 * registry must not advertise a route only one product has.
 */
const GRAPH_REASONING_MENU_LABEL = 'Graph Reasoning';
const GRAPH_REASONING_ROUTE = '/ai/graph-reasoning';

/**
 * Engine 5 of the Knowledge Graph program ("Relationship Discovery & Analytics" —
 * bottleneck-concept ranking plus discovered-candidate review). Built and tested
 * months before this entry was added, with zero frontend caller anywhere in this
 * app until now — same reasoning as Graph Reasoning above for living here rather
 * than in the shared capability registry.
 */
const RELATIONSHIP_DISCOVERY_MENU_LABEL = 'Relationship Discovery';
const RELATIONSHIP_DISCOVERY_ROUTE = '/pal/learning-intelligence/relationship-discovery';
const aiIntelligenceItems = [...AI_CAPABILITIES.map((capability) => capability.name), ORCHESTRATION_MENU_LABEL, DEV_PILOT_MENU_LABEL, GRAPH_REASONING_MENU_LABEL, RELATIONSHIP_DISCOVERY_MENU_LABEL];

/**
 * Keyed by slug, not by name: the slug is the registry's stable identifier — it
 * is what `/ai/<slug>` and the menu rows are built from — so renaming a
 * capability keeps its icon, while renaming its slug is already a route change
 * nobody makes silently.
 *
 * The glyphs match the ones `2026_09_10_000001_add_ai_intelligence_menu` gives
 * the same twelve rows in `tblmenumaster`, so a capability looks the same
 * whether it is reached from here or from the sidebar.
 */
const aiCapabilityIcons: Record<string, LucideIcon> = {
  'providers': Server,
  'models': Boxes,
  'prompts': MessageSquareText,
  'policies': Shield,
  'agents': Bot,
  'conversational-ai': MessagesSquare,
  'knowledge-rag': BookOpen,
  'recommendations': Lightbulb,
  'knowledge-graph': Share2,
  'evaluation': BadgeCheck,
  'usage-cost': ChartLine,
  'audit': FileClock,
};

const aiIntelligenceIcons: Record<string, LucideIcon> = {
  ...Object.fromEntries(
  AI_CAPABILITIES.flatMap((capability) => {
    const icon = aiCapabilityIcons[capability.slug];
    return icon ? [[capability.name, icon] as const] : [];
  }),
  ),
  [ORCHESTRATION_MENU_LABEL]: Network,
  [DEV_PILOT_MENU_LABEL]: Workflow,
  [GRAPH_REASONING_MENU_LABEL]: Waypoints,
  [RELATIONSHIP_DISCOVERY_MENU_LABEL]: GitMerge,
};

/** Display text for menu entries whose lookup key (route/icon maps) is a different string. */
const menuDisplayLabels: Record<string, string> = {
  'RBAC': 'Roles and permissions',
  'Workflow': 'Workflows',
  'Notification': 'Notifications',
  'Template': 'Templates',
  'Scheduler': 'Schedules',
  'Document': 'Documents',
  'Integration': 'Integrations',
  'Audit': 'Audit log',
  'Event Bus': 'Activity feed',
  'Version Docs': 'Version docs',
  'Add Process': 'Add process',
  'Fields Configuration': 'Data ingestion',
  'Mobile App Rights': 'Mobile app rights',
  'Role Access': 'Roles & access',
  'Platform Administration': 'Platform administration',
  "What's Coming": "What's coming",
};

function LogoImage({ url, fallback }: { url: string; fallback: React.ReactNode }) {
  const [hasError, setHasError] = useState(false);

  if (hasError) return <>{fallback}</>;

  return (
    <img
      src={url}
      alt="Logo"
      className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-white object-contain"
      onError={() => setHasError(true)}
    />
  );
}

/**
 * Setting the platform up for a tenant, and describing what it is.
 *
 * These were a third peer section until it became clear that a reader does not
 * experience "what the platform provides" and "how this tenant is set up" as two
 * different menus — they experience three columns and have to guess which one owns
 * Mobile App Rights. So the section is gone and its items now sit inside Platform
 * Services, under their own sub-heading.
 *
 * They keep a sub-heading rather than being poured into one 16-item list, because
 * the distinction is real even when it should not be a top-level choice: everything
 * above is a service the running platform offers, everything here is a screen an
 * administrator operates to configure a tenant. Losing that would put "Event Bus"
 * and "Onboarding" in one undifferentiated column.
 *
 * Nothing moved to AI & Intelligence: none of these is an AI capability, and putting
 * one there to balance the columns would be a layout decision pretending to be a
 * taxonomy.
 */
const platformSetupItems = [
  // 'Implementation',
  'Onboarding',
  'Add Process',
  'Fields Configuration',
  // 'Group-wise Rights',
  // 'Individual Rights',
  'Mobile App Rights',
  // One consolidated view of every platform service and AI capability, each
  // marked live or coming soon. It sits here rather than in the module nav
  // because it describes the platform, not any one module.
  'Platform Administration',
  // The cross-module roadmap, for when a customer asks what else is coming.
  // Kept next to Platform Administration because the two are siblings: that one
  // covers the platform's own services, this one covers every module.
  "What's Coming",
] as const;

const platformSetupIcons: Record<string, LucideIcon> = {
  'Implementation': Rocket,
  'Onboarding': UserPlus,
  'Add Process': CirclePlus,
  'Fields Configuration': Upload,
  'Group-wise Rights': ShieldCheck,
  'Individual Rights': UserPlus,
  'Role Access': ShieldCheck,
  'Mobile App Rights': Smartphone,
  'Platform Administration': LayoutDashboard,
  "What's Coming": MapIcon,
};

/**
 * Academic years and terms both live in one table, `academic_year`, one row per
 * (institute, syear, term). The signed-in institute's rows arrive with the login
 * payload and are refreshed per year from /api/academic-terms, so everything the
 * switcher offers is that institute's own — there are no defaults to fall back on.
 */
type AcademicRow = Record<string, unknown>;

const readCell = (row: AcademicRow | undefined, key: string) => {
  const value = row?.[key];
  return value === null || value === undefined ? '' : String(value).trim();
};

const getStoredSelection = (key: string) => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(key);
};

export default function Header({
  onOpenNavigation,
  onToggleChatbot,
  isChatbotOpen,
  menuItems = [],
  onMenuSearchNavigate,
  toolStrip,
}: {
  /** Opens the sidebar drawer on phone widths, where the sidebar rail is hidden. */
  onOpenNavigation?: () => void;
  onToggleChatbot: () => void;
  isChatbotOpen: boolean;
  /** The shell's rights-filtered menu tree — what the top-bar search searches. */
  menuItems?: MenuItem[];
  onMenuSearchNavigate?: (entry: MenuSearchEntry) => void;
  /**
   * The open module's tool strip (Onboarding, Master Setup, …). Closed until this
   * arrow is pressed; absent when the module has none.
   */
  toolStrip?: { label: string; open: boolean; onToggle: () => void } | null;
}) {
  const { user, logout, refreshAcademicTerms, academicTerms, academicYears } = useAuth();
  const router = useRouter();
  const [showYearDropdown, setShowYearDropdown] = useState(false);
  const [showTermDropdown, setShowTermDropdown] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [userPosition, setUserPosition] = useState<{ top: number; right: number } | null>(null);

  /**
   * Resolved after mount, never during render: the answer comes from
   * localStorage, which does not exist on the server, and computing it inline
   * would make the first client render disagree with the server's.
   *
   * Starts false so the entry is hidden until proven otherwise — a flash of a
   * menu item the user may not use is worse than it appearing a tick late.
   */
  const [documentsVisible, setDocumentsVisible] = useState(false);

  // Platform services, Setup and configuration and AI and insights are
  // administrator-only. Same cosmetic rule as above: the backend decides.
  const [adminMenuVisible, setAdminMenuVisible] = useState(false);

  useEffect(() => {
    setDocumentsVisible(canAccessDocuments());
    setAdminMenuVisible(canManageRoleAccess());
  }, [user]);

  const platformSetupRoutes: Record<string, string> = {
    'Implementation': '/general/implementation_management',
    'Onboarding': '/general/onboarding',
    'Add Process': '/general/add_process',
    // The menu entry is now "Data ingestion" (Import data). Fields Configuration is
    // reached from the "Field settings" button on that page.
    'Fields Configuration': '/import-data',
    'Group-wise Rights': '/general/groupwise_rights',
    'Individual Rights': '/general/individual_rights',
    'Role Access': '/general/role_access',
    'Mobile App Rights': '/general/mobile_app_rights',
    'Platform Administration': '/platform-administration',
    "What's Coming": '/platform-roadmap',
  };

  const platformServicesRoutes: Record<string, string> = {
    'RBAC': '/general/role_access',
    // The three centralised engines every module configures against rather than
    // rebuilding. Each reads the same module/component catalogue, served by
    // Laravel at /api/platform/registry — see config/platform_services.php.
    'Workflow': '/platform-services/workflow',
    'Notification': '/platform-services/notification',
    'Template': '/general/coming-soon?module=Template',
    'Scheduler': '/platform-services/scheduler',
    // Document points at the IDMS library, not the older aggregation dashboard
    // that still sits at /documents. The dashboard reads counts out of tables
    // other modules own; IDMS is the upload -> classify -> tag -> find module.
    // Template remains a stub.
    'Document': '/documents_new',
    'Integration': '/integration',
    // Audit graduated from the per-user login log to the shared platform audit
    // trail (read only), served by Laravel at /api/platform/audit.
    'Audit': '/platform-services/audit',
    // Event Bus has graduated the same way, to a read-only monitoring plane over
    // the sync_log outbox, the audit tables and the outbound send-logs. It is not
    // an event bus: this product has none, and the standing decision is not to
    // build a second one beside the working outbox.
    'Event Bus': '/platform-services/event-bus',
    // Follows whichever docs version is marked latest, so a new release needs no edit here.
    'Version Docs': `/docs/${LATEST_VERSION.version}`,
  };

  // A capability with a working screen keeps its own route; the rest resolve to
  // the shared console at /ai/<slug>, which explains what the capability is and
  // which of the three products use it. The two live routes below are unchanged
  // — they come from the registry rows for Agent Management and Conversational AI.
  const aiIntelligenceRoutes: Record<string, string> = {
    ...Object.fromEntries(
      AI_CAPABILITIES.map((capability) => [capability.name, capabilityHref(capability)]),
    ),
    [ORCHESTRATION_MENU_LABEL]: ORCHESTRATION_ROUTE,
    [DEV_PILOT_MENU_LABEL]: DEV_PILOT_ROUTE,
    [GRAPH_REASONING_MENU_LABEL]: GRAPH_REASONING_ROUTE,
    [RELATIONSHIP_DISCOVERY_MENU_LABEL]: RELATIONSHIP_DISCOVERY_ROUTE,
  };

  /**
   * The profile dropdown's two sections, in display order.
   *
   * TWO SECTIONS, THREE COLUMNS
   *
   * There were three sections until Platform Setup was folded into Platform
   * Services. A section now owns one or more `columns`, which is what lets the
   * merge happen without either cost it would otherwise carry: Platform Services
   * keeps its items in two readable lists rather than one 16-card scroll, and the
   * panel stays the width and height it already was rather than growing a column
   * taller than the screen.
   *
   * A column's own `label` is the sub-heading above it. The first column of a
   * section leaves it out — its heading is the section's.
   *
   * `href` is the section's overview screen, which makes the heading a destination
   * rather than a label. Both sections have one, so both headings are clickable —
   * which is why folding Platform Setup in was possible at all: its items now sit
   * under a heading that leads somewhere, which as a section of its own they never
   * had.
   */
  const menuGroups: {
    label: string;
    href?: string;
    /** How many 220px columns this section occupies. */
    span: 1 | 2;
    columns: { label?: string; items: readonly string[] }[];
    routes: Record<string, string>;
    icons: Record<string, LucideIcon>;
  }[] = [
    // Three sections side by side, so the three headings share one line. Setup and
    // configuration used to be a sub-heading folded into Platform services, which
    // put its label a row below the other two.
    {
      label: 'Platform services',
      href: '/platform-administration',
      span: 1,
      columns: [{ items: platformServicesItems }],
      routes: platformServicesRoutes,
      icons: platformServicesIcons,
    },
    {
      label: 'Setup and configuration',
      span: 1,
      columns: [{ items: platformSetupItems }],
      routes: platformSetupRoutes,
      icons: platformSetupIcons,
    },
    {
      label: 'AI and insights',
      href: '/ai',
      span: 1,
      columns: [{ items: aiIntelligenceItems }],
      routes: aiIntelligenceRoutes,
      icons: aiIntelligenceIcons,
    },
  ];

  // Seeded only from what this browser last chose. Anything else is adopted from
  // the institute's own rows once they resolve, below.
  const [selectedYear, setSelectedYear] = useState<string>(
    () => getStoredSelection('selectedAcademicYear') || ''
  );
  const [selectedTerm, setSelectedTerm] = useState<string>(
    () => getStoredSelection('selectedAcademicTerm') || ''
  );

  /** The institute's academic years, newest first. */
  const years = useMemo(() => {
    const seen = new Set<string>();
    // academicTerms is scoped to one year but still carries its syear, so it
    // keeps the list complete for sessions issued before the year rows existed.
    for (const row of [...academicYears, ...academicTerms]) {
      const syear = readCell(row, 'syear');
      if (syear) seen.add(syear);
    }
    return Array.from(seen).sort((a, b) => Number(b) - Number(a));
  }, [academicTerms, academicYears]);

  // What is actually shown: this browser's stored choice while it is still one of
  // the institute's years, otherwise the institute's most recent year. Derived
  // rather than pushed into state, so it is never briefly wrong on first paint.
  const effectiveYear = selectedYear && years.includes(selectedYear) ? selectedYear : years[0] ?? '';

  /**
   * Terms for the year on screen, in the institute's own sort_order. Term names
   * differ per year for some institutes, so rows for other years are excluded
   * rather than pooled together.
   */
  const terms = useMemo(() => {
    const scoped = effectiveYear
      ? academicTerms.filter((row) => readCell(row, 'syear') === effectiveYear)
      : academicTerms;
    const seen = new Set<string>();
    for (const row of scoped) {
      const title = readCell(row, 'title');
      if (title) seen.add(title);
    }
    return Array.from(seen);
  }, [academicTerms, effectiveYear]);

  // A term belongs to a year, so a choice left over from a different year falls
  // back to the first term this institute defines for the current one.
  const effectiveTerm = selectedTerm && terms.includes(selectedTerm) ? selectedTerm : terms[0] ?? '';



  // Term dropdowns app-wide read `academicTerms`, which only ever comes
  // from login (scoped to that syear) — refetch it whenever the switcher
  // changes years, otherwise every term select goes empty for any other year.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Published rather than written directly, so screens that follow the
    // switcher inside this tab hear about it — localStorage's own `storage`
    // event only ever reaches the OTHER tabs. Same key, same value as before.
    if (effectiveYear) publishSelectedAcademicYear(effectiveYear);
    if (effectiveTerm) localStorage.setItem('selectedAcademicTerm', effectiveTerm);
  }, [effectiveYear, effectiveTerm]);

  const isInitialMountYear = useRef(true);
  const isInitialMountTerm = useRef(true);

  // Re-fetch every server-rendered page in the current segment so the
  // dashboard aggregates, fee summaries, and the rest of the app pick up
  // the freshly-selected (year, term) from sessionStorage on the next pass.
  useEffect(() => {
    void refreshAcademicTerms(effectiveYear);
    if (isInitialMountYear.current) {
      isInitialMountTerm.current = false;
    } else {
      router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveYear]);

  useEffect(() => {
    // Same reasoning for term changes — the server reads it from sessionStorage
    // too, so we have to nudge the router to re-render with the new value.
    if (isInitialMountTerm.current) {
      isInitialMountTerm.current = false;
    } else {
      router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveTerm]);

const [yearPosition, setYearPosition] = useState<{ top: number; left: number } | null>(null);
const [termPosition, setTermPosition] = useState<{ top: number; left: number } | null>(null);

const logoUrl = (() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = localStorage.getItem('userData');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.logo) {
          if (parsed.logo.startsWith('http')) return parsed.logo;
          const base = parsed.host_name || '';
          return base ? `${base}/admin_dep/images/${parsed.logo}` : null;
        }
        return null;
      }
    } catch {}
    return null;
  })();

  // Only the institute's own values are offered. A stored selection that is no
  // longer in its data stays visible until the effects above replace it, so the
  // switcher never goes blank mid-swap.
  const displayYears = !effectiveYear || years.includes(effectiveYear) ? years : [effectiveYear, ...years];
  const displayTerms = !effectiveTerm || terms.includes(effectiveTerm) ? terms : [effectiveTerm, ...terms];

  const yearButtonRef = useRef<HTMLButtonElement>(null);
  const termButtonRef = useRef<HTMLButtonElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);

  const handleYearToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setYearPosition({ top: rect.bottom + 4, left: rect.left });
    setShowYearDropdown(prev => !prev);
  };

  const handleTermToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTermPosition({ top: rect.bottom + 4, left: rect.left });
    setShowTermDropdown(prev => !prev);
  };

  /** Every path that dismisses the dropdown goes through here. */
  const closeUserDropdown = () => {
    setShowUserDropdown(false);
  };

  const handleUserToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (showUserDropdown) {
      closeUserDropdown();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setUserPosition({
      top: rect.bottom + 8,
      right: Math.max(12, window.innerWidth - rect.right),
    });
    setShowUserDropdown(true);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (yearButtonRef.current?.contains(target) || termButtonRef.current?.contains(target) || userButtonRef.current?.contains(target)) {
        return;
      }
      setShowYearDropdown(false);
      setShowTermDropdown(false);
      // Inlined rather than calling closeUserDropdown, so this listener keeps
      // its empty dependency list — setters are stable, that helper is not.
      setShowUserDropdown(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // The shell owns menu navigation, because opening a screen also has to move
  // the sidebar's selected branch and its Level 3 sub-header. Without it, a
  // plain route push is still better than a dead search box.
  const handleMenuSearchNavigate = (entry: MenuSearchEntry) => {
    if (onMenuSearchNavigate) {
      onMenuSearchNavigate(entry);
      return;
    }
    if (entry.route) router.push(entry.route);
  };

  const renderDropdown = (
    isOpen: boolean,
    position: { top: number; left: number } | null,
    onSelect: (val: string) => void,
    setShowDropdown: (show: boolean) => void,
    options: string[],
    value: string
  ) => {
    if (!isOpen || !position || typeof document === 'undefined') return null;

    return createPortal(
      <div
        className="fixed bg-white rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.12)] border border-gray-200/50 py-2 min-w-[160px] z-[9999]"
        style={{ top: position.top, left: position.left }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {options.map((option) => (
          <button
            key={option}
            onClick={(e) => {
              e.preventDefault();
              onSelect(option);
              setShowDropdown(false);
            }}
            className={`w-full text-left px-4 py-2 text-sm transition-colors ${
              value === option 
                ? 'text-[#4F46E5] bg-indigo-50 font-medium' 
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50/80'
            }`}
          >
            {option}
          </button>
        ))}
      </div>,
      document.body
    );
  };

  return (
    <div className="flex h-16 w-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2 shadow-sm sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
        <button
          type="button"
          onClick={onOpenNavigation}
          aria-label="Open navigation"
          className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
        >
          <Menu size={20} />
        </button>

        <div className="min-w-0 flex-1 max-w-xl sm:mr-2">
          <HeaderMenuSearch menuItems={menuItems} onNavigate={handleMenuSearchNavigate} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        {toolStrip ? (
          <button
            type="button"
            onClick={toolStrip.onToggle}
            aria-expanded={toolStrip.open}
            aria-label={`${toolStrip.open ? 'Hide' : 'Show'} ${toolStrip.label} tools`}
            title={`${toolStrip.label} tools`}
            className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
          >
            <ChevronDown size={16} className={`transition-transform ${toolStrip.open ? 'rotate-180' : ''}`} />
          </button>
        ) : null}

        <button
          ref={yearButtonRef}
          onClick={handleYearToggle}
          aria-label={`Academic year: ${effectiveYear || "not set"}`}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:gap-2 sm:px-3 outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
        >
          <GraduationCap size={16} className="hidden text-slate-500 sm:block" />
          <span className="max-w-[80px] truncate">{effectiveYear || '—'}</span>
          <ChevronDown size={14} className={`text-gray-400 transition-transform ${showYearDropdown ? 'rotate-180' : ''}`} />
        </button>

        <button
          ref={termButtonRef}
          onClick={handleTermToggle}
          aria-label={`Term: ${effectiveTerm || "not set"}`}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:gap-2 sm:px-3 outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
        >
          <BookOpen size={16} className="hidden text-slate-500 sm:block" />

          <span className="max-w-[60px] truncate">{effectiveTerm || '—'}</span>
          <ChevronDown size={14} className={`text-gray-400 transition-transform ${showTermDropdown ? 'rotate-180' : ''}`} />
        </button>

        {renderDropdown(showYearDropdown, yearPosition, setSelectedYear, setShowYearDropdown, displayYears, effectiveYear)}
        {renderDropdown(showTermDropdown, termPosition, setSelectedTerm, setShowTermDropdown, displayTerms, effectiveTerm)}

        <button
          onClick={onToggleChatbot}
          className={`relative rounded-xl p-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 ${
            isChatbotOpen ? 'bg-slate-100' : 'hover:bg-slate-100'
          }`}
          title="Open AI assistant"
          aria-label="Open AI assistant"
          aria-pressed={isChatbotOpen}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5] text-white">
            <Bot size={16} />
          </div>
        </button>

        <NotificationBell />

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="flex items-center gap-2 rounded-xl p-1 text-left hover:bg-slate-50 lg:gap-3 lg:pr-2 outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
            ref={userButtonRef}
            onClick={handleUserToggle}
            aria-haspopup="menu"
            aria-expanded={showUserDropdown}
            aria-label="Account menu"
          >
            {logoUrl ? (
              <LogoImage
                key={logoUrl}
                url={logoUrl}
                fallback={
                  <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-white bg-indigo-50 flex items-center justify-center text-sm font-semibold text-[#4F46E5]">
                    {user?.name?.charAt(0).toUpperCase() || 'U'}
                  </div>
                }
              />
            ) : (
              <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-white bg-indigo-50 flex items-center justify-center text-sm font-semibold text-[#4F46E5]">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
            )}
            <span className="flex items-center gap-1 text-sm font-medium text-slate-800">
              <span className="hidden max-w-[160px] truncate lg:inline">{user?.name || 'User'}</span>
              <ChevronDown size={14} className={`text-slate-400 transition-transform ${showUserDropdown ? 'rotate-180' : ''}`} />
            </span>
          </button>
          
          </div>
        
        {showUserDropdown && userPosition && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed z-[9999] max-w-[calc(100vw-24px)] overflow-x-auto rounded-2xl border bg-popover shadow-lg"
            style={{ top: userPosition.top, right: userPosition.right }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/*
              One panel, every item visible. The sections used to be rows that
              revealed a flyout on hover, which put three interactions between the
              avatar and a screen; laid out side by side they cost one.

              The cards below are the sidebar's Level 2 cards — same height, radius,
              border, icon chip and hover treatment — because these entries are peers
              of the ones in that panel, and a user who learns the shape there should
              not have to learn a second one here. Columns are a fixed 220px rather
              than a share of the panel: that is the width at which the longest label
              in the three lists still fits on one line. Below the sm breakpoint
              everything stacks, since three columns do not fit a phone at any useful
              width — which is also why a section's span is only applied from sm up.
            */}
            {adminMenuVisible && (
            <div className="grid max-h-[70vh] grid-cols-1 gap-x-3 gap-y-5 overflow-y-auto p-3 sm:grid-cols-[repeat(3,220px)]">
              {menuGroups.map((group) => {
                // Read out of the group before the closures below capture it, so
                // the optional href narrows to a string for the click handler.
                const groupHref = group.href;

                return (
                  <div
                    key={group.label}
                    className={`min-w-0 ${group.span === 2 ? 'sm:col-span-2' : ''}`}
                  >
                    <div className="px-1 pb-2">
                      {groupHref ? (
                        <button
                          type="button"
                          onClick={() => { closeUserDropdown(); router.push(groupHref); }}
                          className="max-w-full truncate rounded-md text-left text-sm font-bold text-popover-foreground transition-colors hover:text-[#4F46E5]"
                        >
                          {group.label}
                        </button>
                      ) : (
                        <span className="block truncate text-sm font-bold text-popover-foreground">
                          {group.label}
                        </span>
                      )}
                    </div>

                    {/* The rule sits above the whole section, so a two-column
                        section reads as one heading over two lists rather than as
                        two headings that happen to be adjacent. */}
                    <div
                      className={`grid gap-x-3 gap-y-4 border-t border-border pt-2 ${
                        group.span === 2 ? 'sm:grid-cols-2' : ''
                      }`}
                    >
                      {group.columns.map((column, columnIndex) => (
                        <div key={column.label ?? columnIndex} className="min-w-0">
                          {column.label && (
                            <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {column.label}
                            </p>
                          )}

                          <div className="space-y-1">
                            {column.items.map((subItem) => {
                              // Document lists every student and staff document in
                              // the institute, so it is offered only to the
                              // administrative roles its API will actually serve.
                              // Hiding the entry is courtesy, not control — Laravel
                              // refuses the endpoints independently (see
                              // document-access.ts).
                              if (subItem === 'Document' && !documentsVisible) return null;
                              // Hiding the door, not locking it: Laravel refuses everyone but an Admin.
                              if (subItem === 'Role Access' && !canManageRoleAccess()) return null;
                              // Same rule for the orchestration console: administrators only (the backend refuses everyone else).
                              if ((subItem === ORCHESTRATION_MENU_LABEL || subItem === DEV_PILOT_MENU_LABEL) && !canManageRoleAccess()) return null;

                              const ItemIcon = group.icons[subItem];
                              const route = group.routes[subItem] || '/';

                              return (
                                <button
                                  key={subItem}
                                  type="button"
                                  onClick={() => { closeUserDropdown(); router.push(route); }}
                                  title={menuDisplayLabels[subItem] ?? subItem}
                                  className="h-10 w-full flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-left text-sm font-semibold text-muted-foreground shadow-xs transition-all cursor-pointer hover:border-muted-foreground/30 hover:bg-muted/60 hover:text-foreground hover:shadow-sm"
                                >
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                    {ItemIcon ? <ItemIcon size={15} /> : subItem.charAt(0).toUpperCase()}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate">{menuDisplayLabels[subItem] ?? subItem}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            <div className={`p-2 ${adminMenuVisible ? 'border-t border-border' : ''}`}>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  logout();
                  closeUserDropdown();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <LogOut size={15} />
                </span>
                Sign out
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}