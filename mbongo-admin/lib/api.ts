export const API_URL = '/api/proxy';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorMessage(value: unknown, fallback: string): string {
  if (Array.isArray(value)) return value.filter(item => typeof item === 'string').join(' ') || fallback;
  return typeof value === 'string' && value ? value : fallback;
}

export async function apiGet(path: string) {

  const res = await fetch(`${API_URL}${path}`, {
    headers: {
    },
  });

  const json = await res.json();

  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(json.message, 'Erreur API'));
  }

  return json;
}

export async function adminLogin(phone: string, pin = '', totpCode = '') {
  const res = await fetch(`${API_URL}/admin-auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ phone, pin, ...(totpCode ? { totpCode } : {}) }),
  });

  const json = await res.json();
 
  if (!res.ok) {
    throw new Error(json.message || 'Connexion impossible');
  }

  return json;
}

export async function adminMe() {
  return apiGet('/admin-auth/me');
}

export async function adminForgotPin(phone: string) {
  const res = await fetch(`${API_URL}/admin-auth/forgot-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || 'Erreur serveur');
  return json;
}

export async function adminResetPin(token: string, newPin: string) {
  const res = await fetch(`${API_URL}/admin-auth/reset-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPin }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || 'Erreur serveur');
  return json;
}

export async function apiPost(path: string, body?: unknown) {

  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
  
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body ?? {}),
  });

  const json = await res.json();

  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(json.message, 'Erreur API'));
  }

  return json;
}

export async function apiPatch(path: string, body?: unknown) {


  const res = await fetch(`${API_URL}${path}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body ?? {}),
  });

  const json = await res.json();

  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(json.message, 'Erreur API'));
  }

  return json;
}

export async function apiPut(path: string, body?: unknown) {

  const res = await fetch(`${API_URL}${path}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body ?? {}),
  });

  const json = await res.json();

  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(json.message, 'Erreur API'));
  }

  return json;
}

export async function apiDelete(path: string) {

  const res = await fetch(`${API_URL}${path}`, {
    method: 'DELETE',
    headers: {
    },
  });

  const json = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error((json as { message?: string }).message || 'Erreur API');
  }

  return json;
}

export async function adminLogout() {
  try { await apiPost('/admin-auth/logout'); }
  catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
  localStorage.removeItem('mbongo_admin_token');
  localStorage.removeItem('mbongo_admin_profile');
}
