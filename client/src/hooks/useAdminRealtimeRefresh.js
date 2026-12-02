import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

// ? Refresh active admin queries after successful mutations and tab visibility changes.
export const useAdminRealtimeRefresh = () => {
  // * Shared admin query cache.
  const queryClient = useQueryClient();

  // * Subscribe to successful mutations for the lifetime of this hook.
  useEffect(() => {
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      // ! Ignore intermediate mutation events.
      if (event?.type !== "updated" || event.action?.type !== "success") {
        return;
      }

      // ! Mutations with targeted invalidation opt out of the broad refresh.
      if (event.mutation?.options?.meta?.skipAdminRefresh) {
        return;
      }

      queryClient.invalidateQueries({
        queryKey: ["admin"],
        exact: false,
        refetchType: "active",
      });

      queryClient.invalidateQueries({
        queryKey: ["settings"],
        exact: false,
        refetchType: "active",
      });
    });

    return unsubscribe;
  }, [queryClient]);

  // * Refresh admin data when the tab becomes visible again.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        return;
      }

      queryClient.invalidateQueries({
        queryKey: ["admin"],
        exact: false,
        refetchType: "active",
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [queryClient]);
};

// ? Default admin queries to fresh data on mount and focus; callers may override.
export const useAdminQuery = (options) => {
  return useQuery({
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    staleTime: 0,
    ...options,
  });
};
