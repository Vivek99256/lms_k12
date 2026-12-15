import { NextRequest, NextResponse } from 'next/server';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { isSafeRelayPath, rejectOversizedBody, upstreamFailure } from '@/lib/security/request-guards';
import { parseLeadingJson } from '@/lib/leading-json';

export const runtime = 'nodejs';

function resolveTargetPath(targetPath: string): string {
  const normalized = targetPath.replace(/^\/+/, '');

  if (
    normalized === 'proxy_master' ||
    normalized.startsWith('proxy_master/') ||
    normalized === 'ajax_getproxyperiod'
  ) {
    return `school_setup/${normalized}`;
  }

  return normalized;
}

export async function GET(request: NextRequest) {
  const targetPath = request.nextUrl.searchParams.get('path');
  if (!targetPath) {
    return NextResponse.json({ message: 'Missing path parameter' }, { status: 400 });
  }
  if (!isSafeRelayPath(targetPath)) {
    return NextResponse.json({ message: 'Invalid path parameter' }, { status: 400 });
  }

  const base = API_BASE_URL.replace(/\/$/, '');
  const queryParams = new URLSearchParams(request.nextUrl.searchParams);
  queryParams.delete('path');
  const url = `${base}/${resolveTargetPath(targetPath)}`;
  const authorization = request.headers.get('authorization');
  const cookie = request.headers.get('cookie');
  const referer = request.headers.get('referer');
  const subInstituteId = request.headers.get('x-sub-institute-id');
  const academicYear = request.headers.get('x-academic-year') || request.headers.get('x-academic-year-id');

  try {
    const upstream = await fetch(`${url}?${queryParams.toString()}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(referer ? { Referer: referer } : {}),
        ...(subInstituteId ? { 'x-sub-institute-id': subInstituteId } : {}),
        ...(academicYear ? { 'x-academic-year': academicYear, 'x-academic-year-id': academicYear } : {}),
      },
      cache: 'no-store',
    });

    const text = await upstream.text();
    const payload = parseUpstreamBody(targetPath, upstream.status, text);

    return NextResponse.json(payload, { status: upstream.status });
  } catch (err) {
    // The target URL and low-level cause name internal hosts: log them, don't return them.
    return upstreamFailure('api/proxy', err);
  }
}

function parseUpstreamBody(targetPath: string, status: number, text: string): unknown {
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    // Legacy endpoints `return json_encode(...)`, so a PHP notice printed after the JSON
    // breaks the whole reply. Recover the JSON and log the junk so the backend can be fixed.
    const leading = parseLeadingJson(text);
    if (leading) {
      console.warn(
        `[api/proxy] ${targetPath} (HTTP ${status}) sent extra output after its JSON:`,
        leading.trailing.trim().slice(0, 400),
      );
      return leading.value;
    }

    console.warn(`[api/proxy] non-JSON response from ${targetPath} (HTTP ${status}):`, text.slice(0, 400));
    return { raw: text };
  }
}

export async function POST(request: NextRequest) {
  return forwardWithBody(request, 'POST');
}

export async function PUT(request: NextRequest) {
  return forwardWithBody(request, 'PUT');
}

export async function PATCH(request: NextRequest) {
  return forwardWithBody(request, 'PATCH');
}

export async function DELETE(request: NextRequest) {
  return forwardWithBody(request, 'DELETE');
}

async function forwardWithBody(request: NextRequest, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE') {
  const targetPath = request.nextUrl.searchParams.get('path');
  if (!targetPath) {
    return NextResponse.json({ message: 'Missing path parameter' }, { status: 400 });
  }
  if (!isSafeRelayPath(targetPath)) {
    return NextResponse.json({ message: 'Invalid path parameter' }, { status: 400 });
  }

  const base = API_BASE_URL.replace(/\/$/, '');
  const requestQuery = new URLSearchParams(request.nextUrl.searchParams);
  requestQuery.delete('path');
  const query = requestQuery.toString();
  const url = `${base}/${resolveTargetPath(targetPath)}${query ? `?${query}` : ''}`;

  const oversized = rejectOversizedBody(request);
  if (oversized) return oversized;

  const contentType = request.headers.get('content-type') || '';
  const bodyText = await request.text();
  const authorization = request.headers.get('authorization');
  const cookie = request.headers.get('cookie');
  const subInstituteId = request.headers.get('x-sub-institute-id');
  const academicYear = request.headers.get('x-academic-year') || request.headers.get('x-academic-year-id');

  try {
    const upstream = await fetch(url, {
      method,
      headers: {
        ...(contentType ? { 'Content-Type': contentType } : {}),
        Accept: 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(subInstituteId ? { 'x-sub-institute-id': subInstituteId } : {}),
        ...(academicYear ? { 'x-academic-year': academicYear, 'x-academic-year-id': academicYear } : {}),
      },
      body: bodyText || undefined,
      cache: 'no-store',
    });

    const text = await upstream.text();
    const payload = parseUpstreamBody(targetPath, upstream.status, text);

    return NextResponse.json(payload, { status: upstream.status });
  } catch (err) {
    // The target URL and low-level cause name internal hosts: log them, don't return them.
    return upstreamFailure('api/proxy', err);
  }
}
