import { useEffect, useState } from "react";

// Capture the bearer token once; remove it from the address bar without navigating.
// Fragment links keep tokens out of HTTP request logs. Legacy query links are accepted
// by the UI but the backend rejects records not bound to email and session version.
export default function useEmailLinkToken() {
  const [token] = useState(
    () =>
      new URLSearchParams(window.location.hash.slice(1)).get("token") ||
      new URLSearchParams(window.location.search).get("token") ||
      "",
  );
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
