import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../services/api";
import { clearAuth, fetchMe } from "./authSlice";
import { toast } from "sonner";

// ? Restore only guest-owned cart data.
const loadCart = () => {
  try {
    // ! Legacy storage mixed account and guest carts; do not import an unowned cart.
    localStorage.removeItem("nriju_cart");
    return normalizeItems(JSON.parse(localStorage.getItem("nriju_guest_cart") || "[]"));
  } catch {
    return [];
  }
};

// ? Persist the guest cart separately from the account cart.
const saveCart = (items) => {
  localStorage.setItem("nriju_guest_cart", JSON.stringify(items));
};

const idOf = (value) => (value && typeof value === "object" ? value._id : value);

export const getCartItemProductId = (item) => item?.productId || idOf(item?.product);

// Keep the populated product document in every cart item. Server cart responses
// already provide it, and guest additions provide it from the product card. The
// duplicated display fields keep existing consumers simple and preserve support
// for carts saved by older versions of the app.
const normalizeItem = (item = {}) => {
  const sourceProduct = item.product && typeof item.product === "object" ? item.product : null;
  const productId = item.productId || idOf(item.product);
  const product =
    sourceProduct ||
    (productId
      ? {
          _id: productId,
          name: item.name,
          price: item.price,
          images: item.image ? [item.image] : [],
          unit: item.unit,
          category: item.categoryId,
        }
      : null);

  return {
    ...item,
    product,
    productId,
    name: product?.name ?? item.name ?? "",
    price: product?.price ?? item.price ?? 0,
    image: product?.images?.[0] ?? item.image ?? "",
    unit: product?.unit ?? item.unit ?? "",
    categoryId: idOf(product?.category) ?? item.categoryId ?? null,
  };
};

const normalizeItems = (items = []) => items.map(normalizeItem);

// ? Load the account cart without discarding a guest cart on a 401.
export const fetchCart = createAsyncThunk("cart/fetch", async () => {
  try {
    const res = await api.get("/cart");
    return res.data.data || [];
  } catch (err) {
    // ! Anonymous requests leave the guest cart intact.
    if (err?.response?.status === 401) return null;
    throw err;
  }
});

export const addToCart = createAsyncThunk(
  "cart/add",
  async ({ productId, quantity = 1, categoryId }, { rejectWithValue }) => {
    try {
      const res = await api.post("/cart/items", {
        productId,
        quantity,
        categoryId,
      });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to add to cart.");
    }
  },
);

export const updateCartItem = createAsyncThunk(
  "cart/update",
  async ({ productId, quantity }, { rejectWithValue }) => {
    try {
      const res = await api.put(`/cart/items/${productId}`, { quantity });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to update quantity.");
    }
  },
);

export const removeCartItem = createAsyncThunk(
  "cart/remove",
  async (productId, { rejectWithValue }) => {
    try {
      await api.delete(`/cart/items/${productId}`);
      return productId;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to remove item.");
    }
  },
);

export const clearCart = createAsyncThunk("cart/clear", async (_, { rejectWithValue }) => {
  try {
    await api.delete("/cart");
    return [];
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || "Failed to clear cart.");
  }
});

// ? Merge guest items once after sign-in, or load the existing account cart.
export const mergeGuestCart = createAsyncThunk(
  "cart/mergeGuest",
  async (_, { getState }) => {
    const { items, source } = getState().cart;
    if (source !== "local" || !items.length) {
      const res = await api.get("/cart");
      return res.data.data || [];
    }
    const res = await api.post("/cart/merge", {
      items: items.map((item) => ({
        productId: getCartItemProductId(item),
        quantity: item.quantity,
      })),
    });
    return res.data.data || [];
  },
  { condition: (_, { getState }) => !getState().cart.requests.mergeGuestCart },
);

// * Cart ownership, optimistic state and request tracking.
const cartSlice = createSlice({
  name: "cart",
  initialState: {
    items: loadCart(),
    // Snapshot of the last confirmed state for rollback.
    confirmedItems: [],
    loading: false,
    error: null,
    // Cart ownership: local guest data or server account data.
    source: "local",
    accountRequest: false,
    requests: {},
  },
  reducers: {
    // Optimistic local update (guest flow or fallback)
    addLocal: (state, action) => {
      const normalized = normalizeItem(action.payload);
      const { productId, quantity = 1 } = normalized;
      const existing = state.items.find((item) => getCartItemProductId(item) === productId);
      if (existing) {
        existing.quantity += quantity;
        existing.product = normalized.product;
        existing.productId = normalized.productId;
        existing.name = normalized.name;
        existing.price = normalized.price;
        existing.image = normalized.image;
        existing.unit = normalized.unit;
        existing.categoryId = normalized.categoryId;
      } else {
        state.items.push({ ...normalized, quantity });
      }
      saveCart(state.items);
    },
    updateLocal: (state, action) => {
      const { productId, quantity } = action.payload;
      const item = state.items.find((cartItem) => getCartItemProductId(cartItem) === productId);
      if (item) {
        item.quantity = Math.max(1, quantity);
        saveCart(state.items);
      }
    },
    removeLocal: (state, action) => {
      state.items = state.items.filter((item) => getCartItemProductId(item) !== action.payload);
      saveCart(state.items);
    },
    clearLocal: (state) => {
      state.items = [];
      saveCart(state.items);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCart.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.fetchCart = action.meta.requestId;
        state.loading = true;
      })
      .addCase(fetchCart.fulfilled, (state, action) => {
        if (state.requests.fetchCart !== action.meta.requestId) return;
        delete state.requests.fetchCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        // ! A null response preserves guest ownership.
        if (action.payload !== null) {
          state.items = normalizeItems(action.payload);
          state.confirmedItems = state.items;
          state.source = "server";
          saveCart([]);
        }
        state.loading = false;
      })
      .addCase(fetchCart.rejected, (state, action) => {
        if (state.requests.fetchCart !== action.meta.requestId) return;
        delete state.requests.fetchCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.loading = false;
      })
      // ---
      // Optimistic Add
      .addCase(addToCart.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.addToCart = action.meta.requestId;
        // * Snapshot before the optimistic update.
        state.confirmedItems = [...state.items];
        // Apply the optimistic quantity change before the request completes.
        const normalized = normalizeItem(action.meta.arg);
        const { productId, quantity = 1 } = normalized;
        const existing = state.items.find((item) => getCartItemProductId(item) === productId);
        if (existing) {
          existing.quantity += quantity;
        } else {
          state.items.push({ ...normalized, quantity });
        }
      })
      .addCase(addToCart.fulfilled, (state, action) => {
        if (state.requests.addToCart !== action.meta.requestId) return;
        delete state.requests.addToCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = normalizeItems(action.payload);
        state.confirmedItems = state.items;
        state.source = "server";
        saveCart([]);
      })
      .addCase(addToCart.rejected, (state, action) => {
        if (state.requests.addToCart !== action.meta.requestId) return;
        delete state.requests.addToCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = state.confirmedItems;
        toast.error(action.payload || "Could not add item to cart.");
      })
      // ---
      // Optimistic Update
      .addCase(updateCartItem.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.updateCartItem = action.meta.requestId;
        state.confirmedItems = [...state.items];
        const { productId, quantity } = action.meta.arg;
        const item = state.items.find((cartItem) => getCartItemProductId(cartItem) === productId);
        if (item) {
          item.quantity = Math.max(1, quantity);
        }
      })
      .addCase(updateCartItem.fulfilled, (state, action) => {
        if (state.requests.updateCartItem !== action.meta.requestId) return;
        delete state.requests.updateCartItem;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = normalizeItems(action.payload);
        state.confirmedItems = state.items;
        saveCart([]);
      })
      .addCase(updateCartItem.rejected, (state, action) => {
        if (state.requests.updateCartItem !== action.meta.requestId) return;
        delete state.requests.updateCartItem;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = state.confirmedItems;
        toast.error(action.payload || "Could not update quantity.");
      })
      // ---
      // Optimistic Remove
      .addCase(removeCartItem.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.removeCartItem = action.meta.requestId;
        state.confirmedItems = [...state.items];
        state.items = state.items.filter((item) => getCartItemProductId(item) !== action.meta.arg);
      })
      .addCase(removeCartItem.fulfilled, (state, action) => {
        if (state.requests.removeCartItem !== action.meta.requestId) return;
        delete state.requests.removeCartItem;
        state.accountRequest = Object.keys(state.requests).length > 0;
        // action.payload is the productId in this case
        state.items = state.items.filter((item) => getCartItemProductId(item) !== action.payload);
        state.confirmedItems = state.items;
        saveCart([]);
      })
      .addCase(removeCartItem.rejected, (state, action) => {
        if (state.requests.removeCartItem !== action.meta.requestId) return;
        delete state.requests.removeCartItem;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = state.confirmedItems;
        toast.error(action.payload || "Could not remove item.");
      })
      // ---
      // Optimistic Clear
      .addCase(clearCart.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.clearCart = action.meta.requestId;
        state.confirmedItems = [...state.items];
        state.items = [];
      })
      .addCase(clearCart.fulfilled, (state, action) => {
        if (state.requests.clearCart !== action.meta.requestId) return;
        delete state.requests.clearCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = normalizeItems(action.payload);
        state.confirmedItems = state.items;
        saveCart([]);
      })
      .addCase(clearCart.rejected, (state, action) => {
        if (state.requests.clearCart !== action.meta.requestId) return;
        delete state.requests.clearCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = state.confirmedItems;
        toast.error(action.payload || "Could not clear cart.");
      })
      .addCase(mergeGuestCart.pending, (state, action) => {
        state.accountRequest = true;
        state.requests.mergeGuestCart = action.meta.requestId;
        state.loading = true;
      })
      .addCase(mergeGuestCart.rejected, (state, action) => {
        if (state.requests.mergeGuestCart !== action.meta.requestId) return;
        delete state.requests.mergeGuestCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.loading = false;
        toast.error("Could not synchronize your cart. Refresh to retry.");
      })
      .addCase(mergeGuestCart.fulfilled, (state, action) => {
        if (state.requests.mergeGuestCart !== action.meta.requestId) return;
        delete state.requests.mergeGuestCart;
        state.accountRequest = Object.keys(state.requests).length > 0;
        state.items = normalizeItems(action.payload);
        state.confirmedItems = state.items;
        state.source = "server";
        state.loading = false;
        saveCart([]);
      })
      // ! Account carts must never be offered to the next signed-in customer.
      .addCase(clearAuth, (state) => {
        if (state.source === "server" || state.accountRequest) {
          state.items = [];
          state.confirmedItems = [];
          saveCart([]);
        }
        state.source = "local";
        state.loading = false;
        state.accountRequest = false;
        state.requests = {};
      })
      .addCase(fetchMe.rejected, (state) => {
        if (state.source === "server" || state.accountRequest) {
          state.items = [];
          state.confirmedItems = [];
          saveCart([]);
        }
        state.source = "local";
        state.loading = false;
        state.accountRequest = false;
        state.requests = {};
      });
  },
});

export const { addLocal, updateLocal, removeLocal, clearLocal } = cartSlice.actions;

// ? Route cart actions to the server or guest storage according to ownership.
export const addItem = (item) => (dispatch, getState) => {
  const { source } = getState().cart;
  if (source === "server") {
    return dispatch(
      addToCart({
        productId: getCartItemProductId(item),
        quantity: item.quantity,
        categoryId: item.categoryId || idOf(item.product?.category),
      }),
    );
  }

  return dispatch(addLocal(item));
};

export const changeQuantity = (productId, quantity) => (dispatch, getState) => {
  const { source } = getState().cart;
  if (source === "server") {
    dispatch(updateCartItem({ productId, quantity }));
  } else {
    dispatch(updateLocal({ productId, quantity }));
  }
};

export const deleteItem = (productId) => (dispatch, getState) => {
  const { source } = getState().cart;
  if (source === "server") {
    dispatch(removeCartItem(productId));
  } else {
    dispatch(removeLocal(productId));
  }
};

export const clearAll = () => (dispatch, getState) => {
  if (getState().cart.source === "server") {
    dispatch(clearCart());
  } else {
    dispatch(clearLocal());
  }
};

// ? Compute cart totals from the current visible items.
export const selectCartTotal = (state) =>
  state.cart.items.reduce((sum, i) => sum + i.price * i.quantity, 0);

export const selectCartCount = (state) => state.cart.items.reduce((sum, i) => sum + i.quantity, 0);

export default cartSlice.reducer;
