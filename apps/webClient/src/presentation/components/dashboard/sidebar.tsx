import { clearAuthAndStateForLogout } from "@adapters/auth/clearAuthAndStateForLogout";
import { useSidebar } from "@adapters/hooks/sidebarContext";
import { useMobile } from "@adapters/hooks/useMobile";
import { useCatalogEntries } from "@adapters/query/catalog";
import { useFetchFamily } from "@adapters/query/family";
import { RootState } from "@adapters/store/rootStore";
import { logout } from "@application/auth/auth.service";
import { AddTransactionModal } from "@presentation/components/dashboard/transaction/add-transaction-modal";
import {
  BarChart3,
  Building,
  Calendar,
  CreditCard,
  DollarSign,
  FileText,
  Home,
  ListChecks,
  Sparkles,
  PieChart,
  Plus,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  User,
  Users,
  Wallet,
} from "@presentation/components/ui/animated-icons";
import { catalogHref } from "@presentation/utils/catalog";
import type { FeatureKey } from "@presentation/utils/featureSeen";
import { APP_PATHS, RoutePaths } from "@presentation/utils/routes";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useNavigate } from "react-router";
import { Logo } from "../logo";
import { resolveMediaUrl } from "@infrastructure/media-url";
import { NewFeatureBadge } from "../ui/new-feature-badge";
import { VersionBadge } from "../version-badge";

type NavItem = {
  key: string;
  href: string;
  icon: typeof Home;
  i18nKey?: string;
  label?: string;
  featureKey?: FeatureKey;
  badge?: string | null;
  badgeTone?: string;
};

const navigation: NavItem[] = [
  {
    key: "dashboard",
    href: RoutePaths.App + "/" + RoutePaths.Dashboard,
    icon: Home,
    i18nKey: "routes.app.dashboard.dashboard",
  },
  {
    key: "transactions",
    href: RoutePaths.App + "/" + RoutePaths.Transactions,
    icon: CreditCard,
    i18nKey: "routes.app.dashboard.transactions",
  },
  {
    key: "budgets",
    href: RoutePaths.App + "/" + RoutePaths.Budgets,
    icon: PieChart,
    i18nKey: "routes.app.dashboard.budgets",
  },
  {
    key: "reports",
    href: RoutePaths.App + "/" + RoutePaths.Reports,
    icon: BarChart3,
    i18nKey: "routes.app.dashboard.reports",
  },
  {
    key: "income",
    href: RoutePaths.App + "/" + RoutePaths.Income,
    icon: DollarSign,
    i18nKey: "routes.app.dashboard.income",
  },
  {
    key: "cards",
    href: RoutePaths.App + "/" + RoutePaths.Cards,
    icon: Wallet,
    i18nKey: "routes.app.dashboard.cards",
    featureKey: "cards",
  },
  {
    key: "payments",
    href: RoutePaths.App + "/" + RoutePaths.Payments,
    icon: Calendar,
    i18nKey: "routes.app.dashboard.payments",
    featureKey: "payments",
  },
  {
    key: "family",
    href: RoutePaths.App + "/" + RoutePaths.Family,
    icon: User,
    i18nKey: "sidebar.family",
    featureKey: "family",
  },
  {
    key: "settings",
    href: RoutePaths.App + "/" + RoutePaths.Profile,
    icon: Settings,
  },
];

/**
 * Appended only for the `superadmin` role. The API is the real boundary —
 * every `/superadmin/*` route checks the role server-side — so hiding the
 * entry is purely about not offering a page whose requests would 403.
 */
const superAdminNavigation = {
  key: "superadmin",
  href: RoutePaths.App + "/" + RoutePaths.Superadmin,
  icon: Building,
  i18nKey: "superadmin.navLabel",
};

export function DashboardSidebar() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const user = useSelector((state: RootState) => state.auth.user);

  const { isOpen, isCollapsed, toggleSidebar, closeSidebar } = useSidebar();

  const pathname = useLocation().pathname;

  const isSuperAdmin = user?.role === "superadmin";

  // Every module/page authored in the backoffice becomes a nav entry here.
  // The catalogue is a superadmin surface, so another role never sees the
  // entries (the route guard rejects them at `/app/catalog` too).
  const { data: catalogEntries } = useCatalogEntries();

  // The family panel only exists for a member: with no family there is nothing
  // shared to list, so the entry is not offered.
  const { data: family } = useFetchFamily({ live: false });

  const navItemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [activeIndicator, setActiveIndicator] = useState({
    top: 0,
    height: 0,
    ready: false,
  });

  const catalogScreens: NavItem[] = (catalogEntries ?? [])
    .filter((entry) => entry.kind === "module" || entry.kind === "page")
    .map((entry) => ({
      key: `catalog-${entry.key}`,
      href: catalogHref(entry.key),
      icon: entry.kind === "module" ? Sparkles : FileText,
      label: entry.name,
      badge:
        entry.status === "beta"
          ? t("catalog.beta")
          : entry.status === "disabled"
          ? t("catalog.disabled")
          : null,
      badgeTone:
        entry.status === "disabled"
          ? "border-rose-400/40 bg-rose-500/10 text-rose-600 dark:text-rose-300"
          : "border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-300",
    }));

  const catalogNavigation: NavItem[] = [
    ...catalogScreens,
    ...(catalogEntries?.length
      ? [
          {
            key: "catalog-all",
            href: `${RoutePaths.App}/${RoutePaths.Catalog}`,
            icon: ListChecks,
            label: t("catalog.all"),
          } satisfies NavItem,
        ]
      : []),
  ];

  const groupNavigation: NavItem[] = family
    ? [
        {
          key: "group",
          href: APP_PATHS.groupDashboard,
          icon: Users,
          i18nKey: "sidebar.groupDashboard",
        },
      ]
    : [];

  const navigationItems: NavItem[] = [
    ...navigation.slice(0, 1),
    ...groupNavigation,
    ...navigation.slice(1),
    ...(isSuperAdmin ? catalogNavigation : []),
    ...(isSuperAdmin ? [superAdminNavigation] : []),
  ];

  const activeNavKey = navigationItems.find((item) => pathname === item.href)
    ?.key;

  // One shared pill slides between nav items instead of the highlight
  // snapping from link to link, so selecting a page reads as motion.
  useLayoutEffect(() => {
    const activeItem = activeNavKey ? navItemRefs.current[activeNavKey] : null;
    if (!activeItem) {
      setActiveIndicator((previous) =>
        previous.ready ? { ...previous, ready: false } : previous,
      );
      return;
    }
    setActiveIndicator({
      top: activeItem.offsetTop,
      height: activeItem.offsetHeight,
      ready: true,
    });
  }, [activeNavKey, isCollapsed]);

  // v1.7.2 — `clearAuthAndStateForLogout` is the canonical state-reset
  // helper. The previous implementation dispatched `logoutAction` only;
  // that left the React Query cache (especially `useGetSettings`'s
  // `hasCompletedOnboarding: true`) lingering so a fresh user landing
  // on the same device skipped onboarding. See knowledge.md §6.8.5
  // and rpi/delete-account-cleanup/plan.md.
  const { mutate: logoutMutation } = useMutation({
    mutationKey: ["logout"],
    mutationFn: logout,
    onSuccess() {
      clearAuthAndStateForLogout(dispatch, queryClient);
      // Soft in-app navigation: regular logout (sidebar CTA) is
      // reversible from a UX standpoint, unlike DESTRUCTIVE delete
      // which hard-reloads. We do NOT call `window.location.href`
      // here.
      navigate(`${RoutePaths.Auth}/${RoutePaths.Login}`, { replace: true });
    },
    onError(error) {
      console.error(error.message);
    },
  });

  const handleLogout = () => {
    logoutMutation();
  };

  const isMobile = useMobile();

  const getLinkClasses = (_item: NavItem, isActive: boolean) => {
    return `
    group relative z-10 flex items-center rounded-md px-2 text-sm font-medium transition-colors duration-200
      ${isCollapsed ? "justify-center py-3" : "py-2"}
      gap-2
      ${isActive ? "text-teal-700 dark:text-teal-300" : ""}
      ${
        !isActive &&
        "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.045] dark:hover:text-slate-100"
      }
      ${isCollapsed && "animate-shake"}
    `;
  };

  const getIconClasses = (_item: NavItem, isActive: boolean) => {
    return `
    ${isCollapsed ? "h-6 w-6" : "h-5 w-5 flex-shrink-0 mr-3"}
      transition-colors duration-200
      ${isActive && "text-teal-600 dark:text-teal-300"}
      ${
        !isActive &&
        "text-slate-400 group-hover:text-teal-600 dark:text-slate-500 dark:group-hover:text-teal-300"
      }
    `;
  };

  return (
    <>
      {/* FAB — botón flotante "+" para agregar transacción (solo móvil) */}
      {isMobile && (
        <div className="fixed bottom-[var(--floating-quick-add-bottom)] right-4 z-40 md:hidden">
          <AddTransactionModal
            trigger={
              <button className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-cyan-500 text-slate-950 shadow-[0_12px_40px_-10px_rgb(45_212_191_/_0.8)] transition-all duration-200 hover:scale-105 hover:brightness-110 active:scale-95">
                <Plus className="h-7 w-7" strokeWidth={2.5} />
              </button>
            }
          />
        </div>
      )}

      {/* Botón de toggle para móvil */}
      <button
        onClick={toggleSidebar}
        className={`
          fixed bottom-[var(--floating-menu-bottom)] right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-teal-500 text-slate-950 shadow-[0_10px_35px_-8px_rgb(45_212_191_/_0.8)] transition-all duration-300 md:hidden
          ${isOpen ? "rotate-90" : "rotate-0"}
          `}
      >
        <Menu className="h-6 w-6" />
      </button>

      {/* Sidebar */}
      <div
        className={`
          fixed inset-y-0 left-0 z-30 flex flex-col border-r border-slate-200/80 bg-white/85 backdrop-blur-2xl transition-all duration-300 ease-in-out dark:border-white/[0.07] dark:bg-[#060b14]/85
          ${isOpen ? "translate-x-0" : "-translate-x-full"}
          ${isCollapsed ? "md:w-20" : "md:w-64"}
          md:translate-x-0
          `}
      >
        <div
          className={`
            flex items-center border-b border-slate-200/80 px-4 pb-5 pt-[max(env(safe-area-inset-top),1.25rem)] dark:border-white/[0.07]
            ${isCollapsed ? "justify-center" : "justify-between"}
            `}
        >
          <Link
            to={RoutePaths.App + "/" + RoutePaths.Dashboard}
            className={`flex items-center gap-2 ${
              isCollapsed ? "justify-center" : ""
            }`}
          >
            <Logo size="sm" variant={isCollapsed ? "minimal" : "default"} />
          </Link>

          {/* Botón de toggle para escritorio */}
          <button
            onClick={toggleSidebar}
            className={`
              hidden shrink-0 rounded-full p-1 text-slate-400 hover:bg-teal-500/10 hover:text-teal-600 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-teal-300 md:block
              ${
                isCollapsed &&
                "absolute right-0 top-5 -mr-3 bg-white dark:bg-[#060b14]"
              }
              `}
          >
            {isCollapsed ? (
              <ChevronRight className="h-5 w-5" />
            ) : (
              <ChevronLeft className="h-5 w-5" />
            )}
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto pt-5 pb-4">
          <nav
            data-tour="sidebar-nav"
            className={`mt-2 flex-1 ${isCollapsed ? "px-1" : "px-2"}`}
          >
            <div className="relative space-y-1">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 rounded-md bg-teal-500/10 shadow-[0_0_26px_-12px_rgb(45_212_191_/_0.75)] ring-1 ring-inset ring-teal-500/25 transition-[transform,height,opacity] duration-300 ease-out ${
                  activeIndicator.ready ? "opacity-100" : "opacity-0"
                }`}
                style={{
                  height: activeIndicator.height,
                  transform: `translateY(${activeIndicator.top}px)`,
                }}
              />
              {navigationItems.map((item) => {
                const isActive = pathname === item.href;
                const label =
                  item.label ?? t(item.i18nKey ?? "sidebar." + item.key);
                return (
                  <div key={item.key}>
                    {!isCollapsed &&
                      catalogNavigation.length > 0 &&
                      item.key === catalogNavigation[0].key && (
                        <p className="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                          {t("catalog.navGroup")}
                        </p>
                      )}
                    <Link
                      ref={(element) => {
                        navItemRefs.current[item.key] = element;
                      }}
                      to={item.href}
                      data-tour={`nav-${item.key}`}
                      className={getLinkClasses(item, isActive)}
                      title={
                        isCollapsed
                          ? `${label}${item.badge ? ` · ${item.badge}` : ""}`
                          : ""
                      }
                      onClick={closeSidebar}
                    >
                      <item.icon
                        className={getIconClasses(item, isActive)}
                        aria-hidden="true"
                      />
                      {!isCollapsed && (
                        <span className="flex-1 truncate transition-opacity duration-200">
                          {label}
                        </span>
                      )}
                      {!isCollapsed && item.featureKey && (
                        <NewFeatureBadge featureKey={item.featureKey} />
                      )}
                      {!isCollapsed && item.badge && (
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${item.badgeTone}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </div>
                );
              })}
            </div>
          </nav>
        </div>
        <div
          className={`
            flex flex-shrink-0 border-t border-slate-200/80 p-4 dark:border-white/[0.07]
            ${isCollapsed ? "justify-center" : ""}
            `}
        >
          <button
            className="group block flex-shrink-0 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            title={isCollapsed ? t("sidebar.logout") : ""}
            onClick={handleLogout}
          >
            <div className="flex items-center">
              {user?.imageUrl ? (
                <img
                  src={resolveMediaUrl(user.imageUrl)}
                  alt=""
                  className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-inset ring-teal-500/25"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-500/15 font-medium text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:bg-teal-400/10 dark:text-teal-300">
                  {(user?.name?.charAt(0).toUpperCase() ?? "") +
                    (user?.surname?.charAt(0).toUpperCase() ?? "")}
                </div>
              )}
              {!isCollapsed && (
                <div className="ml-3">
                  <p className="text-sm font-medium">
                    {user?.name.split(" ")[0] +
                      " " +
                      user?.surname?.split(" ")[0]}
                  </p>
                  <div className="flex items-center text-xs text-slate-500 dark:text-slate-400">
                    <LogOut className="mr-1 h-3 w-3" />
                    {t("sidebar.logout")}
                  </div>
                </div>
              )}
            </div>
          </button>
        </div>

        {/* Version badge — always visible at the bottom of the sidebar */}
        <div
          data-tour="version-badge"
          className={`flex flex-shrink-0 border-t border-slate-200/80 px-4 py-2 dark:border-white/[0.07] ${
            isCollapsed ? "justify-center" : "justify-center"
          }`}
        >
          <VersionBadge />
        </div>
      </div>

      {/* Overlay para móvil */}
      {isOpen && isMobile && (
        <div
          className="fixed inset-0 z-20 bg-slate-900 bg-opacity-50 transition-opacity md:hidden"
          onClick={closeSidebar}
        />
      )}
    </>
  );
}
