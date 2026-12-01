import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { formatDate } from "../../utils/formatDate";
import ReviewDetailsModal from "../../components/admin/ReviewDetailsModal";
import Dropdown from "../../components/ui/Dropdown";
import { Star, Check, Clock, CheckCircle, X, Eye } from "lucide-react";

const FILTER_OPTIONS = [
  { value: "", label: "All", icon: Star, color: "text-text-muted" },
  { value: "pending", label: "Pending", icon: Clock, color: "text-amber-500" },
  {
    value: "approved",
    label: "Approved",
    icon: CheckCircle,
    color: "text-emerald-500",
  },
  { value: "rejected", label: "Rejected", icon: X, color: "text-rose-500" },
];

const STATUS_MAP = {
  pending: { label: "Pending", cls: "bg-amber-100 text-amber-700" },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-700" },
  rejected: { label: "Rejected", cls: "bg-rose-100 text-rose-700" },
};

const AdminReviewsPage = () => {
  // * Refresh the moderation list when operational data changes.
  useAdminRealtimeRefresh();
  // * Search term.
  const [search, setSearch] = useState("");
  // * Moderation status filter.
  const [statusFilter, setStatusFilter] = useState("");
  // * Current result page.
  const [page, setPage] = useState(1);
  // * Review opened in the details modal.
  const [selectedReview, setSelectedReview] = useState(null);

  // * Query keyed by all list filters so cached pages remain distinct.
  const { data, isPending } = useQuery({
    queryKey: ["admin", "reviews", page, search, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ page, limit: 20 });
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);
      const res = await api.get(`/reviews/all?${params.toString()}`);
      return res.data;
    },
  });

  // * Normalize the query result for rendering.
  const reviews = data?.data ?? [];
  // * Pagination metadata, with a safe initial value.
  const meta = data?.meta ?? { total: 0, limit: 20 };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Reviews"
        subtitle="Moderate customer reviews and manage what appears in the store."
      />

      {/* Filter bar */}
      <AdminFilterBar
        filterCount={1}
        ariaLabel="Review filters"
        search={
          <AdminSearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Search reviews..."
            ariaLabel="Search reviews"
          />
        }
      >
        {/* Status Filter */}
        <div className="relative min-w-0">
          <Dropdown
            trigger={
              <>
                {(() => {
                  const { icon, color } = FILTER_OPTIONS.find((s) => s.value === statusFilter);
                  const Icon = icon || Star;
                  return (
                    <Icon className={`w-4 h-4 mr-2 ${color} text-white group-hover:text-white`} />
                  );
                })()}
                <span className="flex-1 text-left whitespace-nowrap">
                  {" "}
                  {FILTER_OPTIONS.find((s) => s.value === statusFilter).label}
                </span>
              </>
            }
            color="primary"
            fullWidth
            menuClassName="sm:w-48"
          >
            {FILTER_OPTIONS.map((s) => (
              <button
                key={s.value}
                onClick={() => {
                  setStatusFilter(s.value);
                  setPage(1);
                }}
                className={`w-full text-left px-4 py-2.5 text-sm flex items-center gap-3 hover:bg-background transition-colors ${
                  statusFilter === s.value ? "text-primary font-semibold bg-primary/5" : "text-text"
                }`}
              >
                <s.icon className={`w-4 h-4 ${s.color}`} />
                <span className="flex-1">{s.label}</span>
                {statusFilter === s.value && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </Dropdown>
        </div>
      </AdminFilterBar>

      <div className="bg-surface rounded-[20px] shadow-sm border border-border/60 overflow-hidden">
        <AdminTableHeader
          title="Customer reviews"
          description="Moderate feedback before it appears in the store."
          total={meta.total}
          countLabel="reviews"
        />
        <div className="overflow-x-auto">
          {isPending ? (
            <TableSkeleton rows={6} cols={7} />
          ) : !reviews.length ? (
            <EmptyState
              icon={<Star className="mx-auto w-10 h-10 text-text-muted" />}
              title="No reviews found"
            />
          ) : (
            <table className="w-full text-sm min-w-max">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW_CLASS}>
                  <th className="text-left py-4 px-4">Product</th>
                  <th className="text-left py-4 px-4">Reviewer</th>
                  <th className="text-center py-4 px-4">Rating</th>
                  <th className="text-center py-4 px-4">Status</th>
                  <th className="text-right py-4 px-4">Date</th>
                  <th className="text-center py-4 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border admin-table">
                {reviews.map((r) => (
                  <tr key={r._id} className="hover:bg-background-soft/30">
                    <td className="py-3 px-4 text-text">{`${r.product?.name} review` || "—"}</td>
                    <td className="py-3 px-4 text-text-muted">{r.user?.name || "—"}</td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                        <span className="font-medium">{r.rating}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <StatusPill status={r.status} map={STATUS_MAP} />
                    </td>
                    <td className="py-3 px-4 text-right text-text-muted">
                      {formatDate(r.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => setSelectedReview(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md bg-background-soft hover:bg-primary/10 text-text-muted hover:text-primary transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {!isPending && reviews.length > 0 ? (
          <AdminTablePagination
            page={page}
            total={meta.total}
            limit={meta.limit}
            onChange={setPage}
          />
        ) : null}
      </div>

      {selectedReview && (
        <ReviewDetailsModal review={selectedReview} onClose={() => setSelectedReview(null)} />
      )}
    </div>
  );
};

export default AdminReviewsPage;
