import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * Synchronizes active admin queries following successful mutations
 * and when the browser tab becomes visible.
 */
export const useAdminRealtimeRefresh = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      // Only respond to successful mutation updates.
      if (event?.type !== "updated" || event.action?.type !== "success") {
        return;
      }

      // Allow mutations to handle their own targeted invalidation.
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

/**
 * Wrapper for admin queries that require fresh data
 * when mounted or when the window regains focus.
 */
export const useAdminQuery = (options) => {
  return useQuery({
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    staleTime: 0,
    ...options,
  });
};
