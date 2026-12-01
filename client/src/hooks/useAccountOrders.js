import { useQuery } from "@tanstack/react-query";
import api from "../services/api";

const NON_RETRYABLE_STATUSES = [401, 403, 429];

// The API paginates orders (default 10, maximum 100). Fetch every page so
// account counts, search and grouped filters cover the full order history.
export async function fetchAccountOrders({ signal }) {
  const limit = 100;
  const first = (await api.get("/orders", { params: { page: 1, limit }, signal })).data;
  const byId = new Map((first.data || []).map((order) => [order._id, order]));
  const pages = Math.ceil((first.meta?.total ?? byId.size) / limit);
  for (let page = 2; page <= pages; page += 1) {
    const result = (await api.get("/orders", { params: { page, limit }, signal })).data;
    for (const order of result.data || []) byId.set(order._id, order);
  }
  return { ...first, data: [...byId.values()] };
}

export default function useAccountOrders(userId, { live = false } = {}) {
  return useQuery({
    queryKey: ["orders", "mine", userId],
    enabled: Boolean(userId),
    queryFn: fetchAccountOrders,
    staleTime: 15_000,
    refetchInterval: live
      ? (query) => (query.state.data?.meta?.total > 100 ? false : 30_000)
      : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (count, error) => !NON_RETRYABLE_STATUSES.includes(error?.response?.status) && count < 1,
  });
}
