const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const TOKEN_STORAGE_KEY = 'nirvachan_ops_token';
export const OFFLINE_QUEUE_STORAGE_KEY = 'nirvachan_ops_offline_queue';

export const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export class ApiError extends Error {
  constructor(status, detail, code = 'API_ERROR', extra = {}) {
    super(detail || `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = code;
    this.extra = extra;
  }
}

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || sessionStorage.getItem(TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let unauthorizedHandler = null;
export function setOnUnauthorized(handler) {
  unauthorizedHandler = handler;
}

export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuth = false,
    rawResponse = false,
  } = options;

  const finalHeaders = { ...headers };
  const token = !skipAuth ? getAuthToken() : null;
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  let finalBody = body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
    finalHeaders['Content-Type'] = 'application/json';
    finalBody = JSON.stringify(body);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE}/api/v1${normalizedPath}`;
  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: finalBody,
  });

  if (response.status === 401 && !skipAuth) {
    setAuthToken(null);
    if (typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    let code = 'API_ERROR';
    let extra = {};
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      } else if (data?.detail && typeof data.detail === 'object') {
        detail = data.detail.detail || detail;
        code = data.detail.code || code;
        extra = data.detail;
      }
      if (data?.code) code = data.code;
      if (data && typeof data === 'object') extra = { ...extra, ...data };
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, detail, code, extra);
  }

  if (rawResponse) {
    return response;
  }

  if (response.status === 204) return null;
  return response.json();
}

export const apiClient = {
  get: (path, opts) => apiRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: 'PATCH', body }),
  del: (path, opts) => apiRequest(path, { ...opts, method: 'DELETE' }),
};
