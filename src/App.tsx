import { lazy, Suspense, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useAuth } from "./hooks/useAuth";
import { ThemeProvider } from "./context/ThemeContext";
import { LanguageProvider } from "./context/LanguageContext";
import GameLoader from "./components/GameLoader";
import GamingCursor from "./components/GamingCursor";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

const AuthScreen = lazy(() => import("./components/AuthScreen"));
const DashboardLayout = lazy(() => import("./layouts/DashboardLayout"));
const Overview = lazy(() => import("./pages/Overview"));
const MyGames = lazy(() => import("./pages/MyGames"));
const PriceHistory = lazy(() => import("./pages/PriceHistory"));
const AlertActivity = lazy(() => import("./pages/AlertActivity"));
const CommunityDeals = lazy(() => import("./pages/CommunityDeals"));
const Settings = lazy(() => import("./pages/Settings"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const SharedWishlist = lazy(() => import("./pages/SharedWishlist"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

function RouteFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07090f] text-slate-100">
      <div className="text-center">
        <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-white/10 border-t-emerald-400" />
        <p className="font-mono-num text-xs tracking-widest text-slate-400">
          LOADING MODULE...
        </p>
      </div>
    </main>
  );
}

function ProtectedLayout({ session }: { session: Session }) {
  return <Outlet context={{ session }} />;
}

function AppRoutes() {
  const location = useLocation();
  const { session, loading: authLoading, error: authError } = useAuth();

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#07090f] text-slate-100">
        <div className="text-center">
          <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-white/10 border-t-emerald-400" />
          <p className="font-mono-num text-xs tracking-widest text-slate-400">
            SYNCING RADAR SESSION...
          </p>
        </div>
      </main>
    );
  }

  // Landing page is accessible to both guests and logged-in users!
  if (location.pathname === "/") {
    return <LandingPage session={session} />;
  }

  // Public read-only shared wishlists are accessible to everyone
  if (location.pathname.startsWith("/wishlist/")) {
    return (
      <Routes>
        <Route
          path="/wishlist/:token"
          element={<SharedWishlist session={session} />}
        />
        <Route path="*" element={<NotFoundPage session={session} />} />
      </Routes>
    );
  }

  const knownProtectedRoutes = [
    "/dashboard",
    "/my-games",
    "/price-history",
    "/alert-activity",
    "/community",
    "/settings",
  ];

  if (!session) {
    const isAuthRoute =
      location.pathname === "/login" || location.pathname === "/signup";

    if (knownProtectedRoutes.includes(location.pathname)) {
      return (
        <Navigate to="/login" replace state={{ from: location.pathname }} />
      );
    }

    if (!isAuthRoute) {
      return <NotFoundPage session={null} />;
    }

    return (
      <>
        {authError && (
          <p
            role="alert"
            className="fixed left-4 right-4 top-4 z-50 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300"
          >
            {authError}
          </p>
        )}
        <AuthScreen key={location.pathname} />
      </>
    );
  }

  if (location.pathname === "/login" || location.pathname === "/signup") {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <Routes>
      <Route element={<ProtectedLayout session={session} />}>
        <Route element={<DashboardLayout />}>
          <Route path="dashboard" element={<Overview />} />
          <Route path="my-games" element={<MyGames />} />
          <Route path="price-history" element={<PriceHistory />} />
          <Route path="alert-activity" element={<AlertActivity />} />
          <Route path="community" element={<CommunityDeals />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage session={session} />} />
    </Routes>
  );
}

export default function App() {
  const [loaderDone, setLoaderDone] = useState(false);

  return (
    <ThemeProvider>
      <LanguageProvider>
        <GamingCursor />
        {!loaderDone && <GameLoader onComplete={() => setLoaderDone(true)} />}
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <AppRoutes />
          </Suspense>
        </BrowserRouter>
      </LanguageProvider>
    </ThemeProvider>
  );
}
