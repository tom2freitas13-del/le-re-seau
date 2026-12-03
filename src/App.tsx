import { Suspense, lazy, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { PresenceProvider } from "@/lib/presence-context";
import { UnreadProvider } from "@/lib/unread-context";
import BannedScreen from "@/components/BannedScreen";
import AgeGate from "@/components/AgeGate";
import SecondStepScreen from "@/components/SecondStepScreen";
import PrerenderSwap from "@/components/PrerenderSwap";
import { isAgeGateExempt } from "@/lib/ageGate";
import { isZonePath } from "@/lib/routes";
import InstallBanner from "@/components/InstallBanner";
import { useGlobalMessageNotifications } from "@/lib/useGlobalMessageNotifications";
import { useGlobalPointsNotifications } from "@/lib/useGlobalPointsNotifications";
import { captureReferralFromUrl } from "@/lib/referral";

// Chargées à la demande par route plutôt que toutes d'un bloc au premier
// chargement — la carte (Leaflet) notamment pèse lourd et n'est utile
// qu'à ceux qui visitent /map.
const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Welcome = lazy(() => import("./pages/Welcome"));
const Settings = lazy(() => import("./pages/Settings"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Profile = lazy(() => import("./pages/Profile"));
const Social = lazy(() => import("./pages/Social"));
const Jobs = lazy(() => import("./pages/Jobs"));
const NewJob = lazy(() => import("./pages/NewJob"));
const Chat = lazy(() => import("./pages/Chat"));
const GroupChat = lazy(() => import("./pages/GroupChat"));
const Discussions = lazy(() => import("./pages/Discussions"));
const Activities = lazy(() => import("./pages/Activities"));
const OutingPage = lazy(() => import("./pages/OutingPage"));
const NewActivity = lazy(() => import("./pages/NewActivity"));
const MapView = lazy(() => import("./pages/MapView"));
const About = lazy(() => import("./pages/About"));
const CommunityRules = lazy(() => import("./pages/CommunityRules"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const LegalNotice = lazy(() => import("./pages/LegalNotice"));
const Admin = lazy(() => import("./pages/Admin"));
const ZonePage = lazy(() => import("./pages/ZonePage"));
const CityPage = lazy(() => import("./pages/CityPage"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Decisions = lazy(() => import("./pages/Decisions"));
const BecomeModerator = lazy(() => import("./pages/BecomeModerator"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const NotFound = lazy(() => import("./pages/NotFound"));

function RouteLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="h-8 w-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
    </div>
  );
}

const queryClient = new QueryClient();

// Pages toujours accessibles même à un compte banni (pour pouvoir
// se déconnecter, consulter les infos, ou comprendre la situation).
const ALWAYS_ACCESSIBLE = ['/', '/about', '/auth', '/reset-password', '/community-rules', '/privacy', '/terms', '/legal-notice', '/unsubscribe'];

function AppRoutes() {
  const { isBanned, needsAge, loading, secondStepPending } = useAuth();
  const location = useLocation();
  useGlobalMessageNotifications();
  useGlobalPointsNotifications();
  useEffect(() => { captureReferralFromUrl(location.search); }, [location.search]);

  // BUG FIX / sécurité : un compte banni voit un écran de blocage à la place
  // du reste de l'application, sur toutes les pages sauf celles toujours accessibles.
  // Les pages de zone et de commune sont publiques par nature (SEO).
  const alwaysAccessible = ALWAYS_ACCESSIBLE.includes(location.pathname) || isZonePath(location.pathname);
  // Accounts with an authenticator app give its code before anything else.
  if (!loading && secondStepPending && !alwaysAccessible) {
    return <SecondStepScreen />;
  }
  if (!loading && isBanned && !alwaysAccessible) {
    return <BannedScreen />;
  }
  if (!loading && needsAge && !isBanned && !isAgeGateExempt(location.pathname)) {
    return <AgeGate />;
  }

  return (
    <>
      <InstallBanner />
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/about" element={<About />} />
          <Route path="/community-rules" element={<CommunityRules />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />
          <Route path="/legal-notice" element={<LegalNotice />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/social" element={<Social />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/jobs/new" element={<NewJob />} />
          <Route path="/activities" element={<Activities />} />
          <Route path="/activities/new" element={<NewActivity />} />
          <Route path="/activities/:id" element={<OutingPage />} />
          <Route path="/map" element={<MapView />} />
          <Route path="/chat" element={<Discussions />} />
          <Route path="/chat/:partnerId" element={<Chat />} />
          <Route path="/groups/:groupId" element={<GroupChat />} />
          <Route path="/discussions" element={<Discussions />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/decisions" element={<Decisions />} />
          <Route path="/become-moderator" element={<BecomeModerator />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          {/* Public pages of a zone and of its communes: /ile-de-re, /ile-de-re/loix */}
          <Route path="/:zoneSlug" element={<ZonePage />} />
          <Route path="/:zoneSlug/:communeSlug" element={<CityPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <PrerenderSwap />
      </Suspense>
    </>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-center" />
      <BrowserRouter>
        <AuthProvider>
          <PresenceProvider>
            <UnreadProvider>
              <AppRoutes />
            </UnreadProvider>
          </PresenceProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
