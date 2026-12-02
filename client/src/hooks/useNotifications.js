import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../services/api";

// * Shared query keys for paginated notifications and unread counts.
const notificationKeys = {
  all: ["notifications"],
  list: (params) => ["notifications", "list", params],
  unread: ["notifications", "unread-count"],
};

// ? Fetch the requested notification page.
const useNotifications = ({ page = 1, limit = 20, unreadOnly = false, enabled = true } = {}) =>
  useQuery({
    queryKey: notificationKeys.list({ page, limit, unreadOnly }),
    queryFn: async () =>
      (
        await api.get("/notifications", {
          params: { page, limit, ...(unreadOnly ? { unreadOnly: true } : {}) },
        })
      ).data,
    enabled,
    staleTime: 15_000,
  });

// ? Poll the unread badge while the tab is active.
const useUnreadNotificationCount = (enabled = true) =>
  useQuery({
    queryKey: notificationKeys.unread,
    queryFn: async () => (await api.get("/notifications/unread-count")).data.data.unread,
    enabled,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  });

// ? Apply optimistic unread-count updates and reconcile with the server.
const useNotificationActions = () => {
  // * Notification cache.
  const queryClient = useQueryClient();

  // ? Invalidate notification queries after a mutation settles.
  const refresh = () => queryClient.invalidateQueries({ queryKey: notificationKeys.all });

  // * Single-notification mutation with rollback.
  const markRead = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.unread });
      const previous = queryClient.getQueryData(notificationKeys.unread);
      queryClient.setQueryData(notificationKeys.unread, (count = 0) => Math.max(0, count - 1));
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(notificationKeys.unread, context.previous);
      }
    },
    onSettled: refresh,
  });

  // * Bulk-read mutation with rollback.
  const markAllRead = useMutation({
    mutationFn: () => api.patch("/notifications/read-all"),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.unread });
      const previous = queryClient.getQueryData(notificationKeys.unread);
      queryClient.setQueryData(notificationKeys.unread, 0);
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(notificationKeys.unread, context.previous);
      }
    },
    onSettled: refresh,
  });

  return { markRead, markAllRead };
};

export { notificationKeys, useNotificationActions, useNotifications, useUnreadNotificationCount };
