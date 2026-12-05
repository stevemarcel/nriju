import test from "node:test";
import assert from "node:assert/strict";

// * In-memory browser storage used by the client slice under Node.
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
};

const api = (await import("../../client/src/services/api.js")).default;
const authModule = await import("../../client/src/slices/authSlice.js");
const { clearAuth, setUser } = authModule;

// ? Create a small Redux-compatible store for slice and thunk regression tests.
const createTestStore = (wishlistReducer, user = null) => {
  let state = {
    auth: { ...authModule.default(undefined, { type: "test/init" }), user },
    wishlist: wishlistReducer(undefined, { type: "test/init" }),
  };
  const getState = () => state;
  const dispatch = (action) => {
    if (typeof action === "function") return action(dispatch, getState);
    state = {
      auth: authModule.default(state.auth, action),
      wishlist: wishlistReducer(state.wishlist, action),
    };
    return action;
  };
  return { dispatch, getState };
};

// ? Import a fresh slice instance so each test receives fresh module queues and initial state.
const freshWishlistModule = (label) =>
  import(`../../client/src/slices/wishlistSlice.js?test=${label}-${Date.now()}`);

// ? Expose explicit control over one pending mock request.
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
};

test("discards legacy unscoped wishlist storage instead of assigning it to a new account", async () => {
  storage.clear();
  storage.set("nriju_wishlist", JSON.stringify([{ _id: "legacy-product" }]));
  const wishlist = await freshWishlistModule("legacy");
  const store = createTestStore(wishlist.default, { _id: "account-a" });

  assert.deepEqual(store.getState().wishlist.items, []);
  assert.equal(storage.has("nriju_wishlist"), false);
  assert.equal(storage.has("nriju_guest_wishlist"), false);
});

test("keeps a claimed guest merge scoped to its owner when logout occurs in flight", async () => {
  storage.clear();
  storage.set("nriju_guest_wishlist", JSON.stringify([{ _id: "guest-product" }]));
  const wishlist = await freshWishlistModule("logout");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  const pendingPost = deferred();
  const postStarted = deferred();
  let getCalls = 0;
  api.post = async () => {
    postStarted.resolve();
    return pendingPost.promise;
  };
  api.get = async () => {
    getCalls += 1;
    return { data: { data: [] } };
  };

  const synchronization = store.dispatch(wishlist.synchronizeWishlist());
  await postStarted.promise;
  assert.deepEqual(JSON.parse(storage.get("nriju_guest_wishlist")), []);
  assert.deepEqual(JSON.parse(storage.get("nriju_wishlist_migration_account-a")), [
    { _id: "guest-product" },
  ]);

  store.dispatch(clearAuth());
  pendingPost.resolve({ data: { success: true } });
  await synchronization;

  assert.equal(getCalls, 0);
  assert.equal(store.getState().wishlist.source, "local");
  assert.equal(store.getState().wishlist.ownerId, null);
  assert.deepEqual(store.getState().wishlist.items, []);
});

test("ignores an older account response after a direct account switch", async () => {
  storage.clear();
  const wishlist = await freshWishlistModule("switch");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  const accountAResponse = deferred();
  const accountAStarted = deferred();
  let getCalls = 0;
  api.post = async () => ({ data: { success: true } });
  api.get = async () => {
    getCalls += 1;
    if (getCalls === 1) {
      accountAStarted.resolve();
      return accountAResponse.promise;
    }
    return { data: { data: [{ _id: "account-b-product" }] } };
  };

  const accountASynchronization = store.dispatch(wishlist.synchronizeWishlist());
  await accountAStarted.promise;
  store.dispatch(setUser({ _id: "account-b" }));
  await store.dispatch(wishlist.synchronizeWishlist());
  accountAResponse.resolve({ data: { data: [{ _id: "account-a-product" }] } });
  await accountASynchronization;

  assert.equal(store.getState().wishlist.ownerId, "account-b");
  assert.deepEqual(store.getState().wishlist.items, [{ _id: "account-b-product" }]);
});

test("retains a failed merge for the same owner and clears it only after retry succeeds", async () => {
  storage.clear();
  storage.set("nriju_guest_wishlist", JSON.stringify([{ _id: "guest-product" }]));
  const wishlist = await freshWishlistModule("retry");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  api.post = async () => {
    throw new Error("temporary failure");
  };
  api.get = async () => ({ data: { data: [] } });

  await store.dispatch(wishlist.synchronizeWishlist());
  assert.equal(store.getState().wishlist.source, "migration");
  assert.equal(store.getState().wishlist.loading, false);
  assert.deepEqual(store.getState().wishlist.items, [{ _id: "guest-product" }]);
  assert.equal(storage.has("nriju_wishlist_migration_account-a"), true);

  api.post = async () => ({ data: { success: true } });
  api.get = async () => ({ data: { data: [{ _id: "guest-product" }] } });
  await store.dispatch(wishlist.synchronizeWishlist());

  assert.equal(store.getState().wishlist.source, "server");
  assert.equal(storage.has("nriju_wishlist_migration_account-a"), false);
  assert.deepEqual(store.getState().wishlist.items, [{ _id: "guest-product" }]);
});

test("rolls back only the failed optimistic operation while preserving a later success", async () => {
  storage.clear();
  const wishlist = await freshWishlistModule("rollback");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  api.get = async () => ({ data: { data: [{ _id: "confirmed-product" }] } });
  api.post = async () => ({ data: { success: true } });
  await store.dispatch(wishlist.synchronizeWishlist());

  const failedRequest = deferred();
  api.post = async (_path, body) => {
    if (body.productId === "failed-product") return failedRequest.promise;
    return { data: { success: true } };
  };
  const failedToggle = store.dispatch(wishlist.toggleWishlist({ _id: "failed-product" }));
  const successfulToggle = store.dispatch(wishlist.toggleWishlist({ _id: "successful-product" }));
  assert.deepEqual(
    store.getState().wishlist.items.map((item) => item._id),
    ["confirmed-product", "failed-product", "successful-product"],
  );

  failedRequest.reject(new Error("rejected mutation"));
  await Promise.all([failedToggle, successfulToggle]);

  assert.deepEqual(
    store.getState().wishlist.items.map((item) => item._id),
    ["confirmed-product", "successful-product"],
  );
  assert.deepEqual(store.getState().wishlist.items, store.getState().wishlist.confirmedItems);
  assert.deepEqual(store.getState().wishlist.pendingMutations, []);
});

test("ignores an optimistic mutation response after logout", async () => {
  storage.clear();
  const wishlist = await freshWishlistModule("mutation-logout");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  api.get = async () => ({ data: { data: [{ _id: "confirmed-product" }] } });
  await store.dispatch(wishlist.synchronizeWishlist());

  const pendingPost = deferred();
  api.post = async () => pendingPost.promise;
  const toggle = store.dispatch(wishlist.toggleWishlist({ _id: "pending-product" }));
  assert.deepEqual(
    store.getState().wishlist.items.map((item) => item._id),
    ["confirmed-product", "pending-product"],
  );

  store.dispatch(clearAuth());
  pendingPost.resolve({ data: { success: true } });
  await toggle;

  assert.equal(store.getState().wishlist.source, "local");
  assert.equal(store.getState().wishlist.ownerId, null);
  assert.deepEqual(store.getState().wishlist.items, []);
  assert.deepEqual(store.getState().wishlist.pendingMutations, []);
});

test("reprojects later optimistic work when an earlier clear fails", async () => {
  storage.clear();
  const wishlist = await freshWishlistModule("clear-rollback");
  const store = createTestStore(wishlist.default, { _id: "account-a" });
  api.get = async () => ({
    data: { data: [{ _id: "confirmed-a" }, { _id: "confirmed-b" }] },
  });
  await store.dispatch(wishlist.synchronizeWishlist());

  const failedClearRequest = deferred();
  api.delete = async (path) => {
    if (path === "/wishlist") return failedClearRequest.promise;
    return { data: { success: true } };
  };
  api.post = async () => ({ data: { success: true } });
  const failedClear = store.dispatch(wishlist.clearWishlist());
  const laterToggle = store.dispatch(wishlist.toggleWishlist({ _id: "later-product" }));
  assert.deepEqual(store.getState().wishlist.items, [{ _id: "later-product" }]);

  failedClearRequest.reject(new Error("rejected clear"));
  await Promise.all([failedClear, laterToggle]);

  assert.deepEqual(
    store.getState().wishlist.items.map((item) => item._id),
    ["confirmed-a", "confirmed-b", "later-product"],
  );
});
