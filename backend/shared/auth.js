export class AuthorizationError extends Error {}

export function readVerifiedIdentity(event, expectedClientId) {
  const claims = event?.requestContext?.authorizer?.claims;
  if (!claims || claims.token_use !== "id" || claims.aud !== expectedClientId || !claims.sub) {
    throw new AuthorizationError("A valid ID token is required.");
  }
  const value = claims["cognito:groups"];
  const groups = Array.isArray(value) ? value : typeof value === "string" ? value.split(",").map((item) => item.trim()).filter(Boolean) : [];
  return { sub: claims.sub, groups };
}

export function requireAdmin(identity) {
  if (!identity.groups.includes("Admins")) throw new AuthorizationError("Admin membership is required.");
  return identity;
}

export function requireMemberOrAdmin(identity) {
  if (!identity.groups.includes("Admins") && !identity.groups.includes("Members")) {
    throw new AuthorizationError("Member or Admin membership is required.");
  }
  return identity;
}
