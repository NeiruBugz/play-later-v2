export function recapHandle({
  username,
  generatedHandle,
}: {
  username: string | null;
  generatedHandle: string;
}): string {
  return username ?? generatedHandle;
}
