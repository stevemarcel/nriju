import { AdminCircleCheckbox } from "../../components/admin/AdminModalPrimitives";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { setUser } from "../../slices/authSlice";
import api from "../../services/api";
import { toast } from "sonner";
import AccountShell, { AccountPageHeader } from "../../components/account/AccountShell";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import {
  AlertCircle,
  Building2,
  Check,
  Home,
  MapPin,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
} from "lucide-react";

const EMPTY_ADDRESSES = [];
const EMPTY_ADDRESS = {
  label: "home",
  name: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  isDefault: false,
};
const LABELS = [
  { value: "home", label: "Home", Icon: Home },
  { value: "work", label: "Work", Icon: Building2 },
  { value: "other", label: "Other", Icon: MapPin },
];

const Field = ({ label, name, value, onChange, type = "text", required = true, autoComplete }) => (
  <div>
    <label htmlFor={`address-${name}`} className="mb-1.5 block text-sm font-medium text-text">
      {label}
      {required && (
        <span className="ml-1 text-destructive" aria-hidden="true">
          *
        </span>
      )}
    </label>
    <input
      id={`address-${name}`}
      type={type}
      name={name}
      value={value}
      onChange={onChange}
      required={required}
      autoComplete={autoComplete}
      className="account-field"
    />
  </div>
);

const AddressesPage = () => {
  // * Redux dispatch, Signed-in account, Current route, Page navigation.
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();
  // * Stable empty fallback prevents repeated location-state effects.
  const addresses = user?.addresses || EMPTY_ADDRESSES;
  const sortedAddresses = [...addresses].sort(
    (a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)),
  );
  // * Address editor, mutation progress and confirmation state.
  const [form, setForm] = useState(EMPTY_ADDRESS);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingDefaultId, setSettingDefaultId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [addressToDelete, setAddressToDelete] = useState(null);
  const [error, setError] = useState("");

  // ---

  // ? Close form.
  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_ADDRESS);
    setError("");
  };

  // ? Populate new-address defaults from the current account.
  const openNewAddressForm = useCallback(() => {
    setEditingId(null);
    setForm({
      ...EMPTY_ADDRESS,
      name: user?.name || "",
      phone: user?.phone || "",
      isDefault: addresses.length === 0,
    });
    setError("");
    setFormOpen(true);
  }, [user?.name, user?.phone, addresses.length]);

  // ? Populate edit fields from the selected address.
  const openEditAddressForm = useCallback((address) => {
    setEditingId(address._id);
    setForm({
      label: address.label || "home",
      name: address.name || "",
      phone: address.phone || "",
      line1: address.line1 || "",
      line2: address.line2 || "",
      city: address.city || "",
      state: address.state || "",
      isDefault: Boolean(address.isDefault),
    });
    setError("");
    setFormOpen(true);
  }, []);

  // ! Consume a requested form once, then remove the navigation state.
  useEffect(() => {
    const { addAddress, editAddressId } = location.state || {};
    if (!addAddress && !editAddressId) return;

    if (addAddress) {
      openNewAddressForm();
    } else {
      const address = addresses.find((item) => item._id === editAddressId);
      if (address) openEditAddressForm(address);
    }

    navigate("/account/addresses", { replace: true, state: null });
  }, [addresses, location.state, navigate, openNewAddressForm, openEditAddressForm]);

  // ---

  // ? Update the form draft.
  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  // ? Save validated account details.
  const handleSave = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = editingId
        ? await api.put(`/auth/me/addresses/${editingId}`, form)
        : await api.post("/auth/me/addresses", form);
      dispatch(setUser(response.data.data));
      toast.success(editingId ? "Address updated." : "Address added.");
      closeForm();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to save this address.");
    } finally {
      setSaving(false);
    }
  };

  // ? Set the selected address as the default.
  const handleSetDefault = async (addressId) => {
    setSettingDefaultId(addressId);
    try {
      const response = await api.patch(`/auth/me/addresses/${addressId}/default`);
      dispatch(setUser(response.data.data));
      toast.success("Default address updated.");
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || "Unable to set the default address.");
    } finally {
      setSettingDefaultId(null);
    }
  };

  // ? Remove the confirmed address.
  const handleDelete = async () => {
    if (!addressToDelete) return;
    const { _id: addressId } = addressToDelete;
    setDeletingId(addressId);
    try {
      const response = await api.delete(`/auth/me/addresses/${addressId}`);
      dispatch(setUser(response.data.data));
      toast.success("Address removed.");
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || "Unable to remove this address.");
    } finally {
      setDeletingId(null);
      setAddressToDelete(null);
    }
  };

  return (
    <AccountShell>
      {/* Address book heading */}
      <AccountPageHeader
        icon={MapPin}
        title="Saved addresses"
        description="Keep delivery details ready for a quicker checkout."
        actions={
          <button
            type="button"
            onClick={openNewAddressForm}
            className="btn-primary w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add address
          </button>
        }
      >
        <p className="mt-3 text-xs font-semibold text-primary">
          {addresses.length} saved {addresses.length === 1 ? "address" : "addresses"}
        </p>
      </AccountPageHeader>
      {formOpen && (
        <section
          className="account-card mb-6 border-primary/25"
          aria-labelledby="address-form-title"
        >
          {/* Address editor heading */}
          <div className="mb-5">
            <h2 id="address-form-title" className="font-heading text-lg font-bold text-text">
              {editingId ? "Edit address" : "New address"}
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              All fields except address line 2 are required.
            </p>
          </div>
          {/* Address form */}
          <form onSubmit={handleSave} className="space-y-4">
            {error && (
              <div
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </div>
            )}
            {/* Address label */}
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-text">Address label</legend>
              <div className="flex flex-wrap gap-2">
                {LABELS.map(({ value, label, Icon }) => {
                  const selected = form.label === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setForm((current) => ({ ...current, label: value }))}
                      aria-pressed={selected}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${selected ? "border-primary bg-primary/10 text-primary" : "border-border-soft bg-background text-text-secondary nr-hover-border nr-hover-ink"}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {/* Recipient details */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Recipient name"
                name="name"
                value={form.name}
                onChange={handleChange}
                autoComplete="name"
              />
              <Field
                label="Phone number"
                name="phone"
                type="tel"
                value={form.phone}
                onChange={handleChange}
                autoComplete="tel"
              />
            </div>
            <Field
              label="Street address"
              name="line1"
              value={form.line1}
              onChange={handleChange}
              autoComplete="address-line1"
            />
            <Field
              label="Address line 2"
              name="line2"
              value={form.line2}
              onChange={handleChange}
              autoComplete="address-line2"
              required={false}
            />
            {/* Locality */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="City"
                name="city"
                value={form.city}
                onChange={handleChange}
                autoComplete="address-level2"
              />
              <Field
                label="State"
                name="state"
                value={form.state}
                onChange={handleChange}
                autoComplete="address-level1"
              />
            </div>
            <AdminCircleCheckbox
              checked={form.isDefault}
              disabled={saving}
              onChange={(checked) => setForm((current) => ({ ...current, isDefault: checked }))}
            >
              Use as my default delivery address
            </AdminCircleCheckbox>
            {/* Form actions */}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center">
              <button type="button" onClick={closeForm} disabled={saving} className="btn-outline">
                Cancel
              </button>
              <button type="submit" disabled={saving} aria-busy={saving} className="btn-primary">
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? "Saving..." : editingId ? "Save changes" : "Save address"}
              </button>
            </div>
          </form>
        </section>
      )}

      {addresses.length === 0 ? (
        <section className="rounded-card border border-border-soft bg-background px-6 py-14 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft">
            <MapPin className="h-7 w-7 text-primary" aria-hidden="true" />
          </div>
          <h2 className="font-heading text-lg font-semibold text-text">No saved addresses</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-text-secondary">
            Add a shipping address now to make your next checkout quicker.
          </p>
          {!formOpen && (
            <button type="button" onClick={openNewAddressForm} className="btn-primary mt-5">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add your first address
            </button>
          )}
        </section>
      ) : (
        <section aria-label="Saved addresses" className="grid gap-4 sm:grid-cols-2">
          {sortedAddresses.map((address) => {
            const LabelIcon = LABELS.find((item) => item.value === address.label)?.Icon || MapPin;
            const isSettingDefault = settingDefaultId === address._id;
            const isDeleting = deletingId === address._id;
            return (
              <article
                key={address._id}
                className={`relative flex h-full flex-col overflow-hidden rounded-card border bg-background p-5 shadow-sm transition-[border-color,box-shadow] nr-hover-border nr-hover-elevation ${address.isDefault ? "border-primary/40 ring-1 ring-primary/15" : "border-border-soft"}`}
              >
                {address.isDefault && (
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-primary" />
                )}
                {/* Address card heading and actions */}
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border-soft pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-chip bg-accent-soft px-3 py-1.5 text-xs font-semibold capitalize text-primary">
                      <LabelIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {address.label}
                    </span>
                    {address.isDefault && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        Default
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAddressForm(address)}
                      className="rounded-button border border-border p-2.5 text-text-secondary transition-colors nr-hover-border nr-hover-tint nr-hover-text focus:outline-none focus:ring-2 focus:ring-primary"
                      aria-label={`Edit ${address.label} address`}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddressToDelete(address)}
                      disabled={isDeleting}
                      className="rounded-button border border-border p-2.5 text-text-secondary transition-colors nr-hover-danger nr-hover-danger-text disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-red-500"
                      aria-label={`Remove ${address.label} address`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {/* Delivery address */}
                <address className="flex-1 rounded-xl bg-background-soft p-4 not-italic">
                  <p className="font-medium text-text">{address.name}</p>
                  <p className="mt-1 text-sm text-text-secondary">{address.phone}</p>
                  <p className="mt-3 text-sm leading-6 text-text-secondary">
                    {address.line1}
                    {address.line2 && (
                      <>
                        <br />
                        {address.line2}
                      </>
                    )}
                    <br />
                    {address.city}, {address.state}
                  </p>
                </address>
                <div className="mt-auto pt-4">
                  {address.isDefault ? (
                    <div className="flex min-h-11 items-center justify-center gap-2 rounded-button bg-accent-soft px-3 text-sm font-semibold text-primary">
                      <Check className="h-4 w-4" aria-hidden="true" /> Default delivery address
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(address._id)}
                      disabled={isSettingDefault}
                      aria-busy={isSettingDefault}
                      className="btn-outline w-full"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {isSettingDefault ? "Updating..." : "Set as default"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
      {/* Removal confirmation */}
      <ConfirmModal
        open={Boolean(addressToDelete)}
        title="Remove address?"
        description="This saved address will be permanently removed from your account."
        confirmLabel="Remove address"
        variant="destructive"
        onConfirm={handleDelete}
        onCancel={() => setAddressToDelete(null)}
      />
    </AccountShell>
  );
};

export default AddressesPage;
