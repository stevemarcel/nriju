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
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Dropdown from "../../components/ui/Dropdown";
import { AdminPageHeader, AdminStatCard } from "../../components/admin/AdminPrimitives";
import {
  RecoveryStatus,
  RecoveryLoading,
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
  const [draft, setDraft] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [filterOpen, setFilterOpen] = useState(false);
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
  const data = query.data;
  const counts = Object.fromEntries((data?.counts || []).map((item) => [item._id, item.count]));
  const selectStatus = (value) => {
    setStatus(value);
    setPage(1);
    setFilterOpen(false);
  };
  return (
    <div className="space-y-5">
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
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {STATS.map((stat) => (
          <button
            type="button"
            key={stat.status}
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
      <section className="account-card p-4 shadow-soft sm:p-6">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(draft.trim());
              setPage(1);
            }}
          >
            <input
              aria-label="Search recovery requests"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Reference or email"
              className="account-field min-h-12 rounded-xl py-3 hover:border-primary/40"
            />
            <button type="submit" className="btn-primary">
              <Search className="h-4 w-4" />
              <span className="sr-only sm:not-sr-only">Search</span>
            </button>
          </form>
          <Dropdown
            open={filterOpen}
            onOpenChange={setFilterOpen}
            openOnHover={false}
            trigger={FILTERS.find((item) => item.value === status)?.label}
            align="right"
            menuClassName="min-w-52"
          >
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => selectStatus(item.value)}
                className={`block w-full px-3 py-2 text-left text-sm hover:bg-accent-soft ${status === item.value ? "font-bold text-primary" : "text-text"}`}
              >
                {item.label}
              </button>
            ))}
          </Dropdown>
        </div>
        {query.isPending ? (
          <RecoveryLoading />
        ) : query.isError ? (
          <RecoveryError message={errorMessage(query.error)} />
        ) : !data?.rows.length ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <Inbox className="mx-auto mb-3 h-8 w-8 text-primary" />
            <p className="font-semibold">No matching recovery requests</p>
            <button
              type="button"
              className="btn-outline mt-4"
              onClick={() => {
                setDraft("");
                setSearch("");
                selectStatus("");
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {data.rows.map((record) => (
                <Link
                  key={record._id}
                  to={`/admin/account-recovery/${record._id}`}
                  className="group flex flex-col gap-3 rounded-xl border border-border-soft bg-background-soft p-4 transition-all hover:border-primary/40 hover:shadow-sm sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-all font-heading font-bold group-hover:text-primary">
                      {record.reference}
                    </p>
                    <p className="mt-1 break-all text-sm text-text-secondary">
                      {record.oldEmail} → {record.newEmail}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      {recoveryDate(record.createdAt)} ·{" "}
                      {record.proofMethod
                        ? `Proof: ${record.proofMethod}`
                        : "Identity proof pending"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <RecoveryStatus status={record.status} />
                    <ChevronRight className="h-5 w-5 text-primary" />
                  </div>
                </Link>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
              <p className="text-sm text-text-secondary">
                {data.total} requests · Page {data.page} of {data.pages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  className="btn-outline"
                  onClick={() => setPage((current) => current - 1)}
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.pages}
                  className="btn-outline"
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
