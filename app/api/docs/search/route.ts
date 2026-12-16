import { NextRequest, NextResponse } from "next/server";
import { searchDocs } from "@/lib/docs/docs-service";
import { findVersionMeta, LATEST_VERSION } from "@/lib/docs/docs-types";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const version = searchParams.get("version") || LATEST_VERSION.version;
  if (!findVersionMeta(version)) {
    return NextResponse.json({ success: false, message: "Unknown documentation version", results: [] }, { status: 400 });
  }
  const query = searchParams.get("q") || "";

  if (!query || query.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    const results = searchDocs(version, query);
    return NextResponse.json({ results });
  } catch {
    // Never echo filesystem errors (they contain server paths) to the browser.
    return NextResponse.json({ success: false, message: "Search failed", results: [] }, { status: 500 });
  }
}

