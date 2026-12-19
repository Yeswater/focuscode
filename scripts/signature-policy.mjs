export function hasStableSigningIdentity(details) {
  const teamIdentifier = details.match(/^TeamIdentifier=(.+)$/m)?.[1]?.trim();
  return Boolean(
    teamIdentifier &&
      teamIdentifier !== "not set" &&
      !details.includes("Signature=adhoc") &&
      details.includes("Authority="),
  );
}
