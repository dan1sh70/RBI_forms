// Shared list paging: page and limit from the query string, kept in a safe range.
export const MAX_PAGE_SIZE = 500;

export const paging = (query = {}, defaultLimit = 10) => {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), MAX_PAGE_SIZE);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  return { page, limit, skip: (page - 1) * limit };
};

export const pageMeta = (total, { page, limit }) => ({ total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
