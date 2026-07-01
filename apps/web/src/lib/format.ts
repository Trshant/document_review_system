export function fmtDate(unixSec: number | string): string {
  const t = typeof unixSec === "string" ? new Date(unixSec).getTime() / 1000 : unixSec;
  return new Date(t * 1000).toLocaleString();
}
