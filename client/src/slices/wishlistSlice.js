import { createSlice } from "@reduxjs/toolkit";
import { toast } from "sonner";
import api from "../services/api.js";
import { clearAuth, fetchMe } from "./authSlice.js";

// * Guest and legacy wishlist storage keys.
const GUEST_WISHLIST_KEY = "nriju_guest_wishlist";
const LEGACY_WISHLIST_KEY = "nriju_wishlist";
const OWNER_MIGRATION_PREFIX = "nriju_wishlist_migration_";

let synchronizationSequence = 0;
let mutationSequence = 0;
let mutationQueue = Promise.resolve();

// ! A bare ObjectId string in `category` is a legacy artifact from an older
// API that collapsed the populated category to its _id. The storefront
// renders category.name, so drop the raw ID rather than displaying it.
const normalizeCategory = (item) => {
  if (item && typeof item.category === "string") {
    const { category, ...rest } = item;
    return rest;
  }
  return item;
};

// ? Return the stable product identity from a populated item or legacy ID.
const productIdOf = (product) => (typeof product === "string" ? product : product?._id);

// ? Determine whether a wishlist contains the requested product.
const includesProduct = (items, productId) => items.some((item) => productIdOf(item) === productId);

// ? Parse and normalize one locally stored wishlist.
const readStoredWishlist = (key) => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.map(normalizeCategory) : [];
  } catch {
    return [];
  }
};

// ? Restore only explicitly guest-owned data and discard the unscoped legacy key.
const loadGuestWishlist = () => {
  try {
    // ! The legacy key has no account identity. Adopting it as guest data can
    // migrate one account's items into the next account that signs in.
    localStorage.removeItem(LEGACY_WISHLIST_KEY);
  } catch {
    return [];
  }
  return readStoredWishlist(GUEST_WISHLIST_KEY);
};

// ? Persist guest items without mixing them with an authenticated account.
const saveGuestWishlist = (items) => {
  localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(items));
};

// ? Scope an interrupted guest merge to the account that claimed it.
const ownerMigrationKey = (ownerId) => `${OWNER_MIGRATION_PREFIX}${ownerId}`;

// ? Read a pending merge that belongs only to the requested account.
const loadOwnerMigration = (ownerId) => readStoredWishlist(ownerMigrationKey(ownerId));

// ? Persist or remove the pending merge for one account.
const saveOwnerMigration = (ownerId, items) => {
  const key = ownerMigrationKey(ownerId);
  if (items.length) localStorage.setItem(key, JSON.stringify(items));
  else localStorage.removeItem(key);
};

// ? Merge wishlist entries by stable product identity.
const mergeItems = (...collections) => {
  const merged = [];
  for (const items of collections) {
    for (const item of items) {
      const productId = productIdOf(item);
      if (productId && !includesProduct(merged, productId)) merged.push(normalizeCategory(item));
    }
  }
  return merged;
};

// ? Apply one ordered optimistic operation to a wishlist projection.
const applyMutation = (items, mutation) => {
  if (mutation.type === "clear") return [];
  if (mutation.removing) {
    return items.filter((item) => productIdOf(item) !== mutation.productId);
  }
  return includesProduct(items, mutation.productId) ? items : [...items, mutation.product];
};

// ? Project confirmed server state through every still-pending mutation.
const projectMutations = (confirmedItems, pendingMutations) =>
  pendingMutations.reduce(applyMutation, confirmedItems);

// ? Run server mutations in dispatch order so same-product operations cannot overtake each other.
const enqueueMutation = (task) => {
  const scheduled = mutationQueue.then(task, task);
  mutationQueue = scheduled.catch(() => undefined);
  return scheduled;
};

// ? Confirm that an async operation still belongs to the active account session.
const ownsActiveSession = (state, ownerId, sessionVersion) =>
  state.auth.user?._id === ownerId &&
  state.wishlist.source === "server" &&
  state.wishlist.ownerId === ownerId &&
  state.wishlist.sessionVersion === sessionVersion;

// ? Move guest data into account-scoped pending storage before any network request.
const claimGuestMigration = (state, ownerId) => {
  const storedMigration = loadOwnerMigration(ownerId);
  const inMemoryItems =
    state.source === "local" || (state.source === "migration" && state.ownerId === ownerId)
      ? state.items
      : [];
  const claimedItems = mergeItems(storedMigration, inMemoryItems);
  saveOwnerMigration(ownerId, claimedItems);
  if (state.source === "local") saveGuestWishlist([]);
  return claimedItems;
};

// * Wishlist ownership, synchronization and ordered optimistic mutation state.
const wishlistSlice = createSlice({
  name: "wishlist",
  initialState: {
    items: loadGuestWishlist(),
    confirmedItems: [],
    pendingMutations: [],
    source: "local",
    ownerId: null,
    loading: false,
    synchronizationId: null,
    sessionVersion: 0,
  },
  reducers: {
    beginSynchronization: (state, action) => {
      state.items = action.payload.items;
      state.confirmedItems = [];
      state.pendingMutations = [];
      state.source = "migration";
      state.ownerId = action.payload.ownerId;
      state.loading = true;
      state.synchronizationId = action.payload.synchronizationId;
    },
    finishSynchronization: (state, action) => {
      if (
        state.synchronizationId !== action.payload.synchronizationId ||
        state.ownerId !== action.payload.ownerId
      )
        return;
      state.items = action.payload.items.map(normalizeCategory);
      state.confirmedItems = state.items;
      state.pendingMutations = [];
      state.source = "server";
      state.loading = false;
      state.synchronizationId = null;
      saveOwnerMigration(action.payload.ownerId, []);
    },
    failSynchronization: (state, action) => {
      if (state.synchronizationId !== action.payload.synchronizationId) return;
      state.loading = false;
      state.synchronizationId = null;
    },
    toggleLocalItem: (state, action) => {
      const product = action.payload;
      const productId = productIdOf(product);
      state.items = includesProduct(state.items, productId)
        ? state.items.filter((item) => productIdOf(item) !== productId)
        : [...state.items, product];
      if (state.source === "migration") saveOwnerMigration(state.ownerId, state.items);
      else saveGuestWishlist(state.items);
    },
    clearLocalItems: (state) => {
      state.items = [];
      if (state.source === "migration") saveOwnerMigration(state.ownerId, []);
      else saveGuestWishlist([]);
    },
    beginServerMutation: (state, action) => {
      if (
        state.source !== "server" ||
        state.ownerId !== action.payload.ownerId ||
        state.sessionVersion !== action.payload.sessionVersion
      )
        return;
      state.pendingMutations.push(action.payload.mutation);
      state.items = projectMutations(state.confirmedItems, state.pendingMutations);
    },
    commitServerMutation: (state, action) => {
      if (
        state.source !== "server" ||
        state.ownerId !== action.payload.ownerId ||
        state.sessionVersion !== action.payload.sessionVersion
      )
        return;
      const mutation = state.pendingMutations.find(
        (candidate) => candidate.id === action.payload.mutationId,
      );
      if (!mutation) return;
      state.confirmedItems = applyMutation(state.confirmedItems, mutation);
      state.pendingMutations = state.pendingMutations.filter(
        (candidate) => candidate.id !== mutation.id,
      );
      state.items = projectMutations(state.confirmedItems, state.pendingMutations);
    },
    rollbackServerMutation: (state, action) => {
      if (
        state.source !== "server" ||
        state.ownerId !== action.payload.ownerId ||
        state.sessionVersion !== action.payload.sessionVersion
      )
        return;
      state.pendingMutations = state.pendingMutations.filter(
        (candidate) => candidate.id !== action.payload.mutationId,
      );
      state.items = projectMutations(state.confirmedItems, state.pendingMutations);
    },
    resetToGuest: (state) => {
      state.items = loadGuestWishlist();
      state.confirmedItems = [];
      state.pendingMutations = [];
      state.source = "local";
      state.ownerId = null;
      state.loading = false;
      state.synchronizationId = null;
      state.sessionVersion += 1;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuth, (state) => {
      wishlistSlice.caseReducers.resetToGuest(state);
    });
    builder.addCase(fetchMe.rejected, (state) => {
      wishlistSlice.caseReducers.resetToGuest(state);
    });
  },
});

const {
  beginServerMutation,
  beginSynchronization,
  clearLocalItems,
  commitServerMutation,
  failSynchronization,
  finishSynchronization,
  resetToGuest,
  rollbackServerMutation,
  toggleLocalItem,
} = wishlistSlice.actions;

// ? Merge only the active account's claimed guest products, then load its canonical wishlist.
export const synchronizeWishlist = () => async (dispatch, getState) => {
  const state = getState();
  const ownerId = state.auth.user?._id;
  if (!ownerId) return;
  if (state.wishlist.source === "server" && state.wishlist.ownerId === ownerId) return;
  if (state.wishlist.loading && state.wishlist.ownerId === ownerId) return;

  const items = claimGuestMigration(state.wishlist, ownerId);
  const synchronizationId = `${ownerId}:${++synchronizationSequence}`;
  dispatch(beginSynchronization({ items, ownerId, synchronizationId }));

  // ? Reject a response as soon as the request no longer owns the active synchronization.
  const synchronizationIsActive = () => {
    const current = getState();
    return (
      current.auth.user?._id === ownerId &&
      current.wishlist.ownerId === ownerId &&
      current.wishlist.synchronizationId === synchronizationId
    );
  };

  try {
    for (const product of items) {
      const productId = productIdOf(product);
      if (productId) await api.post("/wishlist/items", { productId });
      if (!synchronizationIsActive()) return;
    }
    const response = await api.get("/wishlist");
    if (!synchronizationIsActive()) return;
    dispatch(
      finishSynchronization({
        items: response.data.data || [],
        ownerId,
        synchronizationId,
      }),
    );
  } catch {
    if (!synchronizationIsActive()) return;
    dispatch(failSynchronization({ synchronizationId }));
    toast.error("Could not synchronize your wishlist. Refresh to retry.");
  }
};

// ? Toggle a guest item locally or persist an ordered optimistic account mutation.
export const toggleWishlist = (product) => async (dispatch, getState) => {
  const before = getState().wishlist;
  const productId = productIdOf(product);
  if (!productId) return;
  if (before.source !== "server") {
    dispatch(toggleLocalItem(product));
    return;
  }

  const ownerId = before.ownerId;
  const sessionVersion = before.sessionVersion;
  const mutation = {
    id: `wishlist:${++mutationSequence}`,
    type: "toggle",
    product: normalizeCategory(product),
    productId,
    removing: includesProduct(before.items, productId),
  };
  dispatch(beginServerMutation({ mutation, ownerId, sessionVersion }));

  await enqueueMutation(async () => {
    if (!ownsActiveSession(getState(), ownerId, sessionVersion)) {
      dispatch(rollbackServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
      return;
    }
    try {
      if (mutation.removing) await api.delete(`/wishlist/items/${productId}`);
      else await api.post("/wishlist/items", { productId });
      if (!ownsActiveSession(getState(), ownerId, sessionVersion)) return;
      dispatch(commitServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
    } catch (error) {
      if (!ownsActiveSession(getState(), ownerId, sessionVersion)) return;
      dispatch(rollbackServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
      toast.error(error.response?.data?.message || "Could not update your wishlist.");
    }
  });
};

// ? Clear the guest list locally or persist an ordered optimistic account mutation.
export const clearWishlist = () => async (dispatch, getState) => {
  const before = getState().wishlist;
  if (before.source !== "server") {
    dispatch(clearLocalItems());
    return;
  }

  const ownerId = before.ownerId;
  const sessionVersion = before.sessionVersion;
  const mutation = { id: `wishlist:${++mutationSequence}`, type: "clear" };
  dispatch(beginServerMutation({ mutation, ownerId, sessionVersion }));

  await enqueueMutation(async () => {
    if (!ownsActiveSession(getState(), ownerId, sessionVersion)) {
      dispatch(rollbackServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
      return;
    }
    try {
      await api.delete("/wishlist");
      if (!ownsActiveSession(getState(), ownerId, sessionVersion)) return;
      dispatch(commitServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
    } catch (error) {
      if (!ownsActiveSession(getState(), ownerId, sessionVersion)) return;
      dispatch(rollbackServerMutation({ mutationId: mutation.id, ownerId, sessionVersion }));
      toast.error(error.response?.data?.message || "Could not clear your wishlist.");
    }
  });
};

export const selectInWishlist = (id) => (state) => includesProduct(state.wishlist.items, id);

export { resetToGuest };
export default wishlistSlice.reducer;
