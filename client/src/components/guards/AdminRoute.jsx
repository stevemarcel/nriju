import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAppSelector } from "../../store/store";
import api from "../../services/api";
import { RecoveryLoading, RecoveryError } from "../account/RecoveryPrimitives";
const AdminRoute = ({ children, allowEnrollment = false }) => {
  const { user, loading } = useAppSelector((s) => s.auth);
  const location = useLocation();
  const isAdmin = user && ["admin", "superAdmin"].includes(user.role);
  const status = useQuery({
    queryKey: ["staff-authenticator", user?._id],
    queryFn: async () =>
      (await api.get("/staff-authenticator/status", { skipGlobalErrorToast: true })).data.data,
    enabled: Boolean(isAdmin && user.isVerified && !allowEnrollment),
    retry: false,
    staleTime: 0,
  });
  if (loading) return <RecoveryLoading label="Checking staff access…" />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  if (!user.isVerified) return <Navigate to="/verify-email" replace />;
  if (allowEnrollment) return children;
  if (status.isPending) return <RecoveryLoading label="Checking staff authenticator…" />;
  if (status.isError)
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6">
        <RecoveryError message="Could not verify staff access." />
        <button
          type="button"
          className="font-semibold text-primary underline"
          onClick={() => status.refetch()}
        >
          Try again
        </button>
      </div>
    );
  if (!status.data?.ready) return <Navigate to="/admin/staff-authenticator" replace />;
  return children;
};
export default AdminRoute;
