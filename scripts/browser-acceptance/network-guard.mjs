import http from "node:http";
import https from "node:https";

// * Only loopback traffic is permitted in an ordinary browser acceptance application process.
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

// ? Normalize request inputs into a URL when possible.
const requestUrl = (input, options) => {
  if (input instanceof URL) return input;
  if (typeof input === "string") return new URL(input);
  const requestOptions = input && typeof input === "object" ? input : options || {};
  const protocol = requestOptions.protocol || "http:";
  const hostname = requestOptions.hostname || requestOptions.host || "localhost";
  const port = requestOptions.port ? `:${requestOptions.port}` : "";
  const pathname = requestOptions.path || "/";
  return new URL(`${protocol}//${hostname}${port}${pathname}`);
};

// ? Refuse any outbound request that is not addressed to loopback.
const assertLoopback = (url) => {
  if (!["http:", "https:"].includes(url.protocol) || !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error("External network access is disabled during browser acceptance.");
  }
};

// ? Wrap Node HTTP clients without changing their loopback behavior.
const guardedRequest = (original) =>
  function guarded(input, options, callback) {
    assertLoopback(requestUrl(input, options));
    return original.call(this, input, options, callback);
  };

// ? Preserve get semantics while enforcing the same destination policy.
const guardedGet = (original) =>
  function guarded(input, options, callback) {
    assertLoopback(requestUrl(input, options));
    return original.call(this, input, options, callback);
  };

http.request = guardedRequest(http.request);
http.get = guardedGet(http.get);
https.request = guardedRequest(https.request);
https.get = guardedGet(https.get);

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? new URL(input.url) : new URL(String(input));
  assertLoopback(url);
  return originalFetch(input, init);
};
