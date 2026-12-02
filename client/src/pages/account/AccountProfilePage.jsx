import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { setUser } from "../../slices/authSlice";
import api from "../../services/api";
import { toast } from "sonner";
import CropAvatar from "../../components/ui/CropAvatar";
import formatTimeAgo from "../../utils/formatTimeAgo";
import AccountShell, {
  AccountPageHeader,
  AccountSection,
} from "../../components/account/AccountShell";
import { AlertCircle, CheckCircle, Lock, Mail, MapPin, Phone, Save, User } from "lucide-react";

const AccountProfilePage = () => {
  // * Redux dispatch, Signed-in account.
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  // * Addresses.
  const addresses = user?.addresses || [];
  // * Profile draft, save feedback and avatar operations.
  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarDeleting, setAvatarDeleting] = useState(false);
  const [avatarError, setAvatarError] = useState("");

  // * Unsaved profile changes.
  const dirty = form.name !== (user?.name || "") || form.phone !== (user?.phone || "");

  // ---

  // ? Update the form draft.
  const handleChange = (event) => {
    setSaved(false);
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  // ? Save validated account details.
  const handleSave = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await api.put("/auth/me", { name: form.name, phone: form.phone });
      dispatch(setUser(response.data.data));
      setForm({
        name: response.data.data.name || "",
        email: response.data.data.email || "",
        phone: response.data.data.phone || "",
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Failed to save changes.");
    } finally {
      setSaving(false);
    }
  };

  // ? Load the original avatar for cropping.
  const handleAvatarSourceLoad = async () =>
    (await api.get("/auth/me/avatar/source", { responseType: "blob" })).data;

  // ? Upload the cropped avatar and refresh the account.
  const handleAvatarUpload = async (file) => {
    setAvatarUploading(true);
    setAvatarError("");
    try {
      const formData = new FormData();
      formData.append("avatar", file, file.name || "avatar.webp");
      const response = await api.post("/auth/me/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      dispatch(setUser(response.data.data));
      toast.success("Profile photo updated successfully.");
      return true;
    } catch (requestError) {
      const message = requestError.response?.data?.message || "Failed to upload profile photo.";
      setAvatarError(message);
      toast.error(message);
      return false;
    } finally {
      setAvatarUploading(false);
    }
  };

  // ? Remove the current avatar.
  const handleAvatarDelete = async () => {
    setAvatarDeleting(true);
    setAvatarError("");
    try {
      const response = await api.delete("/auth/me/avatar");
      dispatch(setUser(response.data.data));
      toast.success("Profile photo deleted.");
      return true;
    } catch (requestError) {
      const message = requestError.response?.data?.message || "Failed to delete profile photo.";
      setAvatarError(message);
      toast.error(message);
      return false;
    } finally {
      setAvatarDeleting(false);
    }
  };

  return (
    <AccountShell>
      {/* Profile heading */}
      <AccountPageHeader
        icon={User}
        title="Personal details"
        description="Update your profile photo, name and contact information."
      />
      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        {/* Contact information */}
        <section className="account-card">
          <h2 className="mb-1 font-heading text-lg font-bold text-text">Contact information</h2>
          <p className="mb-5 text-sm text-text-secondary">
            Keep your information current so we can reach you about your orders.
          </p>
          {/* Profile form */}
          <form onSubmit={handleSave} className="space-y-5">
            {error && (
              <Notice icon={AlertCircle} className="bg-red-50 text-red-600" message={error} />
            )}
            {saved && (
              <Notice
                icon={CheckCircle}
                className="bg-emerald-50 text-emerald-600"
                message="Changes saved successfully."
              />
            )}
            <ProfileField
              label="Full Name"
              name="name"
              value={form.name}
              onChange={handleChange}
              icon={User}
              autoComplete="name"
              required
            />
            <ProfileField
              label="Email Address"
              name="email"
              type="email"
              value={user?.email || ""}
              readOnly
              icon={Mail}
              autoComplete="email"
              required
            />
            <p className="-mt-2 text-xs leading-5 text-text-secondary">
              Your email is used for account recovery.{" "}
              <Link to="/account/email-change" className="font-semibold text-primary underline">
                Change email address
              </Link>{" "}
              securely.
            </p>
            <ProfileField
              label="Phone Number"
              name="phone"
              type="tel"
              value={form.phone}
              onChange={handleChange}
              icon={Phone}
              autoComplete="tel"
            />
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="submit"
                disabled={saving || !dirty}
                aria-busy={saving}
                className="btn-primary w-full sm:w-auto shrink-0"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? "Saving..." : "Save Changes"}
              </button>
              {dirty && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setForm({
                      name: user?.name || "",
                      email: user?.email || "",
                      phone: user?.phone || "",
                    });
                    setError("");
                  }}
                  className="btn-outline"
                >
                  Discard changes
                </button>
              )}
              <span className="text-xs text-text-secondary">
                {saving
                  ? "Saving..."
                  : dirty
                    ? "Unsaved changes"
                    : `Last updated: ${formatTimeAgo(user?.updatedAt)}`}
              </span>
            </div>
          </form>
        </section>
        {/* Profile photo */}
        <section className="account-card">
          <h2 className="mb-5 flex items-center gap-2 font-heading font-semibold text-text">
            <User className="h-5 w-5 text-primary" aria-hidden="true" />
            Profile photo
          </h2>
          <CropAvatar
            initialSrc={user?.avatar || ""}
            name={user?.name || ""}
            onLoadSource={handleAvatarSourceLoad}
            onCropped={handleAvatarUpload}
            onDeleted={handleAvatarDelete}
            isSaving={avatarUploading}
            isDeleting={avatarDeleting}
            error={avatarError}
            onClearError={() => setAvatarError("")}
          />
        </section>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {/* Saved addresses */}
        <AccountSection
          className="flex h-full flex-col"
          icon={MapPin}
          title="Saved addresses"
          description={`${addresses.length} saved ${addresses.length === 1 ? "address" : "addresses"}`}
        >
          <p className="text-sm leading-6 text-text-secondary">
            Manage delivery addresses in one dedicated place.
          </p>
          <div className="h-4" />
          <Link to="/account/addresses" className="btn-outline mt-auto w-full">
            Manage addresses
          </Link>
        </AccountSection>
        {/* Account security */}
        <AccountSection
          className="flex h-full flex-col"
          icon={Lock}
          title="Password & security"
          description="Protect access to your account."
        >
          <p className="text-sm leading-6 text-text-secondary">
            Update your password whenever you need to.
          </p>
          <div className="h-4" />
          <Link to="/account/change-password" className="btn-outline mt-auto w-full">
            Change password
          </Link>
        </AccountSection>
      </div>
    </AccountShell>
  );
};

const Notice = ({ icon: Icon, className, message }) => (
  <div className={`flex items-center gap-2 rounded-lg p-3 text-sm ${className}`} role="status">
    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
    {message}
  </div>
);
const ProfileField = ({
  label,
  name,
  value,
  onChange,
  icon: Icon,
  type = "text",
  autoComplete,
  required = false,
  readOnly = false,
}) => (
  <div>
    <label htmlFor={`profile-${name}`} className="mb-2 block text-sm font-medium text-text">
      {label}
      {required && (
        <span className="ml-1 text-destructive" aria-hidden="true">
          *
        </span>
      )}
    </label>
    <div className="relative">
      <Icon
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
        aria-hidden="true"
      />
      <input
        id={`profile-${name}`}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        readOnly={readOnly}
        autoComplete={autoComplete}
        className={`account-field pl-10 pr-4 ${readOnly ? "cursor-default opacity-80" : ""}`}
      />
    </div>
  </div>
);
export default AccountProfilePage;
