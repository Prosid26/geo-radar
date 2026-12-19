import { NextRequest, NextResponse } from "next/server";

const UPSTREAM_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

export async function GET(
  request: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path || [];
  if (segments.length === 0) {
    return NextResponse.json({ error: "Missing API path" }, { status: 400 });
  }

  const incomingUrl = new URL(request.url);
  const fresh = incomingUrl.searchParams.get("fresh") === "1";

  const forwardParams = new URLSearchParams(incomingUrl.searchParams);
  forwardParams.delete("fresh");
  const qs = forwardParams.toString();
  const targetUrl = `${UPSTREAM_BASE}/api/${segments.join("/")}${qs ? `?${qs}` : ""}`;

  const cacheHeader = fresh
    ? "no-store"
    : "public, s-maxage=120, stale-while-revalidate=86400";

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25_000);

    const upstreamRes = await fetch(targetUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
      // Bypass Next.js internal Data Cache when fresh=1; otherwise let CDN header govern SWR
      cache: "no-store",
    });
    clearTimeout(timeoutId);

    const bodyText = await upstreamRes.text();
    const contentType =
      upstreamRes.headers.get("content-type") || "application/json; charset=utf-8";

    if (!upstreamRes.ok) {
      return new NextResponse(bodyText, {
        status: upstreamRes.status,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    }

    return new NextResponse(bodyText, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": cacheHeader,
        "X-Geo-Radar-Proxy": fresh ? "bypass" : "swr",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Upstream proxy fetch failed";
    return NextResponse.json(
      { error: "Upstream unavailable", detail: message },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

