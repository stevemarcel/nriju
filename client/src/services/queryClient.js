import { QueryClient } from "@tanstack/react-query";

// * Shared query caching and retry defaults.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,

      retry: (failureCount, error) => {
        const status = error?.response?.status;

        // ! Do not retry client errors, including rate limits.
        if (status >= 400 && status < 500) {
          return false;
        }

        // Retry network failures and server errors once.
        return failureCount < 1;
      },

      retryDelay: 1000,
      refetchOnWindowFocus: false,
    },

    mutations: {
      retry: 0,
    },
  },
});
