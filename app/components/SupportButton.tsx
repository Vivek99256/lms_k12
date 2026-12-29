'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { Headset } from 'lucide-react';
import { isAdminProfile } from '@/lib/ai/adapters/shared-utils';

const SUPPORT_URL = 'https://g2gv0.vercel.app/portal/login';

/**
 * Read from storage rather than useAuth()'s menuContext, same reasoning as
 * isStudentSession() in DashboardShell.tsx: that context is populated in an
 * effect and empty on first paint, so a context-based check would flash the
 * button for a non-admin before removing it.
 */
function isAdminSession() {
  if (typeof window === 'undefined') return false;

  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}');
    const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}');

    return isAdminProfile(
      String(menuContext.user_profile_name ?? userData.user_profile ?? userData.user_profile_name ?? ''),
    );
  } catch {
    return false;
  }
}

export default function SupportButton() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted || !isAdminSession()) {
    return null;
  }

  const button = (
    // A real anchor + target="_blank" navigates like any link click, so it is never
    // subject to a popup blocker the way a script-called window.open() can be —
    // that's what made this silently do nothing on some browsers/sites in production.
    <a
      href={SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-6 right-6 z-[60] flex h-12 w-12 items-center justify-center rounded-full bg-[#0D6EFD] text-white shadow-[0_12px_28px_rgba(13,110,253,0.35)] transition-transform duration-200 hover:scale-105 hover:bg-[#0b5ed7]"
      title="Support"
      aria-label="Open support portal"
    >
      <Headset className="h-5 w-5" />
    </a>
  );

  if (typeof document === 'undefined') {
    return button;
  }

  return createPortal(button, document.body);
}
