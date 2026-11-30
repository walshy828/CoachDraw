import type { Recording } from '../../../shared/recording';
import type { Drill, DrillDoc, DrillMeta, Practice, SharedPractice } from '../../../shared/types';

export interface User {
  id: number;
  email: string;
  name: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export type DrillPayload = DrillMeta & { doc: DrillDoc };

export const api = {
  me: () => req<User>('GET', '/api/auth/me'),
  login: (email: string, password: string) => req<User>('POST', '/api/auth/login', { email, password }),
  register: (name: string, email: string, password: string) => req<User>('POST', '/api/auth/register', { name, email, password }),
  logout: () => req<{ ok: true }>('POST', '/api/auth/logout'),
  listDrills: () => req<Drill[]>('GET', '/api/drills'),
  getDrill: (id: number) => req<Drill>('GET', `/api/drills/${id}`),
  createDrill: (d: DrillPayload) => req<Drill>('POST', '/api/drills', d),
  updateDrill: (id: number, d: DrillPayload) => req<Drill>('PUT', `/api/drills/${id}`, d),
  deleteDrill: (id: number) => req<{ ok: true }>('DELETE', `/api/drills/${id}`),
  duplicateDrill: (id: number) => req<Drill>('POST', `/api/drills/${id}/duplicate`),
  share: (id: number) => req<{ shareToken: string }>('POST', `/api/drills/${id}/share`),
  unshare: (id: number) => req<{ shareToken: null }>('DELETE', `/api/drills/${id}/share`),
  addSamples: () => req<Drill[]>('POST', '/api/drills/samples'),
  shared: (token: string) => req<Drill>('GET', `/api/shared/${encodeURIComponent(token)}`),
  listRecordings: (id: number) => req<Recording[]>('GET', `/api/drills/${id}/recordings`),
  sharedRecordings: (token: string) => req<Recording[]>('GET', `/api/shared/${encodeURIComponent(token)}/recordings`),
  saveRecording: (id: number, r: NewRecording) => req<Recording>('POST', `/api/drills/${id}/recordings`, r),
  deleteRecording: (id: number, rid: number) => req<{ ok: true }>('DELETE', `/api/drills/${id}/recordings/${rid}`),
  listPractices: () => req<Practice[]>('GET', '/api/practices'),
  getPractice: (id: number) => req<Practice>('GET', `/api/practices/${id}`),
  createPractice: (p: PracticePayload) => req<Practice>('POST', '/api/practices', p),
  updatePractice: (id: number, p: PracticePayload) => req<Practice>('PUT', `/api/practices/${id}`, p),
  deletePractice: (id: number) => req<{ ok: true }>('DELETE', `/api/practices/${id}`),
  sharePractice: (id: number) => req<{ shareToken: string }>('POST', `/api/practices/${id}/share`),
  unsharePractice: (id: number) => req<{ shareToken: null }>('DELETE', `/api/practices/${id}/share`),
  sharedPractice: (token: string) => req<SharedPractice>('GET', `/api/shared-practice/${encodeURIComponent(token)}`),
};

export type PracticePayload = Pick<Practice, 'title' | 'date' | 'startTime' | 'notes' | 'items'>;

/** Talk-throughs of a drill seen through a practice's team link. */
export const practiceTalk = (token: string, drillId: number): TalkSource => ({
  list: () => req<Recording[]>('GET', `/api/shared-practice/${encodeURIComponent(token)}/drills/${drillId}/recordings`),
  audioUrl: (rid) => `/api/shared-practice/${encodeURIComponent(token)}/drills/${drillId}/recordings/${rid}/audio`,
});

export interface NewRecording {
  title: string;
  duration: number;
  events: Recording['events'];
  /** Base64 audio, when a microphone was available. */
  audio?: string;
  mime?: string;
}

/** Where a viewer loads (and, for the owner, saves) a drill's talk-throughs. */
export interface TalkSource {
  list: () => Promise<Recording[]>;
  audioUrl: (rid: number) => string;
  save?: (r: NewRecording) => Promise<Recording>;
  remove?: (rid: number) => Promise<unknown>;
}

export const ownerTalk = (id: number): TalkSource => ({
  list: () => api.listRecordings(id),
  audioUrl: (rid) => `/api/drills/${id}/recordings/${rid}/audio`,
  save: (r) => api.saveRecording(id, r),
  remove: (rid) => api.deleteRecording(id, rid),
});

export const sharedTalk = (token: string): TalkSource => ({
  list: () => api.sharedRecordings(token),
  audioUrl: (rid) => `/api/shared/${encodeURIComponent(token)}/recordings/${rid}/audio`,
});
