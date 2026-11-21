# Bright redesign – implementation notes

New: components/{GradientScreen,ProductsServicesToggle,FloatingTabBar,CategoryTile}.js, screens/categories/SectionCategoriesScreen.js
Changed: constants/theme.js (bright tokens, service orange, gradients), MainTabs (floating pill bar: Home/Categories/Orders/Services/Profile; Cart reachable from Home header), HomeScreen header (gradient, Products|Services toggle, light group pills), SectionSwitcher (light), AllCategoriesScreen (L2 sections grouped by catalog group, dynamic from get_catalog_tree), SectionCategoriesScreen (L3), ProductListScreen (L3 sidebar + L4 chips with All + 2-col grid, same list_products paging; fixes the old undefined setCurrentTitle), OrdersScreen (Product orders | Service requests × Active | Past), service screens (orange accent, warm gradient).
Services keep the separate request flow (no cart/checkout). Not run on a device/browser here: please smoke-test `npx expo start --web`.

## Round 2 – hierarchy + responsive
Hierarchy now: L1 = sections, L2 = categories (parent null), L3 = categories (parent = L2), L4 = products (on L3).
- supabase/099_category_hierarchy_l1_l4.sql: already applied to project "Market App" (backup first in schema catalog_backup: *_20261024). No rows deleted; all 22 products, prices, orders, service_requests kept.
- AllCategoriesScreen: every L1 as its own block + L2 cards (image or keyword icon), L1 quick-jump chips; 3/4/5/6/7/8 columns by width.
- ProductListScreen: L3 sidebar with icons + names ("All" first); 92px icon-over-name on phones, 200/240px icon+name rows on tablet/desktop; products grid below.
- SectionCategoriesScreen removed (L2 now goes straight to the listing).

## Round 3 – full design rollout (mobile / tablet / desktop)
Responsive model (`hooks/useResponsiveLayout.js`): mobile < 768 (floating pill tab bar), tablet 768–1023 and desktop ≥ 1024 on web (top header, page max 1440, gutters 16/32/48, grid 2/3/auto columns of ~220px). The old left sidebar was replaced by the header's L1 category bar. `pagePadding`, `innerWidth`, `numColumns`, `cardGap`, `showFooter` are exposed for screens.

New components: `DesktopHeader` (84px bar: logo, Products|Services toggle, store pill, search, Orders / Wishlist / Notifications / Cart badge / avatar or Sign in + 52px L1 category bar with "All categories"), `DesktopFooter` (5 columns), `AuthLayout` (Login/OTP split-screen on web).
Removed (unused after the redesign): DesktopSidebar, DesktopCategorySidebar(+Item), DesktopPlatformSwitcher, SubcategoryTile, CategorySidebarItem.

Restyled / re-laid out (logic untouched): ProductCard (22px radius, 20px price, outlined "+ Add"), HomeScreen (desktop gradient wash, hero banners 2-up, trust row, L2 tile grid, product rails, services call-to-action, footer), AllCategories, ProductList (fixed 240px sidebar + 20px gutters), ProductDetail (2-column desktop, sticky bottom bar constrained), Cart (list + 460px sticky summary), Checkout (two columns, sticky summary + place-order card), OrderConfirmation (centred success card), Orders (desktop: list + 480px tracking panel with status timeline), Profile (desktop: account card + activity/settings), Search/Wishlist/StoreDetail/ServiceCategory (grid sizing from shared layout values), Login/OTP.
The floating tab bar hides itself on screens with their own sticky bottom action bar (ProductDetail, Checkout, Payment, OrderConfirmation, ServiceRequest…).

Small fixes found while testing: CheckoutScreen called `setAppSettings` without declaring it (threw on every open of Checkout; now declared, value is unused as before); OrderConfirmation's confetti is wrapped in an absolutely positioned view so it can't push the content down on web.

Known gaps: Search on desktop keeps the horizontal scope pills (no left filter sidebar); OrderDetail/OrderTracking/Addresses/Support/Notifications get the new header/shell and 1440 container but not bespoke desktop layouts; tablet canvas boards were not redrawn, tablet follows the desktop shell with 3-column grids.
