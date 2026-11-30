import crypto from "node:crypto";
import { getConsistentMachineId } from "@/shared/utils/machineId";

export const CLI_TOKEN_SALT = "9r-cli-auth";

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

export function getCliTokenFromRequest(request, clientRawRequest = null) {
  return (
    request?.headers?.get?.("x-9r-cli-token") ||
    clientRawRequest?.headers?.["x-9r-cli-token"] ||
    null
  );
}

export async function hasValidInternalCliToken(request, clientRawRequest = null) {
  const token = getCliTokenFromRequest(request, clientRawRequest);
  if (!token || typeof token !== "string") return false;
  const expectedToken = await getConsistentMachineId(CLI_TOKEN_SALT);
  return timingSafeEqualStr(token, expectedToken);
}
