const APPROVED_DOMAINS = new Set(["amalitech.com", "amalitechtraining.org"]);

export function isApprovedEmail(email) {
  if (typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at !== normalized.indexOf("@") || at === normalized.length - 1) return false;
  return APPROVED_DOMAINS.has(normalized.slice(at + 1));
}

export async function handler(event) {
  if (!isApprovedEmail(event?.request?.userAttributes?.email)) {
    throw new Error("Sign-up is restricted to approved organizational email domains.");
  }
  // Intentionally do not auto-confirm or auto-verify.
  return event;
}
