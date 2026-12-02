// CLIENT_URL remains the canonical public URL for email and OAuth callbacks.
// Additional origins are exact, explicit browser origins, never wildcard hosts.
export function normalizeClientOrigin(value, production = false) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.hostname.includes("*") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (production && url.protocol !== "https:")
  ) {
    throw new Error(
      "Client origins must be HTTP(S) origins without credentials, paths, queries or fragments; production requires HTTPS.",
    );
  }
  return url.origin;
}
export function trustedClientOrigins(env = process.env) {
  if (!env.CLIENT_URL) throw new Error("Set CLIENT_URL to the public storefront origin.");
  const production = env.NODE_ENV === "production";
  // * Configured origins.
  const configuredOrigins = [
    env.CLIENT_URL,
    ...(env.TRUSTED_CLIENT_ORIGINS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  ];
  return new Set(configuredOrigins.map((value) => normalizeClientOrigin(value, production)));
}
export function isTrustedBrowserRequest({ origin, fetchSite }, origins) {
  // ! No Origin is normal for same-origin GETs and server-to-server requests.
  // Fetch Metadata is supplementary, not a substitute for the exact allowlist.
  return fetchSite !== "cross-site" && (!origin || origins.has(origin));
}
export function requireTrustedOrigin(req, res, next) {
  if (
    isTrustedBrowserRequest(
      { origin: req.get("Origin"), fetchSite: req.get("Sec-Fetch-Site") },
      trustedClientOrigins(),
    )
  )
    return next();
  res.set?.("Cache-Control", "no-store");
  return res.status(403).json({
    success: false,
    code: "UNTRUSTED_CLIENT_ORIGIN",
    message:
      "This website address is not approved for secure requests. Open Nriju at an approved address and try again.",
  });
}
export function requireTrustedOriginExceptGoogleCallback(req, res, next) {
  // OAuth state, session and nonce checks still apply in the callback itself.
  if (req.method === "GET" && req.path === "/google/callback") return next();
  return requireTrustedOrigin(req, res, next);
}
