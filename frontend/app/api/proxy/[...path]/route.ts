import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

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
  if (!fresh) {
    forwardParams.delete("fresh");
  }
  const qs = forwardParams.toString();
  const targetUrl = `${UPSTREAM_BASE}/api/${segments.join("/")}${qs ? `?${qs}` : ""}`;

  // Strip cookie & authorization headers so Vercel's CDN never bypasses edge caching
  const upstreamHeaders = new Headers();
  upstreamHeaders.set("Accept", "application/json");

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20_000);

    const upstreamRes = await fetch(
      targetUrl,
      fresh
        ? {
            method: "GET",
            headers: upstreamHeaders,
            signal: controller.signal,
            cache: "no-store",
          }
        : {
            method: "GET",
            headers: upstreamHeaders,
            signal: controller.signal,
            next: { revalidate: 300 },
          }
    );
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

    if (fresh) {
      return new NextResponse(bodyText, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
          "X-Geo-Radar-Proxy": "bypass",
        },
      });
    }

    return new NextResponse(bodyText, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
        "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
        "Vercel-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
        "X-Geo-Radar-Proxy": "edge-swr",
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
