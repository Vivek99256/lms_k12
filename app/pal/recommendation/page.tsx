'use client';

import { PalRecommendationScreen } from '@/app/pal/recommendation/_components/PalRecommendationScreen';

/**
 * PAL → Recommendation, reached directly from the "PAL Subjects" page
 * (`/pal`) rather than through the Tree Strip: the `/pal/*` page family is
 * a standalone, hand-built UI that never mounts `ModuleCategoryPage` (see
 * `/teach-learn/recommendation` for the Tree Strip-gated route to this
 * same screen under `moduleName="teach_learn"`). Both routes render the
 * identical `PalRecommendationScreen` — one backend, two doors in.
 */
export default function PalRecommendationPage() {
  return <PalRecommendationScreen />;
}
