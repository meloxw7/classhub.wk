import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const baseURL = window.location.hostname === 'classhub-wk.vercel.app'
  ? '/api'
  : import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export const apiBaseURL = baseURL;

export const api = axios.create({ baseURL, withCredentials: true });

export function fileUrl(path: string) {
  const base = baseURL.replace(/\/api\/?$/, '');
  return `${base}/api/files/${String(path).replace(/\\/g, '/')}`;
}

let csrfRequest: Promise<string> | null = null;
let csrfToken: { value: string; fetchedAt: number } | undefined;

export function getCsrfToken(maxAgeMs = 23 * 60 * 60 * 1000): Promise<string> {
  if (csrfToken && Date.now() - csrfToken.fetchedAt < maxAgeMs) return Promise.resolve(csrfToken.value);
  csrfRequest ??= axios
    .get<{ token: string }>(`${baseURL}/auth/csrf`, { withCredentials: true, timeout: 40000 })
    .then(({ data }) => {
      if (typeof data?.token !== 'string' || !data.token) {
        throw new Error('A API ainda não está pronta.');
      }
      csrfToken = { value: data.token, fetchedAt: Date.now() };
      return data.token;
    })
    .finally(() => {
      csrfRequest = null;
    });
  return csrfRequest;
}

export async function prepareLogin(): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await getCsrfToken(60000);
      return;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (attempt === 2 || (status !== undefined && status < 500 && status !== 408)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

api.interceptors.request.use(async (config) => {
  if (!['get', 'head', 'options'].includes(config.method ?? 'get')) {
    config.headers.set('X-CSRF-Token', await getCsrfToken());
  }
  return config;
});

let refreshing: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  try {
    await axios.post(`${baseURL}/auth/refresh`, {}, {
      withCredentials: true,
      headers: { 'X-CSRF-Token': await getCsrfToken() },
    });
    return true;
  } catch {
    return false;
  }
}

export function refreshSession(): Promise<boolean> {
  refreshing = refreshing || tryRefresh();
  return refreshing.then((ok) => {
    refreshing = null;
    return ok;
  });
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const r = await api.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(r.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export { downloadFile as downloadCsv };

type RetriableConfig = InternalAxiosRequestConfig & { retried?: boolean };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    if (error.response?.status === 401 && config && !config.retried &&
        !['/auth/login', '/auth/register'].includes(config.url ?? '')) {
      config.retried = true;
      const ok = await refreshSession();
      if (ok) {
        return api.request(config);
      }
      localStorage.removeItem('classhub_user');
      if (!window.location.pathname.startsWith('/login')) {
        const { pathname, search, hash } = window.location;
        const params = new URLSearchParams({ expired: '1', from: pathname + search + hash });
        window.location.assign('/login?' + params);
      }
    }
    return Promise.reject(error);
  }
);

export async function getRealtimeConnection(): Promise<{ url: string; protocols: string[] }> {
  const { data } = await api.get<{ ticket: string }>('/realtime/ticket');
  const backend = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
  const url = backend.replace(/^http/, 'ws').replace(/\/api\/?$/, '');
  return { url, protocols: ['classhub', data.ticket] };
}
