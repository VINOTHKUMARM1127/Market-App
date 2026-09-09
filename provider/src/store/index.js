import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import sellerReducer from './slices/sellerSlice';
import deliveryReducer from './slices/deliverySlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    seller: sellerReducer,
    delivery: deliveryReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false, // Supabase session objects aren't serializable
    }),
});

export default store;
