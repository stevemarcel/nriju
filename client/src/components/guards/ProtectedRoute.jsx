import { Navigate, useLocation } from "react-router-dom";
import { useAppSelector } from "../../store/store";

const ProtectedRoute = ({ children }) => {
  // * Current URL location for redirect after login
  const location = useLocation();

  // * Auth state from Redux store
  const { user, loading } = useAppSelector((s) => s.auth);

  // While the session is being resolved, render nothing to avoid a
  // flash of protected content before the cookie is checked.
  if (loading)
    return (
      <div
        role="status"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background-soft text-sm font-semibold text-primary"
      >
        <span
          aria-hidden="true"
          className="h-9 w-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary motion-reduce:animate-none"
        />{" "}
        Loading your account…
      </div>
    );
  // replace, not push: a pushed /login leaves the protected route behind in
  // history, so Back re-enters it and gets bounced forward again - a trap.
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  if (user?.isVerified === false) return <Navigate to="/verify-email" replace />;
  return children;
};

export default ProtectedRoute;
