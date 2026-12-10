import axios from 'axios';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

const SKIP_401_REDIRECT = ['/api/auth/me', '/api/auth/voter/login', '/api/auth/admin/login'];

const api = axios.create({
  baseURL: '',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const shouldSkip = SKIP_401_REDIRECT.some((path) => requestUrl.includes(path));

      if (!shouldSkip) {
        window.location.href = '/';
      }
    }
    return Promise.reject(error);
  },
);

export default api;
