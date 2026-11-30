export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const fail = (status, message) => { throw new ApiError(status, message); };

export function paginate(query) {
  const parse = (value, fallback, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d{0,4}$/.test(value) || Number(value) > max) {
      fail(400, 'Los parámetros de paginación son inválidos.');
    }
    return Number(value);
  };
  const page = parse(query.page, 1, 10000);
  const limit = parse(query.limit, 24, 100);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

export function pageResponse(data, total, { page, limit }) {
  return { data, page, limit, total, totalPages: Math.ceil(total / limit) };
}
