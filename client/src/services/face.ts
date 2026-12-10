import api, { type ApiSuccessResponse } from './api';

export interface FaceStatus {
  enrolled: boolean;
  enrolledAt: string | null;
  verification: { valid: boolean; expiresAt: string | null };
  lockedUntil: string | null;
  serviceAvailable: boolean;
}

export interface FaceChallenge { challengeId: string; expiresAt: string }

async function get<T>(url: string, params?: Record<string, unknown>) {
  const response = await api.get<ApiSuccessResponse<T>>(url, { params });
  return response.data.data;
}

export const faceApi = {
  status: () => get<FaceStatus>('/api/face/status'),
  challenge: (purpose: 'ENROLLMENT' | 'VERIFICATION') => api.post('/api/face/challenge', { purpose }).then((response) => response.data.data as FaceChallenge),
  register: (challengeId: string, consent: boolean, consentVersion: string, password: string | undefined, frames: Blob[]) => {
    const form = new FormData();
    form.set('challengeId', challengeId);
    form.set('consent', String(consent));
    form.set('consentVersion', consentVersion);
    if (password) form.set('password', password);
    frames.forEach((frame, index) => form.append('frames', frame, `frame-${index}.jpg`));
    return api.post('/api/face/register', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then((response) => response.data.data);
  },
  verify: (challengeId: string, frames: Blob[]) => {
    const form = new FormData();
    form.set('challengeId', challengeId);
    frames.forEach((frame, index) => form.append('frames', frame, `frame-${index}.jpg`));
    return api.post('/api/face/verify', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then((response) => response.data.data as { verified: boolean; expiresAt: string });
  },
  delete: (password: string) => api.delete('/api/face/profile', { data: { password } }).then((response) => response.data.data),
  adminAttempts: (params: Record<string, unknown>) => get<{ items: Array<{ id: string; kind: string; outcome: string; detail: string | null; createdAt: string; voter: { voterId: string; fullName: string }; matchedVoter: { voterId: string } | null }>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>('/api/admin/face/attempts', params),
  adminReset: (voterId: string) => api.delete(`/api/admin/voters/${voterId}/face-profile`).then((response) => response.data.data),
};
