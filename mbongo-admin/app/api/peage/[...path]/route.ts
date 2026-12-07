import { NextRequest, NextResponse } from "next/server";
const SESSION = "mbongo_toll_session";
type Context = { params: Promise<{ path: string[] }> };
const allowed =
  /^(?:auth\/(?:login|logout|password|me)|shifts(?:\/[^/]+\/(?:submit|review))?|tickets\/lookup|attempts(?:\/by-key\/[^/]+|\/[^/]+(?:\/(?:settle|refund|print|qr))?)?|history|passages\/consume|synchronise|public\/(?:receipts|demo-payer)\/[A-Za-z0-9_-]{43})$/;
async function forward(req: NextRequest, ctx: Context) {
  const { path } = await ctx.params;
  if (
    path.some((p) => !p || /[\\/%?#]/.test(p) || p === "." || p === "..") ||
    !allowed.test(path.join("/"))
  )
    return NextResponse.json(
      { message: "Route péage inconnue" },
      { status: 404 },
    );
  const backend = process.env.TOLL_BACKEND_API_URL;
  if (!backend)
    return NextResponse.json(
      { message: "Démonstration péage non configurée sur cet environnement" },
      { status: 503 },
    );
  const expectedOrigin = process.env.TOLL_WEB_ORIGIN ?? req.nextUrl.origin;
  const allowedOrigins = (process.env.TOLL_WEB_ORIGINS ?? expectedOrigin).split(",").map(value => value.trim()).filter(Boolean);
  if (
    !["GET", "HEAD"].includes(req.method) &&
    (!req.headers.get("origin") || !allowedOrigins.includes(req.headers.get("origin")!))
  )
    return NextResponse.json(
      { message: "Origine non autorisée" },
      { status: 403 },
    );
  const route = path.join("/");
  const isPublic = route.startsWith("public/") || route === "auth/login";
  const session = req.cookies.get(SESSION)?.value;
  if (!isPublic && !session)
    return NextResponse.json(
      { message: "Connexion péage requise" },
      { status: 401 },
    );
  const body = ["GET", "HEAD"].includes(req.method)
    ? undefined
    : await req.text();
  if (body && body.length > 16384)
    return NextResponse.json(
      { message: "Requête trop volumineuse" },
      { status: 413 },
    );
  try {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (process.env.TOLL_DEMO_GATEWAY_SECRET) headers['x-toll-demo-gateway'] = process.env.TOLL_DEMO_GATEWAY_SECRET;
    if (!isPublic && session) headers.authorization = "Bearer " + session;
    const url = new URL(
      "/toll/" + path.map(encodeURIComponent).join("/"),
      backend,
    );
    url.search = req.nextUrl.search;
    const response = await fetch(url, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    const ct = response.headers.get("content-type") ?? "application/json";
    let value: ArrayBuffer | string;
    let newToken: string | undefined;
    if ((route === "auth/login" || route === "auth/password") && response.ok) {
      const data = await response.json();
      newToken = data.accessToken;
      delete data.accessToken;
      value = JSON.stringify(data);
    } else value = await response.arrayBuffer();
    const out = new NextResponse(value, {
      status: response.status,
      headers: {
        "content-type": ct,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex, nofollow, noarchive",
        "referrer-policy": "no-referrer",
      },
    });
    if (newToken)
      out.cookies.set(SESSION, newToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/api/peage",
        maxAge: 8 * 3600,
      });
    // A late 401 for an old token must not erase a freshly rotated cookie.
    // Authentication failures are handled by the caller; explicit logout clears it.
    if (route === "auth/logout" && (response.ok || response.status === 401))
      out.cookies.set(SESSION, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/api/peage",
        maxAge: 0,
      });
    return out;
  } catch {
    return NextResponse.json(
      {
        message:
          "Résultat réseau indisponible. Vérifiez l’opération existante avant toute nouvelle tentative.",
      },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
export const GET = forward;
export const POST = forward;
