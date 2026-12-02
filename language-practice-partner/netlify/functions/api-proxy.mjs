export default async (request) => {
  const backendOrigin = process.env.RENDER_API_URL;
  if (!backendOrigin) {
    return Response.json(
      { error: "The API destination is not configured for this site yet." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let backend;
  try {
    backend = new URL(backendOrigin);
  } catch {
    return Response.json(
      { error: "The API destination is not a valid URL." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (backend.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(backend.hostname)) {
    return Response.json(
      { error: "The API destination must use HTTPS." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const incoming = new URL(request.url);
  const functionPath = "/.netlify/functions/api-proxy";
  const isApiRoute = incoming.pathname.startsWith("/api/");
  const isFunctionRoute = incoming.pathname.startsWith(`${functionPath}/`);
  const queryPath = !isApiRoute && !isFunctionRoute
    ? incoming.searchParams.get("path")
    : null;
  const apiPath = isApiRoute
    ? incoming.pathname.slice("/api/".length)
    : isFunctionRoute
      ? incoming.pathname.slice(functionPath.length + 1)
      : queryPath || "";
  if (!/^(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/i.test(apiPath)) {
    return Response.json(
      { error: "Invalid API path." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const target = new URL(`/api/${apiPath}`, backend.origin);
  for (const [key, value] of incoming.searchParams) {
    if (queryPath !== null && key === "path") continue;
    target.searchParams.append(key, value);
  }

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  headers.delete("accept-encoding");
  headers.delete("connection");

  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD"
    ? undefined
    : await request.arrayBuffer();

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: request.signal,
    });
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set("Cache-Control", "no-store");
    responseHeaders.delete("content-length");
    // Node fetch decodes compressed bodies, so the original encoding no longer applies.
    responseHeaders.delete("content-encoding");
    return new Response(method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      { error: "The chat backend could not be reached. It may be waking up; try again shortly." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
};

export const config = { path: "/api/*" };
