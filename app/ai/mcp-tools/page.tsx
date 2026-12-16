'use client';

/** The MCP tools screen is now the "Tools (MCP)" tab of the AI system workspace; this address is kept so old links still work. */

import { redirect } from 'next/navigation';

export default function McpToolsPage() {
  redirect('/ai/system?tab=tools');
}
