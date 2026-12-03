import { Switch, Route, useLocation, useRoute, Redirect } from "wouter";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Sidebar from "@/components/Sidebar";
import Dashboard from "@/pages/Dashboard";
import Income from "@/pages/Income";
import Expenses from "@/pages/Expenses";
import Savings from "@/pages/Savings";
import Vault from "@/pages/Vault";
import Bills from "@/pages/Bills";
import Debt from "@/pages/Debt";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { AnimationProvider } from "@/components/animations/AnimationProvider";

// Protected route component
const ProtectedRoute = ({ component: Component, ...rest }: any) => {
  const { isAuthenticated, isLoading } = useAuth();
  const [match] = useRoute("/login");

  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-[#121212]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated && !match) {
    return <Redirect to="/login" />;
  }

  return <Component {...rest} />;
};

function App() {
  const [location] = useLocation();
  const { user, isAuthenticated, isLoading } = useAuth();
  const userId = user?.id;
  const isAuthPage =
    location === "/login" || location === "/register";
  const showSidebar =
    !isLoading && isAuthenticated && !!user && !isAuthPage;
  // Track actual activity for temporary Demo visitors.
    const isDemoVisitor =
      !!user?.username &&
      /^demo_[a-f0-9]{32}$/.test(user.username);
    
    useEffect(() => {
      if (
        isLoading ||
        !isAuthenticated ||
        !isDemoVisitor ||
        isAuthPage
      ) {
        return;
      }
    
      let lastReportedActivity = 0;
      let requestInProgress = false;
    
      const reportActivity = async (event: Event) => {
        if (!event.isTrusted || document.hidden) return;
    
        const now = Date.now();
    
        // Limit activity requests to once per minute.
        if (
          requestInProgress ||
          now - lastReportedActivity < 60 * 1000
        ) {
          return;
        }
    
        requestInProgress = true;
    
        try {
          const response = await fetch("/api/auth/demo-activity", {
            method: "POST",
            credentials: "include",
          });
    
          if (response.ok) {
            lastReportedActivity = now;
          }
        } catch (error) {
          console.error("Demo activity tracking failed:", error);
        } finally {
          requestInProgress = false;
        }
      };
    
      const events = [
        "pointerdown",
        "keydown",
        "scroll",
      ];
    
      events.forEach((event) => {
        window.addEventListener(event, reportActivity, {
          passive: true,
          capture: true,
        });
      });
    
      return () => {
        events.forEach((event) => {
          window.removeEventListener(event, reportActivity, true);
        });
      };
    }, [
      userId,
      isAuthenticated,
      isLoading,
      isDemoVisitor,
      isAuthPage,
    ]);
  return (
    <TooltipProvider>
      <AnimationProvider>
        <div className="min-h-screen flex flex-col md:flex-row bg-[#121212] text-white">
          {showSidebar && <Sidebar activePath={location} />}
          
          <main className={`flex-1 ${showSidebar ? 'md:ml-64' : ''} min-h-screen bg-[#121212]`}>
            <Switch>
              <Route path="/login" component={Login} />
              <Route path="/register" component={Register} />
              <Route path="/" component={() => isAuthenticated ? <Dashboard userId={userId} /> : <Redirect to="/login" />} />
              <Route path="/dashboard" component={() => <ProtectedRoute component={Dashboard} userId={userId} />} />
              <Route path="/income" component={() => <ProtectedRoute component={Income} userId={userId} />} />
              <Route path="/expenses" component={() => <ProtectedRoute component={Expenses} userId={userId} />} />
              <Route path="/savings" component={() => <ProtectedRoute component={Savings} userId={userId} />} />
              <Route path="/vault" component={() => <ProtectedRoute component={Vault} userId={userId} />} />
              <Route path="/bills" component={() => <ProtectedRoute component={Bills} userId={userId} />} />
              <Route path="/debt" component={() => <ProtectedRoute component={Debt} userId={userId} />} />
              <Route component={NotFound} />
            </Switch>
          </main>
        </div>
        <Toaster />
      </AnimationProvider>
    </TooltipProvider>
  );
}

export default App;
