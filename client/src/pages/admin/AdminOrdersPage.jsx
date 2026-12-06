import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../../services/api";
import {
  AdminPageHeader,
  AdminFilterBar,
  AdminSearchInput,
  AdminTableHeader,
  AdminTablePagination,
  ADMIN_TABLE_HEAD_ROW_CLASS,
  TableSkeleton,
  EmptyState,
  StatusPill,
} from "../../components/admin/AdminPrimitives";
import { useAdminRealtimeRefresh } from "../../hooks/useAdminRealtimeRefresh";
import { formatNaira } from "../../utils/formatMoney";
import { formatDate } from "../../utils/formatDate";
import OrderDetailsModal from "../../components/admin/OrderDetailsModal";
import Dropdown from "../../components/ui/Dropdown";
import {
  ShoppingCart,
  Eye,
  Package,
  Check,
  Clock,
  Truck,
  CheckCircle,
  X,
  RotateCcw,
  CreditCard,
  Store,
  MapPin,
  UserRoundCheck,
  UserRoundX,
  Users,
  CircleAlert,
  Wallet,
} from "lucide-react";

// * Fulfilment, payment and courier filter options.
const FULFILMENT_OPTIONS = [
  { value: "", label: "All fulfilment methods", Icon: Package, color: "text-text-muted" },
  { value: "own", label: "Nriju own fleet", Icon: Truck, color: "text-blue-500" },
  { value: "thirdparty", label: "Third-party delivery", Icon: MapPin, color: "text-violet-500" },
  { value: "pickup", label: "Store pickup", Icon: Store, color: "text-cyan-500" },
];

const PAYMENT_STATUS_OPTIONS = [
  { value: "", label: "All payment statuses", Icon: CreditCard, color: "text-text-muted" },
  { value: "review", label: "Under review", Icon: CircleAlert, color: "text-amber-500" },
  { value: "unpaid", label: "Unpaid", Icon: Wallet, color: "text-text-muted" },
  { value: "pending", label: "Pending", Icon: Clock, color: "text-amber-500" },
  { value: "paid", label: "Paid", Icon: CheckCircle, color: "text-emerald-500" },
  { value: "failed", label: "Failed", Icon: X, color: "text-rose-500" },
  { value: "collected", label: "Collected", Icon: Wallet, color: "text-emerald-500" },
  { value: "reconciled", label: "Reconciled", Icon: CheckCircle, color: "text-emerald-500" },
  { value: "refunded", label: "Refunded", Icon: RotateCcw, color: "text-slate-500" },
];

const COURIER_OPTIONS = [
  { value: "", label: "All courier assignments", Icon: Users, color: "text-text-muted" },
  { value: "assigned", label: "Assigned", Icon: UserRoundCheck, color: "text-emerald-500" },
  { value: "unassigned", label: "Unassigned", Icon: UserRoundX, color: "text-amber-500" },
];

// * Order status options.
const STATUS_OPTIONS = [
  {
    value: "",
    label: "All statuses",
    Icon: ShoppingCart,
    color: "text-text-muted",
  },
  { value: "pending", label: "Pending", Icon: Clock, color: "text-amber-500" },
  {
    value: "confirmed",
    label: "Confirmed",
    Icon: CheckCircle,
    color: "text-blue-500",
  },
  {
    value: "preparing",
    label: "Preparing",
    Icon: Package,
    color: "text-violet-500",
  },
  { value: "ready_for_delivery", label: "Ready for delivery", Icon: Truck, color: "text-cyan-500" },
  {
    value: "ready_for_pickup",
    label: "Ready for pickup",
    Icon: Truck,
    color: "text-cyan-500",
  },
  {
    value: "on_the_way",
    label: "On the way",
    Icon: Truck,
    color: "text-indigo-500",
  },
  {
    value: "delivered",
    label: "Delivered",
    Icon: CheckCircle,
    color: "text-emerald-500",
  },
  {
    value: "picked_up",
    label: "Picked up",
    Icon: CheckCircle,
    color: "text-emerald-500",
  },
  { value: "cancelled", label: "Cancelled", Icon: X, color: "text-rose-500" },
  {
    value: "refunded",
    label: "Refunded",
    Icon: RotateCcw,
    color: "text-slate-500",
  },
];

const STATUS_MAP = {
  pending: {
    label: "Pending",
    cls: "bg-amber-100 text-amber-700",
    icon: <Clock className="w-3 h-3" />,
  },
  confirmed: {
    label: "Confirmed",
    cls: "bg-blue-100 text-blue-700",
    icon: <CheckCircle className="w-3 h-3" />,
  },
  preparing: {
    label: "Preparing",
    cls: "bg-violet-100 text-violet-700",
    icon: <Package className="w-3 h-3" />,
  },
  ready_for_delivery: {
    label: "Ready for delivery",
    cls: "bg-cyan-100 text-cyan-700",
    icon: <Truck className="w-3 h-3" />,
  },
  ready_for_pickup: {
    label: "Ready for pickup",
    cls: "bg-cyan-100 text-cyan-700",
    icon: <Truck className="w-3 h-3" />,
  },
  on_the_way: {
    label: "On the way",
    cls: "bg-indigo-100 text-indigo-700",
    icon: <Truck className="w-3 h-3" />,
  },
  delivered: {
    label: "Delivered",
    cls: "bg-emerald-100 text-emerald-700",
    icon: <CheckCircle className="w-3 h-3" />,
  },
  picked_up: {
    label: "Picked up",
    cls: "bg-emerald-100 text-emerald-700",
    icon: <CheckCircle className="w-3 h-3" />,
  },
  cancelled: {
    label: "Cancelled",
    cls: "bg-rose-100 text-rose-700",
    icon: <X className="w-3 h-3" />,
  },
  refunded: {
    label: "Refunded",
    cls: "bg-slate-200 text-slate-600",
    icon: <RotateCcw className="w-3 h-3" />,
  },
};

// ? Render each order filter with the shared admin dropdown presentation.
const OrderFilter = ({ options, value, onChange, label, disabled = false, align = "left" }) => {
  // * Current option, with a safe fallback to the unfiltered state.
  const selected = options.find((option) => option.value === value) || options[0];
  const Icon = selected.Icon;

  return (
    <div className="min-w-0">
      {/* Filter trigger and options */}
      <Dropdown
        trigger={
          <>
            <Icon className="mr-2 h-4 w-4 shrink-0 text-white" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-left">{selected.label}</span>
          </>
        }
        ariaLabel={`${label}: ${selected.label}`}
        color="primary"
        fullWidth
        disabled={disabled}
        align={align}
        triggerClassName="[&>svg:last-child]:shrink-0"
        menuClassName="sm:min-w-56"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={value === option.value}
            className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors nr-hover-tint ${
              value === option.value ? "bg-primary/5 font-semibold text-primary" : "text-text"
            }`}
          >
            <option.Icon className={`h-4 w-4 shrink-0 ${option.color}`} aria-hidden="true" />
            <span className="flex-1">{option.label}</span>
            {value === option.value && (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        ))}
      </Dropdown>
    </div>
  );
};

const AdminOrdersPage = () => {
  // * Refresh administrative data when relevant events arrive.
  useAdminRealtimeRefresh();
  // * Query cache.
  const queryClient = useQueryClient();
  // * Search, status filter, delivery method, payment status, courier assignment, page, detail order state.
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [courierAssignment, setCourierAssignment] = useState("");
  const [page, setPage] = useState(1);
  const [detailOrder, setDetailOrder] = useState(null);

  // * Data.
  const { data, isPending } = useQuery({
    queryKey: [
      "admin",
      "orders",
      page,
      search,
      statusFilter,
      deliveryMethod,
      paymentStatus,
      courierAssignment,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({ page, limit: 10 });
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);
      if (deliveryMethod) params.set("deliveryMethod", deliveryMethod);
      if (paymentStatus) params.set("paymentStatus", paymentStatus);
      if (courierAssignment) params.set("courierAssignment", courierAssignment);
      const res = await api.get(`/orders/all?${params.toString()}`);
      return res.data;
    },
  });

  // * Orders, meta.
  const orders = data?.data ?? [];
  const meta = data?.meta ?? { total: 0, limit: 10 };

  // ---

  // ? Invalidate the affected admin list queries.
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });

  return (
    <div className="space-y-6">
      {/* Orders heading */}
      <AdminPageHeader
        title="Orders"
        subtitle="Track orders, update statuses and review customer purchases."
      />

      {/* Filter bar */}
      <AdminFilterBar
        filterCount={4}
        ariaLabel="Order filters"
        search={
          <AdminSearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Search orders..."
            ariaLabel="Search orders"
          />
        }
      >
        {/* Status filter */}
        <OrderFilter
          options={STATUS_OPTIONS}
          value={statusFilter}
          label="Order status"
          onChange={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
        />
        {/* Fulfilment method filter */}
        <OrderFilter
          options={FULFILMENT_OPTIONS}
          value={deliveryMethod}
          label="Fulfilment method"
          onChange={(value) => {
            setDeliveryMethod(value);
            setCourierAssignment("");
            setPage(1);
          }}
        />
        {/* Payment status filter */}
        <OrderFilter
          options={PAYMENT_STATUS_OPTIONS}
          value={paymentStatus}
          label="Payment status"
          onChange={(value) => {
            setPaymentStatus(value);
            setPage(1);
          }}
        />
        {/* Courier assignment filter */}
        <OrderFilter
          options={COURIER_OPTIONS}
          value={courierAssignment}
          label="Courier assignment"
          disabled={!!deliveryMethod && deliveryMethod !== "own"}
          align="right"
          onChange={(value) => {
            setCourierAssignment(value);
            setPage(1);
          }}
        />
      </AdminFilterBar>

      {/* Order list */}
      <div className="admin-panel overflow-hidden">
        <AdminTableHeader
          title="Order list"
          description="Review purchases and update fulfilment status."
          total={meta.total}
          countLabel="orders"
        />
        <div className="overflow-x-auto">
          {isPending ? (
            <TableSkeleton rows={6} cols={7} />
          ) : !orders.length ? (
            <EmptyState
              icon={<ShoppingCart className="mx-auto w-10 h-10 text-text-muted" />}
              title="No orders found"
            />
          ) : (
            <table className="w-full text-sm min-w-max">
              {/* Order table columns */}
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW_CLASS}>
                  <th className="text-left py-4 px-4">Order</th>
                  <th className="text-left py-4 px-4">Customer</th>
                  <th className="text-center py-4 px-4">Items</th>
                  <th className="text-left py-4 px-4">Total</th>
                  <th className="text-center py-4 px-4">Status</th>
                  <th className="text-right py-4 px-4">Date</th>
                  <th className="text-center py-4 px-4">Actions</th>
                </tr>
              </thead>
              {/* Order rows */}
              <tbody className="divide-y divide-border admin-table">
                {orders.map((o) => (
                  <tr key={o._id} className="nr-hover-tint">
                    <td className="py-3 px-4">
                      <span className="font-medium text-text block truncate">
                        {o.orderNumber || "-"}
                      </span>
                      <span className="text-xs text-text-secondary">
                        {{
                          own: "Nriju own fleet",
                          thirdparty: "Third-party delivery",
                          pickup: "Store pickup",
                        }[o.deliveryMethod] || o.deliveryMethod}
                      </span>
                      {o.deliveryMethod === "own" && (
                        <span className="block text-xs text-text-secondary">
                          {o.assignedCourier?.name
                            ? `Courier: ${o.assignedCourier.name}`
                            : "No courier assigned"}
                        </span>
                      )}
                    </td>
                    <td className="text-left py-3 px-4 text-text-muted">
                      <span className="block truncate text-text">
                        {o.user?.name || o.guestName || "-"}
                      </span>
                      <span className="text-xs text-text-secondary">{o.user?.email || ""}</span>
                    </td>
                    <td className="text-center py-3 px-4">{o.items.length}</td>
                    <td className="text-left py-3 px-4 font-heading font-semibold">
                      {formatNaira(o.total)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <StatusPill status={o.status} map={STATUS_MAP} />
                      <span
                        className={`block mt-1 text-xs font-medium ${o.paymentReviewRequired ? "text-error" : "text-text-secondary"}`}
                      >
                        {o.paymentReviewRequired
                          ? "Payment under review"
                          : `Payment: ${o.paymentStatus || "unknown"}`}
                      </span>
                    </td>
                    <td className="text-right py-3 px-4 text-text-muted">
                      {formatDate(o.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => setDetailOrder(o)}
                        className="btn-ghost btn-compact nr-hover-tint nr-hover-text"
                      >
                        <Eye className="w-3 h-3" />
                        {o.fulfilmentActions?.canAssignCourier && !o.assignedCourier
                          ? "View / assign courier"
                          : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {!isPending && orders.length > 0 ? (
          <AdminTablePagination
            page={page}
            total={meta.total}
            limit={meta.limit}
            onChange={setPage}
          />
        ) : null}
      </div>

      {/* Order detail drawer */}
      {detailOrder && (
        <OrderDetailsModal
          order={detailOrder}
          statusOptions={STATUS_OPTIONS.filter((o) => o.value)}
          onClose={() => setDetailOrder(null)}
          onUpdated={() => {
            setDetailOrder(null);
            invalidate();
          }}
        />
      )}
    </div>
  );
};

export default AdminOrdersPage;
