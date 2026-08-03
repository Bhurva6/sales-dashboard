/**
 * State names, and how to compare them.
 *
 * The ERP returns states upper-cased and space-separated ("TAMIL NADU",
 * "GUJARAT"). The sign-up form used to offer title-cased names, so a
 * straight `allowedStates.includes(row.state)` never matched and a restricted
 * user saw nothing at all. Everything that compares a state now goes through
 * normalizeState so the stored value and the ERP value meet in the middle.
 *
 * Safe to import from client components -- no secrets, no server-only deps.
 */

/** Canonical spelling, matching what the ERP sends back. */
export const INDIAN_STATES = [
  'ANDAMAN AND NICOBAR ISLANDS',
  'ANDHRA PRADESH',
  'ARUNACHAL PRADESH',
  'ASSAM',
  'BIHAR',
  'CHANDIGARH',
  'CHHATTISGARH',
  'DELHI',
  'GOA',
  'GUJARAT',
  'HARYANA',
  'HIMACHAL PRADESH',
  'JAMMU AND KASHMIR',
  'JHARKHAND',
  'KARNATAKA',
  'KERALA',
  'LADAKH',
  'LAKSHADWEEP',
  'MADHYA PRADESH',
  'MAHARASHTRA',
  'MANIPUR',
  'MEGHALAYA',
  'MIZORAM',
  'NAGALAND',
  'ODISHA',
  'PUDUCHERRY',
  'PUNJAB',
  'RAJASTHAN',
  'SIKKIM',
  'TAMIL NADU',
  'TELANGANA',
  'TRIPURA',
  'UTTAR PRADESH',
  'UTTARAKHAND',
  'WEST BENGAL',
] as const;

/**
 * Comparison form: upper-case, trimmed, runs of whitespace collapsed.
 *
 * Existing accounts may hold title-cased states from before this was
 * introduced, so normalize on read rather than migrating the stored rows.
 */
export function normalizeState(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/** "TAMIL NADU" -> "Tamil Nadu", for labels only. Never for comparison. */
export function toDisplayState(value: string): string {
  return normalizeState(value)
    .toLowerCase()
    .replace(/(^|\s)(\w)/g, (_, space, letter) => space + letter.toUpperCase());
}

/**
 * An empty allow-list means unrestricted, so callers must decide who is
 * entitled to that before calling.
 *
 * Admins are stored with `allowedStates: []`, and that is the only way to
 * express "all states". An empty list on a non-admin means the grant is
 * missing, not unlimited -- see isUnrestricted, which the data API uses to
 * refuse those rather than serving them everything.
 */
export function buildStateFilter(allowedStates: string[] | undefined | null) {
  if (!allowedStates || allowedStates.length === 0) return null;

  const allowed = new Set(allowedStates.map(normalizeState));
  allowed.delete('');
  if (allowed.size === 0) return null;

  return allowed;
}

/**
 * Whether this session is entitled to unfiltered data.
 *
 * Only admins are. A non-admin with an empty grant has no states, not every
 * state: the row could have been written before grants existed, or its values
 * could all have normalized away. Treating that as "unrestricted" hands out the
 * whole country, so it fails closed instead.
 */
export function isUnrestricted(
  role: string | undefined,
  allowedStates: string[] | undefined | null,
): boolean {
  return role === 'admin' && buildStateFilter(allowedStates) === null;
}

/** True when `state` falls inside the allow-list (or there is no list). */
export function isStateAllowed(
  state: unknown,
  allowedStates: string[] | undefined | null,
): boolean {
  const filter = buildStateFilter(allowedStates);
  if (!filter) return true;
  return filter.has(normalizeState(state));
}
