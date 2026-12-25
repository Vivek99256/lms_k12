'use client';

import React, { createContext, useMemo, useState, useEffect, useRef, useCallback } from 'react';
import Sidebar from '@/app/components/Sidebar';
import Header from '@/app/components/Header';
import ChatbotPanel from '@/app/components/ChatbotPanel';
import { ASK_ASSISTANT_EVENT, type AskAssistantDetail } from '@/lib/exam-help';
import { StuckUserAssistant } from '@/components/ai/StuckUserAssistant';
import { StuckNudgePopup } from '@/components/ai/StuckNudgePopup';
import type { StuckPromptContext } from '@/lib/ai/stuck-assist-types';
import { PageAiContextProvider } from '@/contexts/PageAiContext';
import RightFloatingToolbar from '@/app/components/RightFloatingToolbar';
import SupportButton from '@/app/components/SupportButton';
import Level3Subheader from '@/app/components/Level3Subheader';
import ModuleToolStrip, { isToolStripCategory } from '@/app/components/ModuleToolStrip';
import { type Level3Item, type MenuItem, type SubmenuItem } from '@/app/data/menuItems';
import { useMenuRights, getStoredMenuContext } from '@/app/hooks/useMenuRights';
import { useResizablePanel } from '@/hooks/use-resizable-panel';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { mapApiLinkToRoute } from '@/app/data/routeMapper';
import { resolveModuleDashboardRoute } from '@/app/data/moduleDashboards';
import type { MenuSearchEntry } from '@/app/data/menuSearch';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { BrainCircuit } from 'lucide-react';
import { BRAIN_MENU_LABEL, BRAIN_ROOT, visibleBrainSections } from '@/lib/brain/navigation';
import { isBrainMenu } from '@/lib/brain/menu-navigation';
import { canSeeInternalItems, showDeferredModules } from '@/lib/roadmap';
import { isStudentProfile } from '@/lib/ai/adapters/shared-utils';
import { BRAIN_API_BASE_URL } from '@/lib/brain/api';
import { useModuleLevel3Nav } from '@/app/_lib/use-module-level3-nav';
import { ShellMenuContext, type ShellMenuState } from '@/app/components/shell-menu-context';
import { fetchResolvedKnowledgeGraphSettings } from '@/lib/intelligence/ai-knowledge-graph-settings';

interface SelectedBranch {
  level1Key: string;
  level2Key: string;
}

export const ChatbotLayoutContext = createContext<{ isChatbotOpen: boolean }>({
  isChatbotOpen: false,
});

function getMenuKey(item: { id?: number | string; label: string; href?: string }) {
  return String(item.id ?? item.href ?? item.label);
}

const FEES_SETUP_MASTER_LABELS = [
  'Fees Config Master',
  'Fees Late Master',
  'Fees Receipt Book Master',
  'New Fees Title',
  'Fees BreakOff',
  'Update Fees BreakOff',
  'Additional Fees Mapping',
  'Bank Master',
  'Other Fees Title',
  'Fees Circular Master',
  'Fees Month Header',
];

const FEES_SETUP_MASTER_LABEL_ORDER = new Map(
  FEES_SETUP_MASTER_LABELS.map((label, index) => [normalizeMenuLabel(label), index])
);

function normalizeMenuLabel(label: string) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

function isBrainVisibleByLmsSession() {
  if (typeof window === 'undefined') return false;

  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}');
    const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}');
    const isAdmin = Number(userData.is_admin ?? menuContext.is_admin ?? 0);
    const profileName = String(menuContext.user_profile_name ?? userData.user_profile ?? '').toLowerCase();
    const profileId = Number(menuContext.user_profile_id ?? userData.user_profile_id ?? 0);
    const hasTenant = (userData.sub_institute_id != null && userData.sub_institute_id !== '') || (menuContext.sub_institute_id != null && menuContext.sub_institute_id !== '');
    const hasUser = (userData.id != null && userData.id !== '') || (menuContext.user_id != null && menuContext.user_id !== '');

    return hasTenant && hasUser && (
      isAdmin === 1 ||
      isAdmin === 2 ||
      profileId === 1 ||
      profileName.includes('admin') ||
      profileName.includes('principal') ||
      profileName.includes('management')
    );
  } catch {
    return false;
  }
}

/**
 * The blue Master button on the level-3 sub-header opens institute SETUP
 * screens — masters and configuration — which are staff work. A student must
 * never see it, whatever level-3 bar they are standing on.
 *
 * Matched on profile NAME, not id: `user_profile_id` for "Student" differs per
 * institute (3684 at one school, another number at the next), so an id check
 * would silently stop working for every other tenant. This is the same reason
 * isBrainVisibleByLmsSession() above matches admin tiers by name.
 *
 * Read from storage rather than taken from the `userProfileName` state below,
 * because that state is populated in an effect and is '' on first paint — the
 * button would flash into view for a student before being removed.
 */
function isStudentSession() {
  if (typeof window === 'undefined') return false;

  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}');
    const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}');

    return isStudentProfile(
      String(menuContext.user_profile_name ?? userData.user_profile ?? userData.user_profile_name ?? ''),
    );
  } catch {
    return false;
  }
}

function getFilteredMasterMenuItems(items: SubmenuItem[], selectedMenu: SubmenuItem) {
  if (normalizeMenuLabel(selectedMenu.label) !== 'fees setup') return items;

  return items
    .filter((item) => FEES_SETUP_MASTER_LABEL_ORDER.has(normalizeMenuLabel(item.label)))
    .sort((a, b) => {
      const aIndex = FEES_SETUP_MASTER_LABEL_ORDER.get(normalizeMenuLabel(a.label)) ?? Number.MAX_SAFE_INTEGER;
      const bIndex = FEES_SETUP_MASTER_LABEL_ORDER.get(normalizeMenuLabel(b.label)) ?? Number.MAX_SAFE_INTEGER;
      return aIndex - bIndex;
    });
}

/**
 * New PAL's sub-modules — the level-3 bar shown under LMS + PAL → New PAL.
 *
 * Three of these live at `/pal/*` paths rather than under `/pal/new/*` for
 * historical reasons; they are New PAL sub-modules all the same, which is why
 * the route family below is derived from these hrefs rather than assumed from
 * a `/pal` prefix.
 */
const NEW_PAL_LEVEL3_ITEMS: Level3Item[] = [
  // Framework is deliberately absent. It moved to Curriculum Planning, because
  // a framework alignment cannot exist without the curriculum concept it
  // attaches to, so curriculum owns it and PAL reads it. Listing it here would
  // still claim `/pal/frameworks` for New PAL below, and the page would wear
  // New PAL's tab bar while living under Curriculum — see the migration
  // 2026_09_08_100000_move_framework_menu_under_curriculum.php in next_lms_erp.
  //
  // Reports (new_pal.reports, 2026_09_08_140000_add_new_pal_reports_submodule_
  // menu) is also absent, but not deliberately: that migration has not run
  // against this DB yet, so no tblmenumaster row exists for it and it could
  // never pass the rights check below. Add it here once that migration runs.
  {
    id: 'pal-content-model',
    label: 'Content structure',
    href: '/pal/new/content-model',
  },
  {
    id: 'pal-ulu',
    label: 'Learning units',
    href: '/pal/ulu',
  },
  {
    id: 'pal-coherence-map',
    label: 'Coherence Map',
    href: '/pal/new/coherence-map',
  },
  {
    id: 'pal-pedagogy-engine',
    label: 'Teaching methods',
    href: '/pal/pedagogy-engine',
  },
  {
    id: 'pal-administration',
    label: 'Administration',
    href: '/pal/new/administration',
  },
  {
    id: 'pal-gamification',
    label: 'Gamification',
    href: '/pal/new/gamification',
  },
  {
    id: 'pal-eso',
    label: 'ESO',
    href: '/pal/eso',
  },
  {
    id: 'pal-ai-stack',
    label: 'AI tools',
    href: '/pal/new/ai-stack',
  },
  // Learning Intelligence — registered by 2026_10_26_120000_add_new_pal_
  // learning_intelligence_submodule_menus (all 4 rows exist in
  // tblmenumaster). Knowledge Graph and Teacher Insights (re-enabled with
  // the class-wide learning map as its centerpiece) are listed here.
  // Learning Journey / Context Inspector are still deliberately not listed
  // — their pages/routes exist (not deleted) but are soft-disabled (see
  // each page's own "temporarily unavailable" state) and are not surfaced
  // as reachable tabs until that changes.
  {
    id: 'pal-knowledge-graph',
    label: 'Knowledge Graph',
    href: '/pal/learning-intelligence/knowledge-graph',
  },
  {
    id: 'pal-teacher-insights',
    label: 'Teacher Insights',
    href: '/pal/learning-intelligence/teacher-insights',
  },
];

/**
 * `NEW_PAL_LEVEL3_ITEMS[].label` is the UX-facing tab name, and several of
 * them read nothing like their tblmenumaster `name` ("Content structure" vs.
 * "Content Model", "Learning units" vs. "Unified Learning Units", "Teaching
 * methods" vs. "Pedagogy Engine", "AI tools" vs. "AI Stack"). The rights
 * check below matches by name against the menu tree, so matching on `label`
 * directly made every one of those items fail the check regardless of
 * rights — only Administration, Gamification and ESO happened to read the
 * same both ways. This maps each item back to the exact `tblmenumaster.name`
 * (parent id 531) it must match instead.
 */
const NEW_PAL_LEVEL3_DB_NAMES: Record<string, string> = {
  'pal-content-model': 'Content Model',
  'pal-ulu': 'Unified Learning Units',
  'pal-coherence-map': 'Coherence Map',
  'pal-pedagogy-engine': 'Pedagogy Engine',
  'pal-administration': 'Administration',
  'pal-gamification': 'Gamification',
  'pal-eso': 'ESO',
  'pal-ai-stack': 'AI Stack',
  'pal-knowledge-graph': 'Knowledge Graph',
  'pal-teacher-insights': 'Teacher Insights',
};

/** `href` itself, or a page nested under it — never a sibling that merely shares a prefix. */
function isUnderRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The "New PAL" level-2 menu node from the rights-filtered menu tree, or
 * undefined if the current role has no access to it at all. New PAL sits at
 * level 2 (under "LMS + PAL"), so this only needs to check one level down —
 * no need for general-purpose recursion.
 */
function findNewPalMenuNode(items: MenuItem[]): SubmenuItem | undefined {
  for (const level1 of items) {
    const match = level1.submenus?.find((level2) => normalizeMenuLabel(level2.label) === 'new pal');
    if (match) return match;
  }
  return undefined;
}

/**
 * The New PAL sub-nav, or null when this route is not part of New PAL, or
 * when the current role has no `can_view` rights on any of its sub-modules.
 *
 * Scoped to the New PAL workspace and the sub-modules it links to. A `/pal`
 * prefix is NOT enough: LMS + PAL → Test → PAL is the legacy PAL workspace at
 * `/pal`, and Content/Exam/Report/Result/Intelligence hang off it. Those are a
 * different module and must not wear New PAL's navigation.
 *
 * The boundary check matters here — `/pal/framework` and `/pal/frameworks`
 * differ by one character, so a plain `startsWith` would drag the legacy page
 * back in. Both now sit outside New PAL: `/pal/frameworks` moved to Curriculum
 * Planning and so falls through to the normal menu-driven resolution.
 *
 * NEW_PAL_LEVEL3_ITEMS supplies the display metadata (label, href, order);
 * this only decides which of those items the caller's role is allowed to
 * see, by cross-referencing the menu-rights API's "New PAL" node — the same
 * data source Access Roles writes to and every other module's level-3 bar
 * reads from.
 *
 * `knowledgeGraphEnabled` drops `pal-knowledge-graph` on top of the rights
 * filter. New PAL brings its own hardcoded sub-nav instead of the DB-driven
 * `fees_menu_categories` bar every other module's Knowledge Graph button
 * already reads `KnowledgeGraphSettingsResolver` through (see
 * AbstractMenuCategoryApiController::index() in next_lms_erp), so this one
 * button needed its own read of the same central decision — otherwise New
 * PAL's switch in /ai/knowledge-graph/settings would keep this one button on
 * screen while every other module's own button correctly disappeared.
 */
function newPalLevel3Items(pathname: string, menuItems: MenuItem[], knowledgeGraphEnabled: boolean): Level3Item[] | null {
  const lowerPath = pathname.toLowerCase().replace(/\/+$/, '') || '/';

  const inNewPal =
    isUnderRoute(lowerPath, '/pal/new') ||
    NEW_PAL_LEVEL3_ITEMS.some((item) => isUnderRoute(lowerPath, item.href));

  if (!inNewPal) return null;

  const newPalNode = findNewPalMenuNode(menuItems);
  const allowedLabels = new Set((newPalNode?.submenus ?? []).map((submenu) => normalizeMenuLabel(submenu.label)));

  const items = NEW_PAL_LEVEL3_ITEMS.filter((item) => {
    if (item.id === 'pal-knowledge-graph' && !knowledgeGraphEnabled) return false;
    return allowedLabels.has(normalizeMenuLabel(NEW_PAL_LEVEL3_DB_NAMES[`${item.id}`] ?? item.label));
  });
  return items.length ? items : null;
}


export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const searchParams = useSearchParams();
  const { menuItems, loading, error, refetch } = useMenuRights();
  const hasLoadedRef = useRef(false);

  const [selectedBranch, setSelectedBranch] = useState<SelectedBranch | null>(null);
  // The tool strip is closed until the header arrow is pressed.
  const [toolStripOpen, setToolStripOpen] = useState(false);
  const [isChatbotOpen, setIsChatbotOpen] = useState(false);
  const chatbotCloseHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const [isRightToolbarOpen, setIsRightToolbarOpen] = useState(false);
  // Below the md breakpoint the sidebar is an overlay drawer opened from the header.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // How wide the user has decided the assistant should be, remembered across sessions.
  const assistantPanel = useResizablePanel();
  const rightToolbarToggleRef = useRef<HTMLButtonElement>(null);

  const [userProfileName, setUserProfileName] = useState('');
  const [hasBrainAccess, setHasBrainAccess] = useState(() => isBrainVisibleByLmsSession());
  const [isStudent, setIsStudent] = useState(() => isStudentSession());

  // Centralized management, decentralized execution: New PAL's "Knowledge
  // Graph" button is the one level-3 item this shell hardcodes rather than
  // reading from a module's own category feed (see NEW_PAL_LEVEL3_ITEMS), so
  // it has to ask the central resolver itself instead of inheriting the
  // answer the way every other module's button does. Defaults to enabled so
  // a slow or failed request never hides a button that should be showing.
  const [newPalKnowledgeGraphEnabled, setNewPalKnowledgeGraphEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;

    fetchResolvedKnowledgeGraphSettings()
      .then((result) => {
        if (cancelled) return;
        const resolved = result.modules?.['new_pal'];
        setNewPalKnowledgeGraphEnabled(resolved === undefined ? true : resolved);
      })
      .catch(() => {
        if (!cancelled) setNewPalKnowledgeGraphEnabled(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /*
    The shell is a fixed-viewport app: it is exactly 100vh, it clips its own
    overflow, and the page scrolls inside <main> — which wears .scrollbar-hide,
    so its scrollbar is deliberately invisible.

    That makes any scrollbar on the document itself both a bug and a trap: what
    it scrolls to is the clipped area below the shell, an empty band of canvas
    with the sidebar and header dragged off-screen above it, and because the
    page's own scrollbar is hidden, that stray bar is the only one a user can
    see or grab. Anything that lands in <body> outside the shell — a portalled
    popover left behind, an absolutely positioned stray — grows the document
    that way without ever growing the page.

    Nothing reachable lives there, so the document does not scroll while the
    shell is mounted. Restored on unmount, because the routes that render
    outside the shell (login, the full-bleed template editor) get the document
    back as they found it.
  */
  useEffect(() => {
    const { body } = document;
    const previous = body.style.overflow;

    body.style.overflow = 'hidden';

    return () => {
      body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const ctx = getStoredMenuContext();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUserProfileName((prev) => (ctx?.user_profile_name ? ctx.user_profile_name.toString().trim() : prev));
    // Re-checked here as well as in the initialiser: on a first load the menu
    // context can land in storage after this component mounts, and a student
    // who slipped through the initial check would keep the Master button.
    if (ctx?.user_profile_name) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsStudent(isStudentProfile(ctx.user_profile_name.toString()));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function checkBrainAccess() {
      if (typeof window === 'undefined') return;
      try {
        const userData = JSON.parse(localStorage.getItem('userData') || '{}');
        const token = String(userData.user_token || userData.token || '');
        if (!token) {
          setHasBrainAccess(isBrainVisibleByLmsSession());
          return;
        }

        const res = await fetch(`${BRAIN_API_BASE_URL}/api/brain/access`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          // A definite server answer wins, including "no". The local session check
          // (editable in localStorage) is only a fallback for a host without the endpoint.
          setHasBrainAccess(
            res.ok && typeof data?.allowed === 'boolean' ? data.allowed : isBrainVisibleByLmsSession(),
          );
        }
      } catch {
        if (!cancelled) setHasBrainAccess(isBrainVisibleByLmsSession());
      }
    }

    checkBrainAccess();
    return () => {
      cancelled = true;
    };
  }, []);

  const displayedMenuItems = useMemo<MenuItem[]>(() => {
    // Keep rights-granted database menus. Only the synthetic fallback is deferred.
    if (!hasBrainAccess || !showDeferredModules()) return menuItems;
    const alreadyPresent = menuItems.some((item) => normalizeMenuLabel(item.label) === 'enterprise brain');
    if (alreadyPresent) return menuItems;

    // Built as an ordinary three-level MenuItem so the existing Sidebar flyout
    // and Level3Subheader drive it: Level 1 Enterprise Brain -> Level 2 section
    // -> Level 3 screen. No Brain-specific navigation component exists.
    return [
      ...menuItems,
      {
        id: 'enterprise-brain',
        icon: BrainCircuit,
        label: BRAIN_MENU_LABEL,
        href: BRAIN_ROOT,
        // Filtered, not the raw list: an internal-only section must not be
        // advertised in the sidebar to the school users who can open the Brain.
        submenus: visibleBrainSections(canSeeInternalItems()).map((section) => ({
          id: `enterprise-brain-${section.key}`,
          parentId: 'enterprise-brain',
          label: section.label,
          href: section.href,
          icon: section.icon,
          submenus: section.screens.map((screen) => ({
            id: `enterprise-brain-${section.key}-${screen.key}`,
            parentId: `enterprise-brain-${section.key}`,
            label: screen.label,
            href: screen.href,
          })),
        })),
      },
    ];
  }, [hasBrainAccess, menuItems]);

  const [fetchedMasterMenuItems, setFetchedMasterMenuItems] = useState<SubmenuItem[]>([]);
  const [masterMenuGroups, setMasterMenuGroups] = useState<Record<string, unknown>[]>([]);
  const [masterMenuLoading, setMasterMenuLoading] = useState(false);
  const [masterMenuFetchedFor, setMasterMenuFetchedFor] = useState<string | null>(null);

  const isKnownMenuPath = useCallback((checkPath: string): boolean => {
    const lower = (checkPath || '').toLowerCase();
    if (!lower || lower === '/dashboard' || lower === '/') return true;

    for (const item of displayedMenuItems) {
      // Check link field first (from API), then fallback to href
      const itemRoute = item.link ? mapApiLinkToRoute(item.link) : item.href;
      if (itemRoute && itemRoute !== '#' && lower.startsWith(itemRoute.toLowerCase())) return true;
      if (item.submenus) {
        for (const submenu of item.submenus) {
          const submenuRoute = submenu.link ? mapApiLinkToRoute(submenu.link) : submenu.href;
          if (submenuRoute && submenuRoute !== '#' && lower.startsWith(submenuRoute.toLowerCase())) return true;
          if (submenu.submenus) {
            for (const l3 of submenu.submenus) {
              const l3Route = l3.link ? mapApiLinkToRoute(l3.link) : l3.href;
              if (l3Route && l3Route !== '#' && lower.startsWith(l3Route.toLowerCase())) return true;
            }
          }
        }
      }
    }
    return false;
  }, [displayedMenuItems]);

  useEffect(() => {
    if (!displayedMenuItems.length || selectedBranch) return;

    const currentPath = pathname.toLowerCase();
    // Most specific branch wins. Enterprise Brain's Overview section is routed
    // at /enterprise-brain, a prefix of every other Brain route, so a
    // first-match scan would select Overview for all of them.
    let match: SelectedBranch | null = null;
    let matchLength = -1;

    for (const level1 of displayedMenuItems) {
      for (const level2 of level1.submenus ?? []) {
        const level2Route = level2.link ? mapApiLinkToRoute(level2.link) : level2.href;
        const level3Route = level2.submenus
          ?.map((level3) => (level3.link ? mapApiLinkToRoute(level3.link) : level3.href))
          .find((route) => route !== '#' && currentPath === route.toLowerCase());
        const level2Match = level2Route !== '#' && currentPath.startsWith(level2Route.toLowerCase());
        const dashboardRoute = resolveModuleDashboardRoute(level2.label);
        const dashboardMatch = Boolean(dashboardRoute && currentPath.startsWith(dashboardRoute.toLowerCase()));

        if (!level2Match && !level3Route && !dashboardMatch) continue;

        const length = level3Route ? level3Route.length : level2Match ? level2Route.length : (dashboardRoute?.length ?? 0);
        if (length <= matchLength) continue;

        match = { level1Key: getMenuKey(level1), level2Key: getMenuKey(level2) };
        matchLength = length;
      }
    }

    if (match) {
      // Restore the active menu branch on refresh/direct navigation so its
      // permission-filtered Master menu can be fetched for the sub-header.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedBranch(match);
    }
  }, [displayedMenuItems, pathname, selectedBranch]);

   const fetchMasterMenu = useCallback(async (mainMenuId: number | string | undefined, menuItem: SubmenuItem | undefined) => {
    if (!mainMenuId || !menuItem) return;

    const cacheKey = `${mainMenuId}-${menuItem.id}`;
    if (masterMenuFetchedFor === cacheKey) return;

    const session = getStoredMenuContext();
    if (!session) return;

    setMasterMenuLoading(true);
    try {
      const url = new URL(`${API_BASE_URL.replace(/\/$/, '')}/api/master-menu-rights`);
      url.searchParams.set('menu_id', String(menuItem.id));
      url.searchParams.set('main_menu_id', String(mainMenuId));
      url.searchParams.set('type', 'API');
      url.searchParams.set('sub_institute_id', String(session.sub_institute_id));
      url.searchParams.set('user_id', String(session.user_id));

      const res = await fetch(url.toString());
      const data = await res.json();

      if (!res.ok) throw new Error(data.message || "We couldn't load your menu. Please try again.");

      const rawData = Array.isArray(data.data) ? data.data : [];
      let mapped: SubmenuItem[] = [];

      if (rawData.length > 0 && (rawData[0] as Record<string, unknown>).url) {
        setMasterMenuGroups([]);
        mapped = rawData.map((item: Record<string, unknown>, index: number) => ({
          id: (item.id ?? item.tblmenu_master_id ?? index) as number | string | undefined,
          parentId: (item.parent_menu_id ?? item.parentId) as number | string | undefined,
          menuType: (item.menu_type ?? item.menuType) as string | undefined,
          label: String(item.name ?? item.label ?? ''),
          href: String(item.route_name ?? item.href ?? '#'),
          icon: undefined,
          submenus: undefined,
        }));
      } else {
        setMasterMenuGroups(rawData);
        const children: Record<string, unknown>[] = [];
        for (const group of rawData) {
          const groupChildren = (group as Record<string, unknown>).children;
          if (Array.isArray(groupChildren)) {
            children.push(...groupChildren);
          }
        }

        mapped = children.map((item: Record<string, unknown>, index: number) => ({
          id: (item.id ?? item.tblmenu_master_id ?? index) as number | string | undefined,
          parentId: (item.parent_menu_id ?? item.parentId) as number | string | undefined,
          menuType: (item.menu_type ?? item.menuType) as string | undefined,
          label: String(item.name ?? item.label ?? ''),
          href: String(item.route_name ?? item.href ?? '#'),
          icon: undefined,
          submenus: undefined,
        }));
      }

      const filtered = getFilteredMasterMenuItems(mapped, menuItem);
      setFetchedMasterMenuItems(filtered);
      setMasterMenuGroups(rawData.length > 0 && (rawData[0] as Record<string, unknown>).url ? [] : rawData);
      setMasterMenuFetchedFor(cacheKey);
    } catch (error) {
      console.error('Master menu request failed:', error);
      setFetchedMasterMenuItems([]);
      setMasterMenuGroups([]);
    } finally {
      setMasterMenuLoading(false);
    }
  }, [masterMenuFetchedFor]);

  useEffect(() => {
    if (!hasLoadedRef.current && selectedBranch && displayedMenuItems.length > 1) {
      const selectedLevel1 = displayedMenuItems.find((item) => getMenuKey(item) === selectedBranch.level1Key);
      const selectedLevel2 = selectedLevel1?.submenus?.find((submenu) => getMenuKey(submenu) === selectedBranch.level2Key);
      if (selectedLevel2 && normalizeMenuLabel(selectedLevel2.label) === 'audit') {
        return;
      }

      if (!selectedLevel2?.submenus?.length) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedBranch(null);
        return;
      }

      const selectedLevel2Route = selectedLevel2.link ? mapApiLinkToRoute(selectedLevel2.link) : selectedLevel2.href;
      const isPalRoot = normalizeMenuLabel(selectedLevel2.label) === 'new pal' || (selectedLevel2Route || '').toLowerCase() === '/pal';
      if (isPalRoot) {
        return;
      }

      if (!isKnownMenuPath(pathname)) {
        return;
      }

      // Every Enterprise Brain route resolves to a real page, including the
      // section landing pages and /capabilities/[id]. The "land on the first
      // Level 3" redirect below exists for modules whose Level 2 has no screen
      // of its own, and applying it here would bounce a deep link back to the
      // first sibling.
      if (pathname.toLowerCase().startsWith(BRAIN_ROOT)) {
        return;
      }

      // Teach/Learn owns its category workspace and opens on the LMS
      // Dashboard instead of redirecting to its first tblmenumaster child.
      if (normalizeMenuLabel(selectedLevel2.label) === 'teach/learn') {
        return;
      }

      // If Level 2 has Level 3 items, navigate to the first one if current path doesn't match any Level 3
      if (selectedLevel2?.submenus?.length) {
        const currentPath = pathname.toLowerCase();
        const hasMatchingLevel3 = selectedLevel2.submenus.some((l3) => {
          // Check both link (from API) and href fields
          const linkRoute = l3.link ? mapApiLinkToRoute(l3.link) : null;
          const hrefRoute = l3.href && l3.href !== '#' ? l3.href : null;
          const targetRoute = linkRoute && linkRoute !== '#' ? linkRoute : hrefRoute;
          return targetRoute && currentPath === targetRoute.toLowerCase();
        });

        if (!hasMatchingLevel3) {
          const firstLevel3 = selectedLevel2.submenus[0];
          // Use 'link' field from API first, fallback to href
          const navigateRoute = firstLevel3.link ? mapApiLinkToRoute(firstLevel3.link) : firstLevel3.href;
          if (navigateRoute && navigateRoute !== '#') {
            router.push(navigateRoute);
          }
        }
      }
    }
    if (displayedMenuItems.length > 0) {
      hasLoadedRef.current = true;
    }
  }, [displayedMenuItems, selectedBranch, pathname, router, isKnownMenuPath]);

  const registerChatbotCloseHandler = useCallback((handler: (() => Promise<void>) | null) => {
    chatbotCloseHandlerRef.current = handler;
  }, []);

  const toggleChatbot = async () => {
    if (isChatbotOpen) {
      await chatbotCloseHandlerRef.current?.();
    }

    // Opening the assistant by hand answers the nudge, so don't leave it pending.
    setShowStuckNudge(false);
    setIsChatbotOpen(!isChatbotOpen);
  };

  // Set by the idle watcher the moment it fires, and consumed exactly once by
  // ChatbotPanel, which renders the "need a hand?" prompt as its own first bubble.
  // Opening the panel here rather than inside the watcher keeps "who owns
  // isChatbotOpen" in one place.
  const [pendingStuckPrompt, setPendingStuckPrompt] = useState<StuckPromptContext | null>(null);

  // The idle trigger no longer opens the panel itself: it shows a small popup at the
  // bottom-right. "Yes" opens the panel the ordinary way (empty chat with the
  // page-context suggested prompts); "No" just dismisses the popup.
  const [showStuckNudge, setShowStuckNudge] = useState(false);

  const handleStuck = () => {
    setShowStuckNudge(true);
  };

  const handleNudgeYes = () => {
    setShowStuckNudge(false);
    setIsChatbotOpen(true);
    setIsRightToolbarOpen(false);
  };

  const handleNudgeNo = useCallback(() => setShowStuckNudge(false), []);

  // A question put to the assistant from elsewhere on the page - today the "Ask AI" button on an exam
  // question. Opens the panel and hands it the prompt; the panel sends it once and clears it here.
  const [assistantPrompt, setAssistantPrompt] = useState<AskAssistantDetail | null>(null);

  useEffect(() => {
    const onAsk = (event: Event) => {
      const detail = (event as CustomEvent<AskAssistantDetail>).detail;
      if (!detail?.prompt) return;
      setShowStuckNudge(false);
      setIsChatbotOpen(true);
      setIsRightToolbarOpen(false);
      setAssistantPrompt(detail);
    };
    window.addEventListener(ASK_ASSISTANT_EVENT, onAsk);
    return () => window.removeEventListener(ASK_ASSISTANT_EVENT, onAsk);
  }, []);

  const handleLevel1Select = (item: MenuItem) => {
    setSelectedBranch((current) => {
      const key = getMenuKey(item);
      return current?.level1Key === key ? { level1Key: key, level2Key: '' } : { level1Key: key, level2Key: '' };
    });
  };

  const handleLevel2Select = async (submenu: SubmenuItem, parent: MenuItem) => {
    setSelectedBranch({
      level1Key: getMenuKey(parent),
      level2Key: getMenuKey(submenu),
    });
    setMasterMenuFetchedFor(null);

    // Each Enterprise Brain section has a landing page of its own listing its
    // screens with live counts, so a section click lands there rather than
    // jumping past it into the first screen. It also has no LMS master menu.
    if (isBrainMenu(parent)) {
      if (submenu.href && submenu.href !== '#') router.push(submenu.href);
      return;
    }

    // Audit module: the user log screen at /user_log is the module's only page.
    // Navigate there directly and return before the master-menu fetch or any
    // Level 3 redirect so no coming-soon stub or submenu entries can surface.
    if (normalizeMenuLabel(submenu.label) === 'audit') {
      router.push('/user_log');
      return;
    }

    await fetchMasterMenu(parent.id, submenu);

    const submenuRoute = submenu.link ? mapApiLinkToRoute(submenu.link) : submenu.href;
    if (normalizeMenuLabel(submenu.label) === 'teach/learn') {
      router.push('/teach-learn');
      return;
    }
    const isPalRoot = normalizeMenuLabel(submenu.label) === 'new pal' || (submenuRoute || '').toLowerCase() === '/pal';
    if (isPalRoot) {
      // Lands on New PAL's own overview.
      //
      // This used to push `/pal/frameworks`, which stopped being New PAL's to
      // land on when Framework moved under Curriculum Planning. Clicking
      // "New PAL" took you to a screen that had left the module, and because
      // `/pal/frameworks` is no longer claimed by NEW_PAL_LEVEL3_ITEMS the shell
      // showed New PAL's sub-nav over a page belonging to another branch.
      const query = searchParams?.toString() ?? '';
      router.push(query ? `/pal/new?${query}` : '/pal/new');
      return;
    }

    // Modules with their own dashboard (Fees, Admissions, Students, Library,
    // Hostel, Transportation) land there — Level 2 → module dashboard →
    // Level 3 screen — instead of jumping straight into the first Level 3
    // screen. selectedBranch is already set above, so the Level 3 subheader
    // still shows this module's screens for the next click.
    const dashboardRoute = resolveModuleDashboardRoute(submenu.label);
    if (dashboardRoute) {
      router.push(dashboardRoute);
      return;
    }

    if (submenu.submenus && submenu.submenus.length > 0) {
      const firstLevel3 = submenu.submenus[0];
      // Use 'link' field from API (priority) or 'href' field
      const navigateRoute = firstLevel3.link ? mapApiLinkToRoute(firstLevel3.link) : firstLevel3.href;
      if (navigateRoute && navigateRoute !== '#') {
        router.push(navigateRoute);
      }
    }
  };

  /**
   * A hit from the top-bar menu search. Level 2 reuses the sidebar's own
   * selection flow verbatim (module dashboard / New PAL / first Level 3), so a
   * searched module behaves exactly like a clicked one. Level 3 opens its screen
   * with the owning branch selected, which is what drives the sub-header.
   */
  const handleMenuSearchNavigate = async (entry: MenuSearchEntry) => {
    if (entry.level === 2 && entry.level1 && entry.level2) {
      await handleLevel2Select(entry.level2, entry.level1);
      return;
    }

    if (entry.level === 3) {
      setSelectedBranch({ level1Key: entry.level1Key, level2Key: entry.level2Key });
      setMasterMenuFetchedFor(null);
      if (entry.level1 && entry.level2) await fetchMasterMenu(entry.level1.id, entry.level2);
    }

    if (entry.route) router.push(entry.route);
  };

  // Any navigation — sidebar, search, a link in the page — closes the mobile drawer.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileNavOpen(false);
  }, [pathname]);

  // Widening past the md breakpoint brings the rail back, so the drawer has nothing left to do.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const query = window.matchMedia('(min-width: 768px)');
    const close = () => {
      if (query.matches) setMobileNavOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    query.addEventListener('change', close);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      query.removeEventListener('change', close);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  // handleMenuSearchNavigate is recreated every render; pages get a stable function that
  // always calls the latest one, so the context value only changes when the menu does.
  const menuNavigateRef = useRef(handleMenuSearchNavigate);
  useEffect(() => {
    menuNavigateRef.current = handleMenuSearchNavigate;
  });
  const shellMenu = useMemo<ShellMenuState>(
    () => ({ menuItems, loading, navigate: (entry) => menuNavigateRef.current(entry) }),
    [menuItems, loading],
  );

  const selectedL1 = useMemo(() => {
    if (!selectedBranch?.level1Key) return null;
    return displayedMenuItems.find((item) => getMenuKey(item) === selectedBranch.level1Key) ?? null;
  }, [displayedMenuItems, selectedBranch]);

  useEffect(() => {
    if (!selectedBranch?.level2Key || !selectedL1 || masterMenuFetchedFor) return;
    // Enterprise Brain screens are not backed by the LMS master-menu rights
    // table, so asking for their master menu only produces a failed request.
    if (isBrainMenu(selectedL1)) return;

      const selectedLevel2 = selectedL1.submenus?.find((submenu) => getMenuKey(submenu) === selectedBranch.level2Key);
      if (selectedLevel2) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchMasterMenu(selectedL1.id, selectedLevel2);
      }
  }, [selectedBranch, selectedL1, masterMenuFetchedFor, fetchMasterMenu]);

  const selectedL2 = useMemo(() => {
    if (!selectedBranch || !selectedL1 || !selectedBranch.level2Key) return null;
    return selectedL1.submenus?.find((submenu) => getMenuKey(submenu) === selectedBranch.level2Key) ?? null;
  }, [selectedBranch, selectedL1]);

  /**
   * Every module's category bar comes from here — Fees and Teach/Learn
   * included, which used to have a hook each. The module is resolved from the
   * selected level-2 menu's id rather than its label, because two active
   * level-2 menus are both named "Task Management".
   */
  const moduleLevel3Menu = useModuleLevel3Nav({
    selectedLevel2Id: selectedL2?.id,
    pathname,
  });

  const searchLevel3FromMenu = (items: MenuItem[], path: string): { parentLabel: string; items: Level3Item[] } | null => {
    if (!path || !items.length) return null;

    let best: { parentLabel: string; items: Level3Item[] } | null = null;
    let bestLength = -1;

    for (const item of items) {
      if (!item.submenus || !item.href || item.href.startsWith('#')) continue;
      for (const submenu of item.submenus) {
        // Check both link (from API) and href fields
        const linkRoute = submenu.link ? mapApiLinkToRoute(submenu.link) : null;
        const submenuRoute = (linkRoute && linkRoute !== '#') ? linkRoute : submenu.href;
        const submenuHref = (submenuRoute || '').toLowerCase();
        if (!submenu.submenus?.length || submenuHref === '#' || !submenuHref) continue;
        if (!path.startsWith(submenuHref) || submenuHref.length <= bestLength) continue;

        best = { parentLabel: submenu.label, items: submenu.submenus as Level3Item[] };
        bestLength = submenuHref.length;
      }
    }

    return best;
  };

  const level3Menu: { parentLabel: string; items: Level3Item[]; hideMaster?: boolean } | null = (() => {
    // Audit module: /user_log is the module's only screen. Suppress the Level 3
    // sub-header entirely so OTHER REPORTS and its sibling report tabs
    // (User Report, Dynamic Report, Complaint Report, Petty Cash Report, etc.)
    // never surface from the Audit module. The module behaves as a single-screen
    // surface — only User Log is visible, no other report pages are reachable.
    if (pathname.toLowerCase().replace(/\/+$/, '') === '/user_log') {
      return null;
    }
    // New PAL brings its own sub-nav. Every other route — including the legacy
    // PAL workspace under LMS + PAL → Test → PAL — falls through to the normal
    // menu-driven resolution below and gets whatever its own menu defines.
    //
    // The exception is Engagement, whose landing screen is New PAL Gamification:
    // arriving from Engagement keeps Engagement's own category bar, since that
    // is the module the user chose, and New PAL's bar would read as a different
    // module's navigation over it.
    const arrivedFromEngagement =
      normalizeMenuLabel(selectedL2?.label ?? '') === 'engagement' && Boolean(moduleLevel3Menu.navigation);
    const newPalItems = arrivedFromEngagement ? null : newPalLevel3Items(pathname, displayedMenuItems, newPalKnowledgeGraphEnabled);
    if (newPalItems) {
      return { parentLabel: 'New PAL', items: newPalItems };
    }
    // A module with a seeded category bar shows its categories here; each
    // links to its own page, which carries that category's menus as its own
    // tab bar. The hook returns null for every module without a bar, so those
    // fall through to the menu-driven resolution below and are unaffected. For
    // a module that has one it never returns null — it holds a loading
    // placeholder instead — so that module's old flat level-3 list is
    // unreachable, even for one frame.
    if (moduleLevel3Menu.navigation) {
      return moduleLevel3Menu.navigation;
    }
    if (selectedL2?.submenus?.length) {
      return { parentLabel: selectedL2.label, items: selectedL2.submenus as Level3Item[] };
    }
    const found = searchLevel3FromMenu(displayedMenuItems, pathname);
    if (!found) return null;
    return found;
  })();

  // The module's setup/support categories (Onboarding, Master Setup, …) move out
  // of the category bar into their own tool strip, so the bar keeps only the
  // module's working screens.
  const toolStripItems = (level3Menu?.items ?? []).filter(isToolStripCategory);
  // The bar's tabs open their own pages; the screens under a category are reached
  // from the header menu or the category page, so `children` is not passed down.
  const barItems = (level3Menu?.items ?? [])
    .filter((item) => !isToolStripCategory(item))
    .map(({ children: _children, ...item }) => item);

  // The Master button is gone, so a bar with no tabs has nothing left to show and
  // is not drawn at all rather than left as an empty strip.
  const showSubheader = barItems.length > 0;

  return (
    /*
      Wraps both the page and the assistant, because the two have to share it: pages
      register what they are showing, the panel reads it. Mounted at the shell rather
      than the root layout so it covers exactly the surface the assistant appears on.
    */
    <PageAiContextProvider>
    <ShellMenuContext.Provider value={shellMenu}>
    <div className="app-shell-background flex h-screen overflow-hidden">
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 md:hidden" onClick={() => setMobileNavOpen(false)} aria-hidden />
      )}
      <div className={`${mobileNavOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'} md:static md:z-auto md:flex`}>
        <Sidebar
          menuItems={displayedMenuItems}
          loading={loading}
          error={error}
          refetch={refetch}
          dynamicLevel2Counts={moduleLevel3Menu.level2Counts}
          onLevel1Select={handleLevel1Select}
          onLevel2Select={handleLevel2Select}
          mobileOpen={mobileNavOpen}
          onMobileClose={() => setMobileNavOpen(false)}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden px-3 pb-3 pt-3 sm:px-4 sm:pb-4">
        <Header
          onOpenNavigation={() => setMobileNavOpen(true)}
          onToggleChatbot={toggleChatbot}
          isChatbotOpen={isChatbotOpen}
          menuItems={menuItems}
          onMenuSearchNavigate={handleMenuSearchNavigate}
          toolStrip={
            toolStripItems.length > 0
              ? {
                  label: level3Menu?.parentLabel ?? '',
                  open: toolStripOpen,
                  onToggle: () => setToolStripOpen((current) => !current),
                }
              : null
          }
        />
        <div className="mt-4 flex min-h-0 flex-1 gap-4 overflow-hidden">
          <main
            className="min-w-0 flex-1 overflow-auto scrollbar-hide"
          >
            <ChatbotLayoutContext.Provider value={{ isChatbotOpen }}>
              {toolStripItems.length > 0 && (
                // Always mounted so it can animate: the row grows from 0fr to 1fr
                // while it fades in, and `invisible` keeps a closed strip out of
                // the tab order once the fade has finished.
                <div
                  aria-hidden={!toolStripOpen}
                  className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out ${
                    toolStripOpen ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="pb-4">
                      <ModuleToolStrip
                        label={level3Menu?.parentLabel ?? ''}
                        items={toolStripItems}
                        visible={toolStripOpen}
                      />
                    </div>
                  </div>
                </div>
              )}
              {showSubheader && (
                <div className="pb-4">
                  <Level3Subheader
                    items={barItems}
                    parentLabel={level3Menu?.parentLabel ?? ''}
                    mainMenuId={selectedL1?.id}
                    menuId={selectedL2?.id}
                    masterItems={fetchedMasterMenuItems}
                    masterLoading={masterMenuLoading}
                    masterMenuGroups={masterMenuGroups}
                    userProfileName={userProfileName}
                    hideMaster
                  />
                </div>
              )}
              {children}
            </ChatbotLayoutContext.Provider>
          </main>
          {isChatbotOpen && (
            <>
              {/*
                Drag to resize, arrow keys to nudge, Home/End for the extremes. Sits
                between the page and the panel because that is the edge being moved —
                a handle anywhere else would be a control for a gesture, rather than
                the thing itself.
              */}
              <div
                {...assistantPanel.handleProps}
                className={`group relative -mx-1 hidden w-2 flex-none cursor-col-resize items-center justify-center rounded outline-none md:flex ${
                  assistantPanel.isDragging ? 'bg-[#0D6EFD]/10' : 'hover:bg-[#0D6EFD]/5'
                } focus-visible:ring-2 focus-visible:ring-[#0D6EFD]/40`}
                title="Drag or use the arrow keys to resize"
              >
                <span
                  className={`h-10 w-0.5 rounded-full transition-colors ${
                    assistantPanel.isDragging
                      ? 'bg-[#0D6EFD]'
                      : 'bg-gray-300 group-hover:bg-[#0D6EFD]/60'
                  }`}
                  aria-hidden
                />
              </div>

              <div
                className="min-h-0 h-full flex-none overflow-hidden"
                style={{ width: assistantPanel.width }}
              >
                <ChatbotPanel
                  onToggleChatbot={toggleChatbot}
                  onRegisterBeforeClose={registerChatbotCloseHandler}
                  stuckPrompt={pendingStuckPrompt}
                  onStuckPromptHandled={() => setPendingStuckPrompt(null)}
                  assistantPrompt={assistantPrompt}
                  onAssistantPromptHandled={() => setAssistantPrompt(null)}
                />
              </div>
            </>
          )}
          <StuckUserAssistant chatbotOpen={isChatbotOpen || showStuckNudge} onStuck={handleStuck} />
          {showStuckNudge && !isChatbotOpen && (
            <StuckNudgePopup onYes={handleNudgeYes} onNo={handleNudgeNo} />
          )}
        </div>
        <RightFloatingToolbar
          isChatbotOpen={isChatbotOpen}
          isOpen={isRightToolbarOpen}
          onOpenChange={setIsRightToolbarOpen}
          toggleButtonRef={rightToolbarToggleRef}
        />
        <SupportButton />
      </div>
    </div>
    </ShellMenuContext.Provider>
    </PageAiContextProvider>
  );
}






