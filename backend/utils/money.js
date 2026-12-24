export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function roundQty(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round((num + Number.EPSILON) * 1000) / 1000;
}

export function sumAmounts(values = []) {
  return roundMoney(values.reduce((acc, v) => acc + Number(v || 0), 0));
}
