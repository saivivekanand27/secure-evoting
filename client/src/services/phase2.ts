import api, { type ApiSuccessResponse } from './api';

export type EffectiveStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'CLOSED';
export interface Election { id: string; title: string; description?: string; status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'; startTime: string; endTime: string; effectiveStatus: EffectiveStatus; candidateCount: number; eligibleVoterCount: number; resultsPublished?: boolean }
export interface Candidate { id: string; electionId: string; name: string; party?: string; position?: string; bio?: string; photoKey?: string; displayOrder: number }
export interface Voter { id: string; fullName: string; voterId: string; email: string; status: 'ACTIVE' | 'SUSPENDED'; createdAt: string; faceEnrolled?: boolean; blockedUntil?: string | null; credentialIssued?: boolean }
export interface Pagination { page: number; pageSize: number; total: number; totalPages: number }

async function get<T>(url: string, params?: Record<string, unknown>) {
  const response = await api.get<ApiSuccessResponse<T>>(url, { params });
  return response.data.data;
}

export const phase2Api = {
  elections: {
    list: (params: Record<string, unknown>) => get<{ items: Election[]; pagination: Pagination }>('/api/admin/elections', params),
    create: (body: Record<string, unknown>) => api.post('/api/admin/elections', body).then((r) => r.data.data as Election),
    get: (id: string) => get<Election>(`/api/admin/elections/${id}`),
    update: (id: string, body: Record<string, unknown>) => api.patch(`/api/admin/elections/${id}`, body).then((r) => r.data.data as Election),
    remove: (id: string) => api.delete(`/api/admin/elections/${id}`).then((r) => r.data.data),
    transition: (id: string, action: 'publish' | 'unpublish' | 'open-now' | 'close') => api.post(`/api/admin/elections/${id}/${action}`).then((r) => r.data.data as Election),
  },
  candidates: {
    list: (id: string) => get<Candidate[]>(`/api/admin/elections/${id}/candidates`),
    create: (id: string, body: Record<string, unknown>) => api.post(`/api/admin/elections/${id}/candidates`, body).then((r) => r.data.data as Candidate),
    update: (id: string, candidateId: string, body: Record<string, unknown>) => api.patch(`/api/admin/elections/${id}/candidates/${candidateId}`, body).then((r) => r.data.data as Candidate),
    remove: (id: string, candidateId: string) => api.delete(`/api/admin/elections/${id}/candidates/${candidateId}`).then((r) => r.data.data),
    reorder: (id: string, orderedIds: string[]) => api.put(`/api/admin/elections/${id}/candidates/order`, { orderedIds }).then((r) => r.data.data),
    uploadPhoto: (id: string, candidateId: string, file: File) => {
      const body = new FormData();
      body.append('photo', file);
      return api.put(`/api/admin/elections/${id}/candidates/${candidateId}/photo`, body, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data.data as Candidate);
    },
  },
  eligibility: {
    list: (id: string, params: Record<string, unknown>) => get<{ items: Voter[]; pagination: Pagination }>(`/api/admin/elections/${id}/eligible-voters`, params),
    add: (id: string, voterIds: string[]) => api.post(`/api/admin/elections/${id}/eligible-voters`, { voterIds }).then((r) => r.data.data as { added: number; skipped: number; invalid: number }),
    addAll: (id: string) => api.post(`/api/admin/elections/${id}/eligible-voters/add-all-active`).then((r) => r.data.data as { added: number; skipped: number; invalid: number }),
    remove: (id: string, voterId: string) => api.delete(`/api/admin/elections/${id}/eligible-voters/${voterId}`).then((r) => r.data.data),
  },
  voters: {
    list: (params: Record<string, unknown>) => get<{ items: Voter[]; pagination: Pagination }>('/api/admin/voters', params),
    setStatus: (id: string, status: 'ACTIVE' | 'SUSPENDED') => api.patch(`/api/admin/voters/${id}/status`, { status }).then((r) => r.data.data as Voter),
  },
  audit: (params: Record<string, unknown>) => get<{ items: Array<{ id: string; action: string; entityType: string; entityId?: string; electionId?: string; metadata?: unknown; createdAt: string; admin: { fullName: string } }>; pagination: Pagination }>('/api/admin/audit-logs', params),
  voterElections: {
    list: () => get<Election[]>('/api/voter/elections'),
    get: (id: string) => get<Election & { candidates: Candidate[]; resultsPublished: boolean }>(`/api/voter/elections/${id}`),
  },
};
