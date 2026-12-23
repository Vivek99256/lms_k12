'use client';

import { createContext, useContext } from 'react';

/**
 * Lets a concept's Concept Intelligence block offer "Generate missing sections" and "Regenerate" for that concept alone, without
 * threading handlers through every review row. Only the review dialog provides it; the read-only tree view has no provider and
 * shows no buttons.
 */
export type IntelligenceActions = {
  generate: (conceptKey: string) => void;
  /** Stops the queued or running generation. Nothing already written or stored changes. */
  cancel: () => void;
  /** The last generation run (progress, failed sections), shown inside the concept it concerns. */
  run: import('../_lib/idms-api').TextbookIntelligenceRun | null;
  regenerate: (conceptKey: string) => void;
  busy: boolean;
  /** Why the actions are unavailable right now (for example unsaved edits). */
  disabledReason: string | null;
};

export const IntelligenceActionsContext = createContext<IntelligenceActions | null>(null);

export function useIntelligenceActions(): IntelligenceActions | null {
  return useContext(IntelligenceActionsContext);
}
