# Web Compatibility Report

## Components & Libraries

| Package / Module | Status | Reason |
|---|---|---|
| `react-native-reanimated` | ⚠️ REQUIRES WEB ALTERNATIVE | `useAnimatedStyle` / `withSpring` used in MainTabs TabIcon; often errors on web without guards. |
| `react-native-worklets` | ❌ ANDROID ONLY | Used in babel plugin; usually not compatible with web. Needs to be excluded or checked. |
| `lottie-react-native` | ⚠️ REQUIRES WEB ALTERNATIVE | Used in ServiceConfirmation, OrderConfirmation, PaymentPending; often has web rendering issues and needs fallback. |
| `react-native-gesture-handler` | ✅ WEB COMPATIBLE | Works on web out of the box. |
| `react-native-svg` | ✅ WEB COMPATIBLE | Used via lucide-react-native; works fine on web. |
| `lucide-react-native` | ✅ WEB COMPATIBLE | Fully supported on web. |
| `expo-image` | ✅ WEB COMPATIBLE | Works on web, used in ImageWithFallback. |
| `expo-location` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses browser Geolocation API which requires HTTPS; needs error handling for HTTP/denied cases. |
| `expo-secure-store` | ❌ ANDROID ONLY | Replaced by localStorage in supabase.js for web. |
| `expo-web-browser` | ⚠️ REQUIRES WEB ALTERNATIVE | Google OAuth needs standard redirect flow on web instead of `openAuthSessionAsync`. |
| `expo-linking` | ⚠️ REQUIRES WEB ALTERNATIVE | `createURL` differs on web; web needs standard routing. |
| `react-native-webview` | ❌ ANDROID ONLY | Used generally for native, but seemingly unused in current screens. |
| `@maplibre/maplibre-react-native` | ❌ ANDROID ONLY | Unused in `src/`; web already uses a CDN script in `index.web.js`. |
| `react-native-razorpay` | ❌ ANDROID ONLY | No web implementation; blocked bundling. Stubbed in Phase 1. |

## Screens & Files

| Screen / Component | Status | Reason |
|---|---|---|
| **Auth** | | |
| `LoginScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Google OAuth uses native `expo-web-browser` flow. `Alert.alert` used. |
| `OtpScreen.js` | ✅ WEB COMPATIBLE | Basic UI, needs keyboard UX tweaks (pasting, enter to submit). |
| `ProfileSetupScreen.js` | ✅ WEB COMPATIBLE | Basic UI. |
| `LocationPermissionScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | `expo-location` needs HTTPS; `Alert.alert` used. |
| `SplashScreen.js` | ✅ WEB COMPATIBLE | Basic UI. |
| **Home** | | |
| `HomeScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses module-level `Dimensions.get('window')` so width won't respond to resize. |
| `CategoryScreen.js` | ✅ SHARED | Very small/basic. |
| `SearchScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Hardcoded `numColumns={2}`, uses `Dimensions.get('window')`. |
| `StoreListScreen.js` | ✅ SHARED | Basic UI. |
| `StoreDetailScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Hardcoded `numColumns={2}`. |
| `ProductDetailScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Module-level `Dimensions.get`, relies on full object in `route.params`. |
| `ProductListScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Module-level `Dimensions.get`, hardcoded `numColumns={2}`. |
| `WishlistScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Module-level `Dimensions.get`, hardcoded `numColumns={2}`. |
| **Categories** | | |
| `AllCategoriesScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Hardcoded `numColumns={2}` twice. |
| **Cart** | | |
| `CartScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Relies heavily on `Alert.alert` with callbacks (clear cart). |
| `CheckoutScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Complex layout, uses `Alert.alert` for validation. |
| `PaymentScreen.js` | ❌ ANDROID ONLY | Uses `react-native-razorpay`; requires complete web alternative. |
| `PaymentPendingScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `BackHandler` (stub on web) and `lottie-react-native`. |
| `OrderConfirmationScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `BackHandler` and `lottie-react-native`. |
| **Orders** | | |
| `OrdersScreen.js` | ✅ SHARED | Basic list. |
| `OrderDetailScreen.js` | ✅ SHARED | Basic UI. |
| `OrderTrackingScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `Linking.openURL('tel:...')` and Map component. |
| `NotificationsScreen.js` | ✅ SHARED | Basic UI. |
| **Profile** | | |
| `ProfileScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Module-level `Dimensions.get`, uses `Alert.alert`. |
| `AddressesScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `Alert.alert` with callbacks (delete confirm). |
| `AddAddressScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `expo-location` and Map component. |
| `ReviewScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `Alert.alert` with callbacks (success navigation). |
| `SupportScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | `whatsapp://` URL scheme unsupported on desktop web. |
| `LanguageScreen.js` | ✅ SHARED | Basic UI. |
| **Services** | | |
| `ServiceCategoryScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Hardcoded `numColumns={2}`. |
| `ServiceRequestScreen.js` | ✅ SHARED | Basic UI. |
| `ServiceConfirmationScreen.js` | ⚠️ REQUIRES WEB ALTERNATIVE | Uses `lottie-react-native`. |

## Concrete Web Bugs Observed
1. **Bundling Failure**: `react-native-razorpay` crashed the web bundler immediately (fixed via stub).
2. **Missing Meta viewport/Bundler**: The original `app.json` didn't specify Metro output, resulting in an unoptimized web boot.
3. **Layout Stretching**: Screens stretch edge-to-edge on large desktop monitors.
4. **Grid Issues**: Product lists show only 2 massive columns on wide screens.
5. **Frozen Flows**: Dialogs (like "Delete Address" or "Clear Cart") don't appear because `Alert.alert` silently fails on web.
6. **Refresh Data Loss**: Refreshing on a product detail page crashes or shows blank because `route.params` are lost.
7. **Maps CDN**: Maps try to inject external scripts rather than bundling properly, causing potential race conditions.
