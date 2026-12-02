import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  Clock,
  Inbox,
  CheckCircle2,
  Search,
  RefreshCw,
  ChevronRight,
} from "lucide-react";
import Dropdown from "../../components/ui/Dropdown";
import {
  AdminPageHeader,
  AdminStatCard,
  AdminFilterBar,
  AdminSearchInput,
  AdminTableHeader,
  AdminTablePagination,
  ADMIN_TABLE_HEAD_ROW_CLASS,
  TableSkeleton,
  EmptyState,
} from "../../components/admin/AdminPrimitives";
import {
  RecoveryStatus,
  RecoveryError,
  RECOVERY_LABELS,
  recoveryDate,
  errorMessage,
} from "../../components/account/RecoveryPrimitives";
import api from "../../services/api";
const FILTERS = [
  { value: "", label: "All requests" },
  ...Object.entries(RECOVERY_LABELS)
    .filter(([value]) => value !== "pending_email_verification")
    .map(([value, label]) => ({ value, label })),
];
const STATS = [
  { label: "Awaiting review", status: "pending_review", icon: Inbox },
  { label: "Awaiting approval", status: "awaiting_approval", icon: ShieldCheck },
  { label: "Security hold", status: "security_hold", icon: Clock },
  { label: "Completed", status: "completed", icon: CheckCircle2 },
];
export default function AdminAccountRecoveryPage() {
  // * Separate the draft search from the submitted query.
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  // * Status, pagination and dropdown control.
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [filterOpen, setFilterOpen] = useState(false);
  // * Request data and server-provided status counts.
  const query = useQuery({
    queryKey: ["admin", "account-recovery", status, search, page],
    queryFn: async () =>
      (
        await api.get("/recovery/admin", {
          params: { status, search, page },
          skipGlobalErrorToast: true,
        })
      ).data.data,
    retry: false,
  });
  // * Derive the current result and counts.
  const data = query.data;
  const counts = Object.fromEntries((data?.counts || []).map((item) => [item._id, item.count]));
  // ? Reset the current page and dismiss the filter.
  const selectStatus = (value) => {
    setStatus(value);
    setPage(1);
    setFilterOpen(false);
  };
  // ? Submit only when the search form is confirmed.
  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(draft.trim());
    setPage(1);
  };

  // ? Clear draft and applied filters together.
  const clearFilters = () => {
    setDraft("");
    setSearch("");
    selectStatus("");
  };

  return (
    <div className="space-y-5">
      {/* Recovery management heading */}
      <AdminPageHeader
        title="Account recovery"
        subtitle="Investigate and resolve customer account recovery requests securely."
        action={
          <button
            type="button"
            disabled={query.isFetching}
            className="btn-outline"
            onClick={() => query.refetch()}
          >
            <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />
      {data?.enabled === false && (
        <div
          role="status"
          className="rounded-xl border border-primary/20 bg-accent-soft p-4 text-sm text-primary"
        >
          Recovery mutations and automatic completion are disabled by configuration.
        </div>
      )}
      {/* Recovery status metrics */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {STATS.map((stat) => (
          <button
            type="button"
            key={stat.status}
            aria-pressed={status === stat.status}
            className={`rounded-card text-left transition-colors focus-visible:ring-2 focus-visible:ring-primary ${status === stat.status ? "ring-2 ring-primary" : ""}`}
            onClick={() => selectStatus(status === stat.status ? "" : stat.status)}
          >
            <AdminStatCard
              label={stat.label}
              icon={stat.icon}
              value={query.isError ? "Unavailable" : counts[stat.status] || 0}
              loading={query.isPending}
            />
          </button>
        ))}
      </div>
      {/* Filters */}
      <AdminFilterBar
        filterCount={1}
        ariaLabel="Recovery filters"
        search={
          <form className="flex min-w-0 gap-2" onSubmit={submitSearch}>
            <div className="min-w-0 flex-1">
              <AdminSearchInput
                ariaLabel="Search recovery requests"
                value={draft}
                onChange={setDraft}
                placeholder="Reference or email"
              />
            </div>
            <button type="submit" className="btn-primary min-h-10">
              <Search className="h-4 w-4" />
              <span className="sr-only sm:not-sr-only">Search</span>
            </button>
          </form>
        }
      >
        <Dropdown
          open={filterOpen}
          onOpenChange={setFilterOpen}
          openOnHover={false}
          trigger={FILTERS.find((item) => item.value === status)?.label}
          color="primary"
          noBorder
          fullWidth
          align="right"
          ariaLabel="Filter recovery status"
          menuClassName="min-w-52"
        >
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => selectStatus(item.value)}
              className={`block w-full px-3 py-2 text-left text-sm nr-hover-tint ${status === item.value ? "font-bold text-primary" : "text-text"}`}
            >
              {item.label}
            </button>
          ))}
        </Dropdown>
      </AdminFilterBar>
      {/* Requests */}
      <section className="admin-panel overflow-hidden">
        <AdminTableHeader
          title="Recovery requests"
          description="Review identity proof and request status."
          total={data?.total || 0}
          countLabel="requests"
        />
        {query.isPending ? (
          <TableSkeleton rows={6} cols={6} />
        ) : query.isError ? (
          <div className="p-4">
            <RecoveryError message={errorMessage(query.error)} />
          </div>
        ) : !data?.rows.length ? (
          <EmptyState
            icon={<Inbox className="mx-auto h-10 w-10 text-primary" />}
            title="No matching recovery requests"
            action={
              <button type="button" className="btn-outline mt-4" onClick={clearFilters}>
                Clear filters
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[64rem] text-sm">
              {/* Request table columns */}
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW_CLASS}>
                  <th scope="col" className="px-4 py-4 text-left">
                    Reference
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Email change
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Identity proof
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Submitted
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-4 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              {/* Request rows */}
              <tbody className="admin-table divide-y divide-border">
                {data.rows.map((record) => (
                  <tr key={record._id} className="nr-hover-tint">
                    <td className="px-4 py-3 font-semibold">{record.reference}</td>
                    <td className="max-w-72 break-all px-4 py-3 text-xs text-text-secondary">
                      <p>{record.oldEmail}</p>
                      <p className="mt-1 text-text">→ {record.newEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {record.proofMethod || "Pending"}
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {recoveryDate(record.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <RecoveryStatus status={record.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/account-recovery/${record._id}`}
                        className="btn-ghost btn-compact whitespace-nowrap"
                      >
                        View request <ChevronRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && (
          <AdminTablePagination page={page} total={data.total} limit={20} onChange={setPage} />
        )}
      </section>
    </div>
  );
}
