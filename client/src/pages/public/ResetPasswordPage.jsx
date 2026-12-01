import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppDispatch } from "../../store/store";
import { clearAuth } from "../../slices/authSlice";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import api from "../../services/api";
import {
  Lock,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  Eye,
  EyeOff,
} from "lucide-react";

const ResetPasswordPage = () => {
  const dispatch = useAppDispatch();
  const token = useEmailLinkToken();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (!token) {
      setError("Request a new password link first.");
      return;
    }
    if (newPassword.length < 15 || new TextEncoder().encode(newPassword).length > 72) {
      setError("Use at least 15 characters and no more than 72 UTF-8 bytes.");
      return;
    }

    setLoading(true);
    try {
      await api.post("/auth/reset-password", { token, newPassword });
      dispatch(clearAuth());
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.message || "Reset failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-16 max-w-md">
      <div className="text-center mb-8">
        <h1 className="font-heading text-3xl font-bold text-text">Set a new password</h1>
        <p className="text-text-secondary mt-1">Enter your new password below</p>
      </div>

      <div className="bg-background rounded-card border border-border-soft p-6 shadow-soft sm:p-8">
        {done ? (
          <div className="text-center py-6">
            <CheckCircle className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
            <h2 className="font-heading text-xl font-bold mb-2">Password updated</h2>
            <p className="text-text-secondary text-sm mb-6">
              Your password has been updated. You can now sign in.
            </p>
            <Link
              to="/login"
              className="px-6 py-2.5 bg-primary text-white font-medium rounded-lg inline-block"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="flex items-center gap-2 p-3 bg-red-50 text-red-600 rounded-lg text-sm mb-6">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {!token && (
              <div
                role="alert"
                className="mb-4 rounded-xl bg-error-soft p-3 text-sm text-destructive"
              >
                This link is missing its verification token.{" "}
                <Link to="/forgot-password" className="underline">
                  Request a new link
                </Link>
                .
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-text mb-2">New Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={15}
                    className="w-full pl-10 pr-10 py-2.5 bg-background border border-border rounded-lg focus:outline-none focus:border-primary transition-colors"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-2">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    className={`w-full pl-10 pr-10 py-2.5 bg-background border rounded-lg focus:outline-none focus:border-primary transition-colors ${
                      confirmPassword && newPassword !== confirmPassword
                        ? "border-red-500"
                        : "border-border"
                    }`}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-red-500 text-xs mt-1">Passwords do not match</p>
                )}
              </div>

              <p className="text-xs text-text-secondary">
                Use at least 15 characters. Choose a unique passphrase (up to 72 UTF-8 bytes).
              </p>
              <button
                type="submit"
                disabled={
                  loading ||
                  !token ||
                  newPassword.length < 15 ||
                  newPassword !== confirmPassword ||
                  new TextEncoder().encode(newPassword).length > 72
                }
                className="w-full py-3 bg-primary text-white font-medium rounded-lg flex items-center justify-center gap-2 hover:bg-primary/95 disabled:opacity-50 transition-colors"
              >
                {loading ? "Resetting..." : "Save password"}
                {!loading && <ChevronRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="mt-6 text-center text-sm">
              <Link to="/forgot-password" className="mb-3 block text-primary hover:underline">
                Request a new link
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-1 text-text-secondary hover:text-primary"
              >
                <ChevronLeft className="w-4 h-4" /> Back to Login
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ResetPasswordPage;
