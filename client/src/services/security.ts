import api, { type ApiSuccessResponse } from './api';

async function get<T>(url: string, params?: Record<string, unknown>) {
  const response = await api.get<ApiSuccessResponse<T>>(url, { params });
  return response.data.data;
}

export const securityApi = {
  events: (params: Record<string, unknown>) => get<{ items: Array<Record<string, unknown>>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>('/api/admin/security-events', params),
  blocks: (params: Record<string, unknown>) => get<{ items: Array<Record<string, unknown>>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>('/api/admin/security/blocks', params),
  assessments: (params: Record<string, unknown>) => get<{ items: Array<Record<string, unknown>>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>('/api/admin/risk-assessments', params),
  unblock: (voterId: string, note: string) => api.post(`/api/admin/voters/${voterId}/unblock`, { note }).then((response) => response.data.data),
};
