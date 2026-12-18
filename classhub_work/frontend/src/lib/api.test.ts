import axios, { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const adapter = (respond: (config: Parameters<AxiosAdapter>[0]) => { status: number; data: unknown }): AxiosAdapter =>
  async (config) => {
    const { status, data } = respond(config);
    const response = { status, data, statusText: String(status), headers: {}, config };
    if (status >= 400) throw new AxiosError('Request failed', AxiosError.ERR_BAD_RESPONSE, config, undefined, response);
    return response;
  };

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('fileUrl', () => {
  it('usa a rota de arquivos protegida e normaliza caminhos do Windows', async () => {
    const { fileUrl } = await import('./api');
    expect(fileUrl('uploads/material.pdf')).toBe('http://localhost:4000/api/files/uploads/material.pdf');
    expect(fileUrl('uploads\\avatar.png')).toBe('http://localhost:4000/api/files/uploads/avatar.png');
  });
});

describe('sessão da API', () => {
  it('envia cookies e o token CSRF no cadastro', async () => {
    const { api } = await import('./api');
    const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'csrf-signup' } });
    api.defaults.adapter = adapter((config) => {
      expect(config.withCredentials).toBe(true);
      expect(config.headers.get('X-CSRF-Token')).toBe('csrf-signup');
      return { status: 201, data: {} };
    });
    await api.post('/auth/register', {});
    expect(get).toHaveBeenCalledWith('http://localhost:4000/api/auth/csrf', { withCredentials: true, timeout: 40000 });
  });

  it('aguarda quando o servidor ainda está iniciando', async () => {
    vi.useFakeTimers();
    const { prepareLogin, api } = await import('./api');
    const get = vi.spyOn(axios, 'get')
      .mockResolvedValueOnce({ data: '<html>Iniciando...</html>' })
      .mockResolvedValueOnce({ data: { token: 'csrf-ready' } });
    const ready = prepareLogin();
    await vi.advanceTimersByTimeAsync(2000);
    await ready;
    api.defaults.adapter = adapter((config) => {
      expect(config.headers.get('X-CSRF-Token')).toBe('csrf-ready');
      return { status: 200, data: {} };
    });
    await api.post('/auth/login', {});
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('confere a disponibilidade novamente quando o token em cache fica antigo', async () => {
    vi.useFakeTimers();
    const { prepareLogin, getCsrfToken } = await import('./api');
    const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'csrf-ready' } });
    await getCsrfToken();
    await vi.advanceTimersByTimeAsync(60001);
    await prepareLogin();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('renova a sessão por cookie e repete uma requisição que recebeu 401', async () => {
    const { api } = await import('./api');
    localStorage.setItem('classhub_user', '{"id":"u1"}');
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'csrf-refresh' } });
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} });
    let calls = 0;
    api.defaults.adapter = adapter(() => ({
      status: ++calls === 1 ? 401 : 200,
      data: { ok: true },
    }));
    await expect(api.get('/subjects')).resolves.toMatchObject({ data: { ok: true } });
    expect(refresh).toHaveBeenCalledWith('http://localhost:4000/api/auth/refresh', {}, {
      withCredentials: true, headers: { 'X-CSRF-Token': 'csrf-refresh' },
    });
    expect(calls).toBe(2);
    expect(localStorage.getItem('classhub_user')).toBe('{"id":"u1"}');
  });

  it('limpa o perfil local se o servidor recusar a renovação', async () => {
    const { api } = await import('./api');
    localStorage.setItem('classhub_user', '{"id":"u1"}');
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'csrf-refresh' } });
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('Sessão expirada'));
    api.defaults.adapter = adapter(() => ({ status: 401, data: {} }));
    await expect(api.get('/subjects')).rejects.toMatchObject({ response: { status: 401 } });
    expect(localStorage.getItem('classhub_user')).toBeNull();
  });

  it('não tenta renovar a sessão quando o próprio login é recusado', async () => {
    const { api } = await import('./api');
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'csrf-login' } });
    const refresh = vi.spyOn(axios, 'post');
    api.defaults.adapter = adapter(() => ({ status: 401, data: {} }));
    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh).not.toHaveBeenCalled();
  });
});

