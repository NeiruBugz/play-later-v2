import { useQuery } from "@tanstack/react-query";

import { DEFAULT_EVENING_MINUTES } from "@/shared/lib/evenings";

import { currentUserQueryOptions } from "../api/current-user-query";

export function useEveningMinutes(): number {
  const { data } = useQuery(currentUserQueryOptions);
  return data?.eveningMinutes ?? DEFAULT_EVENING_MINUTES;
}
