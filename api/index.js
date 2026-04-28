export const config = { runtime: "edge" };

const TARGET_BASE = (process.env.TARGET_DOMAIN || "").replace(/\/$/, "");

// Define your exact secret path here to isolate proxy traffic
const SECRET_PATH = "/my-secret-path"; 

const STRIP_HEADERS = new Set([
  "host", "connection", "keep-alive", "proxy-authenticate",
  "proxy-authorization", "te", "trailer", "transfer-encoding",
  "upgrade", "forwarded", "x-forwarded-host", "x-forwarded-proto",
  "x-forwarded-port",
]);

export default async function handler(req) {
  const url = new URL(req.url);

  // DECOY ROUTING: If the path does not start with your secret path, serve fake content.
  if (!url.pathname.startsWith(SECRET_PATH)) {
    return new Response(
      `<!DOCTYPE html>
      <html lang="en">
      <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>React Hobby Project</title>
          <style>body { font-family: sans-serif; text-align: center; margin-top: 20%; }</style>
      </head>
      <body>
          <h1>Development Environment</h1>
          <p>This application is currently in development.</p>
      </body>
      </html>`,
      {
        status: 200,
        headers: { "Content-Type": "text/html", "Cache-Control": "public, max-age=3600" },
      }
    );
  }

  // PROXY ROUTING: Only execute if the secret path is hit
  if (!TARGET_BASE) {
    return new Response("Misconfigured: TARGET_DOMAIN is not set", { status: 500 });
  }

  try {
    const targetUrl = TARGET_BASE + url.pathname + url.search;
    const out = new Headers();
    let clientIp = null;
    
    for (const [k, v] of req.headers) {
      if (STRIP_HEADERS.has(k)) continue;
      if (k.startsWith("x-vercel-")) continue;
      if (k === "x-real-ip") { clientIp = v; continue; }
      if (k === "x-forwarded-for") { if (!clientIp) clientIp = v; continue; }
      out.set(k, v);
    }
    if (clientIp) out.set("x-forwarded-for", clientIp);

    const method = req.method;
    const hasBody = method !== "GET" && method !== "HEAD";

    return await fetch(targetUrl, {
      method,
      headers: out,
      body: hasBody ? req.body : undefined,
      duplex: "half",
      redirect: "manual",
    });
  } catch (err) {
    console.error("relay error:", err);
    return new Response("Bad Gateway", { status: 502 });
  }
}