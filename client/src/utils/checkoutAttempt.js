// * Address fields included in the canonical digest for each fulfilment type.
const PICKUP_ADDRESS_FIELDS = ["phone"];
const DELIVERY_ADDRESS_FIELDS = ["name", "phone", "line1", "line2", "city", "state"];

// ! Only a random key, request digest and recovered order ID are persisted, never the address.
const storageKey = (userId) => `nriju:checkout-attempt:${userId}`;

export const readCheckoutAttempt = (userId) => {
  if (!userId) return null;
  const stored = localStorage.getItem(storageKey(userId));
  if (!stored) return null;
  const attempt = JSON.parse(stored);
  if (typeof attempt?.key !== "string" || typeof attempt?.fingerprint !== "string") {
    throw new Error("Your saved checkout could not be read. Check My orders before trying again.");
  }
  return attempt;
};

export const saveCheckoutAttempt = (userId, attempt) =>
  localStorage.setItem(storageKey(userId), JSON.stringify(attempt));

export const forgetCheckoutAttempt = (userId) => localStorage.removeItem(storageKey(userId));

export const isCheckoutStorageEvent = (event, userId) =>
  event.key === storageKey(userId) || event.key === null;

// ! Serialize reservation and reset across tabs; never fall back to independent keys.
export const withCheckoutLock = (userId, operation) => {
  if (
    !userId ||
    !globalThis.navigator?.locks ||
    !globalThis.crypto?.subtle ||
    !globalThis.crypto?.randomUUID
  ) {
    throw new Error(
      "Secure checkout storage is unavailable. Use a supported browser over HTTPS or localhost.",
    );
  }
  return navigator.locks.request(storageKey(userId), operation);
};

export const checkoutRequestDigest = async (payload) => {
  const address = payload.shippingAddress || {};
  const merged = new Map();
  for (const { productId, quantity } of payload.items) {
    const id = String(productId).toLowerCase();
    merged.set(id, (merged.get(id) || 0) + Number(quantity));
  }
  const items = [...merged.entries()].sort();
  const canonical = JSON.stringify({
    items,
    deliveryMethod: payload.deliveryMethod,
    paymentMethod: payload.paymentMethod,
    couponCode: (payload.couponCode || "").trim().toUpperCase(),
    pickupLocationId:
      payload.deliveryMethod === "pickup"
        ? String(payload.pickupLocationId || "").toLowerCase()
        : "",
    shippingAddress: (payload.deliveryMethod === "pickup"
      ? PICKUP_ADDRESS_FIELDS
      : DELIVERY_ADDRESS_FIELDS
    ).map((field) => (address[field] || "").trim()),
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

// ! Call only while holding the user-specific checkout lock.
export const reserveCheckoutAttempt = async (userId, payload) => {
  const fingerprint = await checkoutRequestDigest(payload);
  const previous = readCheckoutAttempt(userId);
  if (previous) {
    if (previous.fingerprint !== fingerprint) {
      throw new Error(
        "A previous checkout is saved. Check it or start a new checkout before changing your order.",
      );
    }
    return previous;
  }
  const attempt = { key: crypto.randomUUID(), fingerprint };
  saveCheckoutAttempt(userId, attempt);
  return attempt;
};
