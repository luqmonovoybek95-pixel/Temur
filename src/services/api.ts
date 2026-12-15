export interface ApiError extends Error {
  status?: number;
  isNetworkError?: boolean;
}

function emitNetworkStatus(online: boolean, message?: string) {
  window.dispatchEvent(
    new CustomEvent('syt-network-status', {
      detail: { online, message },
    })
  );
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    emitNetworkStatus(false, 'Internet aloqasi uzilgan. Iltimos, ulanishni tekshiring.');
    const err = new Error('Internet aloqasi uzilgan. Server bilan bog‘lanib bo‘lmadi.') as ApiError;
    err.isNetworkError = true;
    throw err;
  }

  emitNetworkStatus(true);

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !url.includes('/api/auth/')) {
      window.dispatchEvent(new CustomEvent('syt-auth-expired'));
    }
    const errMsg =
      (typeof parsed.error === 'string' && parsed.error) ||
      `Server xatoligi (${response.status})`;
    const err = new Error(errMsg) as ApiError;
    err.status = response.status;
    throw err;
  }

  return parsed as T;
}
