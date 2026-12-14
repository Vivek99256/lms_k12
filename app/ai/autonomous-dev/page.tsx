'use client';

/** Autonomous Development is now a tab of the AI system workspace; this address is kept so old links still work. */

import { redirect } from 'next/navigation';

export default function AutonomousDevPage() {
  redirect('/ai/system?tab=dev');
}
