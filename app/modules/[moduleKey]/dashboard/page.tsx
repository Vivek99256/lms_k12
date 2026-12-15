import { ModuleDashboardView } from '@/app/modules/_components/module-dashboard';

/**
 * A module's dashboard, from one route: `/modules/<slug>/dashboard`.
 *
 * This is the page a module opens on when it is chosen in the main menu (see `app/data/moduleDashboards.ts`). It sits beside
 * `[categoryKey]` and, being a fixed segment, wins over it for "dashboard", so no module's category row has to change.
 */
export default async function Page({ params }: { params: Promise<{ moduleKey: string }> }) {
  const { moduleKey } = await params;

  return <ModuleDashboardView moduleKey={moduleKey} />;
}
