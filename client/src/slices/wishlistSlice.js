import { createSlice } from "@reduxjs/toolkit";
import { toast } from "sonner";
import api from "../services/api";
import { clearAuth, fetchMe } from "./authSlice";

// * Guest wishlist storage keys.
const GUEST_WISHLIST_KEY = "nriju_guest_wishlist";
const LEGACY_WISHLIST_KEY = "nriju_wishlist";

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

// ? Restore and normalize only guest-owned wishlist data.
const loadGuestWishlist = () => {
  try {
    const saved = localStorage.getItem(GUEST_WISHLIST_KEY);
    const legacy = localStorage.getItem(LEGACY_WISHLIST_KEY);
    const items = JSON.parse(saved ?? legacy ?? "[]") || [];
    localStorage.removeItem(LEGACY_WISHLIST_KEY);
    return items.map(normalizeCategory);
  } catch {
    return [];
  }
};

// ? Persist guest items without mixing them with an authenticated account.
const saveGuestWishlist = (items) => {
  localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(items));
};

// ? Return the stable product identity from a populated item or legacy ID.
const productIdOf = (product) => (typeof product === "string" ? product : product?._id);

// ? Determine whether a wishlist contains the requested product.
const includesProduct = (items, productId) => items.some((item) => productIdOf(item) === productId);

// * Wishlist ownership, synchronization and optimistic mutation state.
const wishlistSlice = createSlice({
  name: "wishlist",
  initialState: {
    items: loadGuestWishlist(),
    confirmedItems: [],
    source: "local",
    ownerId: null,
    loading: false,
  },
  reducers: {
    beginSynchronization: (state) => {
      state.loading = true;
    },
    finishSynchronization: (state, action) => {
      state.items = action.payload.items.map(normalizeCategory);
      state.confirmedItems = state.items;
      state.source = "server";
      state.ownerId = action.payload.ownerId;
      state.loading = false;
      saveGuestWishlist([]);
    },
    failSynchronization: (state) => {
      state.loading = false;
    },
    toggleItem: (state, action) => {
      const product = action.payload;
      const productId = productIdOf(product);
      state.confirmedItems = [...state.items];
      state.items = includesProduct(state.items, productId)
        ? state.items.filter((item) => productIdOf(item) !== productId)
        : [...state.items, product];
      if (state.source === "local") saveGuestWishlist(state.items);
    },
    clearItems: (state) => {
      state.confirmedItems = [...state.items];
      state.items = [];
      if (state.source === "local") saveGuestWishlist([]);
    },
    restoreConfirmedItems: (state) => {
      state.items = state.confirmedItems;
      if (state.source === "local") saveGuestWishlist(state.items);
    },
    resetToGuest: (state) => {
      state.items = loadGuestWishlist();
      state.confirmedItems = [];
      state.source = "local";
      state.ownerId = null;
      state.loading = false;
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
  beginSynchronization,
  clearItems,
  failSynchronization,
  finishSynchronization,
  resetToGuest,
  restoreConfirmedItems,
  toggleItem,
} = wishlistSlice.actions;

// ? Merge guest products into the signed-in account, then load its canonical wishlist.
export const synchronizeWishlist = () => async (dispatch, getState) => {
  const state = getState();
  const userId = state.auth.user?._id;
  if (!userId || state.wishlist.loading) return;
  if (state.wishlist.source === "server" && state.wishlist.ownerId === userId) return;

  const guestProducts = state.wishlist.source === "local" ? state.wishlist.items : [];
  dispatch(beginSynchronization());
  try {
    for (const product of guestProducts) {
      const productId = productIdOf(product);
      if (productId) await api.post("/wishlist/items", { productId });
    }
    const response = await api.get("/wishlist");
    dispatch(
      finishSynchronization({
        items: response.data.data || [],
        ownerId: userId,
      }),
    );
  } catch {
    dispatch(failSynchronization());
    toast.error("Could not synchronize your wishlist. Refresh to retry.");
  }
};

// ? Toggle a guest item locally or persist it to the signed-in owner's wishlist.
export const toggleWishlist = (product) => async (dispatch, getState) => {
  const before = getState().wishlist;
  const productId = productIdOf(product);
  const removing = includesProduct(before.items, productId);
  dispatch(toggleItem(product));
  if (before.source !== "server") return;

  try {
    if (removing) await api.delete(`/wishlist/items/${productId}`);
    else await api.post("/wishlist/items", { productId });
  } catch (error) {
    dispatch(restoreConfirmedItems());
    toast.error(error.response?.data?.message || "Could not update your wishlist.");
  }
};

// ? Clear the guest list locally or clear the current owner's server wishlist.
export const clearWishlist = () => async (dispatch, getState) => {
  const source = getState().wishlist.source;
  dispatch(clearItems());
  if (source !== "server") return;

  try {
    await api.delete("/wishlist");
  } catch (error) {
    dispatch(restoreConfirmedItems());
    toast.error(error.response?.data?.message || "Could not clear your wishlist.");
  }
};

export const selectInWishlist = (id) => (state) => includesProduct(state.wishlist.items, id);

export { resetToGuest };
export default wishlistSlice.reducer;
