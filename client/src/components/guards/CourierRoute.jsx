import { Navigate } from "react-router-dom";
import { useAppSelector } from "../../store/store";

const CourierRoute = ({ children }) => {
  // * Current courier session.
  const { user, loading } = useAppSelector((state) => state.auth);

  // ---

  // Session loading
  if (loading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  // Workspace access checks
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "courier") return <Navigate to="/" replace />;
  if (user?.isVerified === false) return <Navigate to="/verify-email" replace />;
  return children;
};

export default CourierRoute;
