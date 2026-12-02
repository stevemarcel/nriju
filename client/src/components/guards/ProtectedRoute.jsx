import { Navigate, useLocation } from "react-router-dom";
import { useAppSelector } from "../../store/store";

const ProtectedRoute = ({ children }) => {
  // * Return location after login.
  const location = useLocation();

  // * Current account session.
  const { user, loading } = useAppSelector((s) => s.auth);

  // ---

  // ! Show the loading state instead of protected content until the session resolves.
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

  // ! Replace the history entry to avoid a back-button redirect loop.
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  if (user?.isVerified === false) return <Navigate to="/verify-email" replace />;
  return children;
};

export default ProtectedRoute;
