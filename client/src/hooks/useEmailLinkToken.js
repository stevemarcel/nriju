import { useEffect, useState } from "react";

// ? Capture the link token once and scrub the URL without navigating.
export default function useEmailLinkToken() {
  // * Prefer fragment tokens, which are not sent in HTTP requests.
  const [token] = useState(
    () =>
      new URLSearchParams(window.location.hash.slice(1)).get("token") ||
      new URLSearchParams(window.location.search).get("token") ||
      "",
  );
  // ! Legacy query links remain readable; the backend still requires email/session-bound records.
  // Remove the token from the visible URL without navigating.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token") && !new URLSearchParams(url.hash.slice(1)).has("token"))
      return;
    url.searchParams.delete("token");
    if (new URLSearchParams(url.hash.slice(1)).has("token")) url.hash = "";
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  return token;
}
