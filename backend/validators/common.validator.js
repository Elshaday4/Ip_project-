export function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function isValidEmail(val) {
  if (val === null || val === undefined || val === '') return true;
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

export function isPositiveNumber(val) {
  const num = Number(val);
  return val !== '' && val !== null && val !== undefined && Number.isFinite(num) && num > 0;
}

export function isNonNegativeNumber(val) {
  const num = Number(val);
  return val !== '' && val !== null && val !== undefined && Number.isFinite(num) && num >= 0;
}

export function isPositiveInt(val) {
  const num = Number(val);
  return Number.isInteger(num) && num > 0;
}

export function isValidDateString(val) {
  if (val === null || val === undefined || val === '') return true;
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false;
  const d = new Date(`${val.trim()}T00:00:00Z`);
  return !Number.isNaN(d.getTime());
}

export function pushError(errors, field, message) {
  errors.push({ field, message });
}
