'use client';

/**
 * Enterprise Brain -> Cross-Product Review landing route.
 *
 * Every other Brain section has a real landing page at its own root — most
 * through the registry-driven SectionView, which lists a section's screens
 * with live counts straight from the local `/api/brain/*` clone (see
 * app/enterprise-brain/foundation/page.tsx for that pattern). This section is
 * not registered there and never will be — SectionView's `fetchSection` would
 * 404 against a registry key that does not exist, because this section calls
 * the real external hpbrain_backend instead (see the docblock on
 * lib/brain/navigation.ts's `cross-product-review` entry). With exactly one
 * screen today, a landing page that only linked to it would add a click with
 * nothing to show in between, so this redirects straight there instead —
 * same move app/ai/mcp-tools/page.tsx already makes for a one-screen address.
 */

import { redirect } from 'next/navigation';

export default function CrossProductReviewPage() {
  redirect('/enterprise-brain/cross-product/graph-quarantine');
}
