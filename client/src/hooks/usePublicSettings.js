import { useQuery } from "@tanstack/react-query";
import api from "../services/api";

// ? Share public delivery and business settings through the query cache.
export const usePublicSettings = () => {
  return useQuery({
    queryKey: ["settings", "public"],
    queryFn: async () => {
      const res = await api.get("/settings/public");
      return res.data.data || {};
    },
  });
};

export default usePublicSettings;
