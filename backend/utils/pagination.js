export function parsePagination(query = {}, defaults = { page: 1, limit: 20, maxLimit: 100 }) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : defaults.page;
  let limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : defaults.limit;
  if (limit > defaults.maxLimit) {
    limit = defaults.maxLimit;
  }
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

export function parseSort(query = {}, allowedFields = [], defaultField = 'created_at', defaultOrder = 'DESC') {
  const field = allowedFields.includes(query.sortBy) ? query.sortBy : defaultField;
  const order = String(query.sortOrder || defaultOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  return { field, order };
}
