import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAppSelector } from "../../store/store";
import api from "../../services/api";
import { RecoveryLoading, RecoveryError } from "../account/RecoveryPrimitives";

const AdminRoute = ({ children, allowEnrollment = false }) => {
  // * Current staff session.
  const { user, loading } = useAppSelector((s) => s.auth);

  // * Return location for sign-in.
  const location = useLocation();

  // * Staff role eligibility.
  const isAdmin = user && ["admin", "superAdmin"].includes(user.role);

  // * Authenticator readiness for verified administrators.
  const status = useQuery({
    queryKey: ["staff-authenticator", user?._id],
    queryFn: async () =>
      (await api.get("/staff-authenticator/status", { skipGlobalErrorToast: true })).data.data,
    enabled: Boolean(isAdmin && user.isVerified && !allowEnrollment),
    retry: false,
    staleTime: 0,
  });

  // ---

  // Session and role checks
  if (loading) return <RecoveryLoading label="Checking staff access…" />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  if (!user.isVerified) return <Navigate to="/verify-email" replace />;

  // ! The enrollment route must remain reachable before authenticator setup.
  if (allowEnrollment) return children;
  if (status.isPending) return <RecoveryLoading label="Checking staff authenticator…" />;
  if (status.isError)
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6">
        {/* Staff verification error */}
        <RecoveryError message="Could not verify staff access." />
        {/* Retry verification */}
        <button
          type="button"
          className="font-semibold text-primary underline"
          onClick={() => status.refetch()}
        >
          Try again
        </button>
      </div>
    );

  // Authenticator enrollment redirect
  if (!status.data?.ready) return <Navigate to="/admin/staff-authenticator" replace />;
  return children;
};

export default AdminRoute;
