import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import Navbar from "./components/Navbar";
import LoadingSpinner from "./components/LoadingSpinner";
import ErrorBoundary from "./components/ErrorBoundary";

const AuthApp     = lazy(() => import("mfeAuth/AuthApp"));
const ProductsApp = lazy(() => import("mfeProducts/ProductsApp"));
const OrdersApp   = lazy(() => import("mfeOrders/OrdersApp"));
const AdminApp    = lazy(() => import("mfeAdmin/AdminApp"));

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (user?.role === "admin") return <Navigate to="/admin" replace />;
  if (user?.role === "agent") return <Navigate to="/orders/support-desk" replace />;
  return <Navigate to="/products" replace />;
}

function ProductsRoute() {
  const { user } = useAuth();
  if (user?.role === "admin") return <Navigate to="/admin" replace />;
  if (user?.role === "agent") return <Navigate to="/orders/support-desk" replace />;
  return <ErrorBoundary><ProductsApp /></ErrorBoundary>;
}

function AppRoutes() {
  const location = useLocation();
  const isAuthPage = ["/login", "/register", "/forgot-password"].includes(location.pathname);

  return (
    <>
      {!isAuthPage && <Navbar />}
      <main style={isAuthPage ? {} : { minHeight: "calc(100vh - 64px)", paddingTop: "64px" }}>
        <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            <Route path="/"          element={<HomeRedirect />} />
            <Route path="/login"     element={<ErrorBoundary><AuthApp page="login" /></ErrorBoundary>} />
            <Route path="/register"  element={<ErrorBoundary><AuthApp page="register" /></ErrorBoundary>} />
            <Route path="/forgot-password" element={<ErrorBoundary><AuthApp page="forgot" /></ErrorBoundary>} />
            <Route path="/products/*" element={<ProductsRoute />} />
            <Route path="/orders/*"  element={
              <ProtectedRoute roles={["customer","seller","admin","agent"]}>
                <ErrorBoundary><OrdersApp /></ErrorBoundary>
              </ProtectedRoute>
            } />
            <Route path="/seller/*"  element={
              <ProtectedRoute roles={["seller"]}>
                <ErrorBoundary><ProductsApp sellerMode /></ErrorBoundary>
              </ProtectedRoute>
            } />
            <Route path="/admin/*"   element={
              <ProtectedRoute roles={["admin"]}>
                <ErrorBoundary><AdminApp /></ErrorBoundary>
              </ProtectedRoute>
            } />
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <AppRoutes />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
