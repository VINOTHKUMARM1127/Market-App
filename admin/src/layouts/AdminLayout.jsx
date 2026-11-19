import { useState } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  LayoutDashboard, ShoppingCart, Store, Truck, Package,
  DollarSign, Users, MapPin, Phone, Settings, BarChart3,
  ChevronLeft, ChevronRight, Bell, LogOut, Menu, X,
  ChevronDown, Layers, FileText, Wrench, ImageIcon, Star,
  Eye, FileSpreadsheet
} from 'lucide-react';

const NAV_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'telecalling'] },
    ],
  },
  {
    title: 'Operations',
    items: [
      { to: '/orders', label: 'Orders', icon: ShoppingCart, roles: ['super_admin'] },
      { to: '/orders/product-requests', label: 'Product Requests', icon: Package, roles: ['super_admin'] },
      { to: '/orders/service-requests', label: 'Service Requests', icon: FileText, roles: ['super_admin', 'telecalling'] },
      { to: '/orders/workforce-requests', label: 'Workforce Requests', icon: Users, roles: ['super_admin', 'telecalling'] },
    ],
  },
  {
    title: 'Management',
    items: [
      { to: '/stores', label: 'Stores', icon: Store, roles: ['super_admin'] },
      { to: '/stores/approvals', label: 'Store Approvals', icon: Store, roles: ['super_admin'] },
      { to: '/delivery', label: 'Delivery Partners', icon: Truck, roles: ['super_admin'] },
      { to: '/delivery/approvals', label: 'Delivery Approvals', icon: Truck, roles: ['super_admin'] },
      { to: '/services/approvals', label: 'Service Provider Approvals', icon: Wrench, roles: ['super_admin'] },
      { to: '/customers', label: 'Customers', icon: Users, roles: ['super_admin'] },
    ],
  },
  {
    title: 'Catalog',
    items: [
      { to: '/catalog/categories', label: 'Catalog Structure', icon: Layers, roles: ['super_admin'] },
      { to: '/catalog/services', label: 'Service Categories', icon: Wrench, roles: ['super_admin'] },
      { to: '/catalog/products', label: 'Products', icon: Package, roles: ['super_admin'] },
      { to: '/catalog/preview', label: 'Catalog Preview', icon: Eye, roles: ['super_admin'] },
      { to: '/catalog/import-export', label: 'Import / Export', icon: FileSpreadsheet, roles: ['super_admin'] },
      { to: '/catalog/provider-requests', label: 'Provider Requests', icon: Package, roles: ['super_admin'] },
    ],
  },
  {
    title: 'Marketing',
    items: [
      { to: '/marketing/banners', label: 'Banners', icon: ImageIcon, roles: ['super_admin'] },
      { to: '/marketing/reviews', label: 'Reviews', icon: Star, roles: ['super_admin'] },
    ],
  },
  {
    title: 'Finance',
    items: [
      { to: '/finance/commissions', label: 'Commissions', icon: DollarSign, roles: ['super_admin'] },
      { to: '/finance/settlements', label: 'Settlements', icon: DollarSign, roles: ['super_admin'] },
      { to: '/finance/payments', label: 'Payments', icon: DollarSign, roles: ['super_admin'] },
    ],
  },
  {
    title: 'Configuration',
    items: [
      { to: '/geography/zones', label: 'Delivery Zones', icon: MapPin, roles: ['super_admin'] },
      { to: '/geography/pricing', label: 'Pricing Rules', icon: DollarSign, roles: ['super_admin'] },
      { to: '/telecalling', label: 'Telecalling Staff', icon: Phone, roles: ['super_admin'] },
      { to: '/telecalling/call-logs', label: 'Call Logs', icon: Phone, roles: ['super_admin', 'telecalling'] },
      { to: '/settings', label: 'Settings', icon: Settings, roles: ['super_admin'] },
      { to: '/settings/admin-store-location', label: 'Admin Store Location', icon: MapPin, roles: ['super_admin'] },
      { to: '/settings/warehouse', label: 'Warehouse Location', icon: MapPin, roles: ['super_admin'] },
      { to: '/settings/form-fields', label: 'Form Fields', icon: FileText, roles: ['super_admin'] },
    ],
  },
  {
    title: 'Analytics',
    items: [
      { to: '/reports/revenue', label: 'Revenue', icon: BarChart3, roles: ['super_admin'] },
      { to: '/reports/stores', label: 'Store Performance', icon: BarChart3, roles: ['super_admin'] },
      { to: '/reports/customers', label: 'Customer Growth', icon: BarChart3, roles: ['super_admin'] },
      { to: '/reports/delivery', label: 'Delivery Performance', icon: BarChart3, roles: ['super_admin'] },
    ],
  },
];

export default function AdminLayout() {
  const { profile, role, signOut } = useAuth();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState({});

  function toggleSection(title) {
    setExpandedSections((prev) => ({
      ...prev,
      [title]: !prev[title],
    }));
  }

  // Filter nav items by role
  const filteredSections = NAV_SECTIONS
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 flex flex-col
          bg-white/95 backdrop-blur-xl border-r border-slate-200
          transition-all duration-300 ease-in-out
          ${sidebarCollapsed ? 'w-[72px]' : 'w-64'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0 lg:static
        `}
      >
        {/* Logo */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-slate-200 shrink-0">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-3 animate-fade-in">
              <div className="w-8 h-8 rounded-lg bg-brand-600/20 border border-brand-500/20 flex items-center justify-center">
                <span className="text-sm font-bold text-brand-400">D</span>
              </div>
              <span className="text-base font-semibold text-slate-800 tracking-tight">Doorly</span>
            </div>
          )}
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="hidden lg:flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-800"
          >
            <X size={20} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {filteredSections.map((section) => (
            <div key={section.title}>
              {!sidebarCollapsed && (
                <button
                  onClick={() => toggleSection(section.title)}
                  className="flex items-center justify-between w-full px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500 hover:text-slate-500 transition-colors"
                >
                  <span>{section.title}</span>
                  <ChevronDown
                    size={12}
                    className={`transition-transform duration-200 ${
                      expandedSections[section.title] === false ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              )}
              {expandedSections[section.title] !== false && (
                <div className="space-y-0.5">
                  {section.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        `sidebar-link ${isActive ? 'active' : ''} ${sidebarCollapsed ? 'justify-center px-0' : ''}`
                      }
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <item.icon size={18} className="shrink-0" />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* User */}
        <div className="border-t border-slate-200 p-3 shrink-0">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
            <div className="w-9 h-9 rounded-xl bg-brand-600/20 border border-brand-500/20 flex items-center justify-center shrink-0">
              <span className="text-sm font-semibold text-brand-400">
                {profile?.name?.[0]?.toUpperCase() || 'A'}
              </span>
            </div>
            {!sidebarCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 truncate">
                  {profile?.name || 'Admin'}
                </p>
                <p className="text-xs text-slate-500 capitalize">
                  {role?.replace('_', ' ')}
                </p>
              </div>
            )}
            {!sidebarCollapsed && (
              <button
                onClick={signOut}
                className="text-slate-500 hover:text-danger-400 transition-colors"
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-16 shrink-0 flex items-center justify-between px-6 border-b border-slate-200 bg-white/50 backdrop-blur-xl">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden text-slate-500 hover:text-slate-800 transition-colors"
            >
              <Menu size={20} />
            </button>
            <div>
              <h2 className="text-sm font-semibold text-slate-800 capitalize">
                {getPageTitle(location.pathname)}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors">
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-brand-500 rounded-full" />
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function getPageTitle(pathname) {
  const routes = {
    '/': 'Dashboard',
    '/orders': 'Orders',
    '/orders/product-requests': 'Product Requests',
    '/orders/service-requests': 'Service Requests',
    '/orders/workforce-requests': 'Workforce Requests',
    '/stores': 'Stores',
    '/stores/approvals': 'Store Approvals',
    '/delivery': 'Delivery Partners',
    '/delivery/approvals': 'Delivery Approvals',
    '/services/approvals': 'Service Provider Approvals',
    '/customers': 'Customers',
    '/catalog/categories': 'Catalog Structure',
    '/catalog/services': 'Service Categories',
    '/catalog/products': 'Products',
    '/catalog/preview': 'Catalog Tree Preview',
    '/catalog/import-export': 'Import / Export Catalog',
    '/catalog/provider-requests': 'Provider Product Requests',
    '/finance/commissions': 'Commissions',
    '/finance/settlements': 'Settlements',
    '/finance/payments': 'Payments',
    '/geography/zones': 'Delivery Zones',
    '/geography/pricing': 'Pricing Rules',
    '/telecalling': 'Telecalling Staff',
    '/telecalling/call-logs': 'Call Logs',
    '/settings': 'Settings',
    '/settings/admin-store-location': 'Admin Store Location',
    '/settings/warehouse': 'Warehouse Location',
    '/settings/form-fields': 'Form Field Config',
    '/reports/revenue': 'Revenue Report',
    '/reports/stores': 'Store Performance',
    '/reports/customers': 'Customer Growth',
    '/reports/delivery': 'Delivery Performance',
  };
  return routes[pathname] || 'Admin Panel';
}

