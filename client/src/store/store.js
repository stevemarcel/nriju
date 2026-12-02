import { configureStore } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import authReducer from "../slices/authSlice";
import cartReducer from "../slices/cartSlice";
import wishlistReducer from "../slices/wishlistSlice";
import uiReducer from "../slices/uiSlice";

// * Central Redux store for account, cart, wishlist and UI state.
export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    wishlist: wishlistReducer,
    ui: uiReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

// * Shared aliases for React Redux hooks.
// ! Consumers rely on the dispatch reference supplied by React Redux; do not wrap the returned dispatch.
export const useAppDispatch = useDispatch;
export const useAppSelector = useSelector;

export default store;
