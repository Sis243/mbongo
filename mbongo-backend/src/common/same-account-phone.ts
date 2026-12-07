// Existing administration accounts may store local RDC numbers while clients
// use +243. Compare those known formats without treating visual separators as identity.
export function sameAccountPhone(left: string | null | undefined, right: string | null | undefined) {
  const canonical = (value: string | null | undefined) => {
    let digits = (value ?? '').replace(/\D/g, '');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (/^0\d{9}$/.test(digits)) digits = `243${digits.slice(1)}`;
    return digits;
  };
  const a = canonical(left); const b = canonical(right);
  return Boolean(a && b && a === b);
}
