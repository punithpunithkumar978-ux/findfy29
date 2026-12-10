let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  details?: Array<{ path: string; message: string }>;

  constructor(status: number, message: string, details?: Array<{ path: string; message: string }>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { error: text || 'Unexpected response format' };
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof parsed.error === 'string' ? parsed.error : `Request failed (${response.status})`,
      Array.isArray(parsed.details)
        ? (parsed.details as Array<{ path: string; message: string }>)
        : undefined
    );
  }

  return parsed as T;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as base64'));
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export async function fetchAuthenticatedBlobUrl(apiUrl: string): Promise<string> {
  const headers = new Headers();
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const response = await fetch(apiUrl, { headers });
  if (!response.ok) {
    throw new Error(`Unable to fetch protected attachment (${response.status})`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export interface RoomSseEvent {
  type: string;
  roomId: string;
  payload: unknown;
  timestamp: string;
}

export function subscribeRoomStream(
  roomId: string,
  onEvent: (evt: RoomSseEvent) => void,
  onError?: (err: unknown) => void
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    try {
      const headers = new Headers({ Accept: 'text/event-stream' });
      if (inMemoryToken) {
        headers.set('Authorization', `Bearer ${inMemoryToken}`);
      }
      const res = await fetch(`/api/recovery-rooms/${encodeURIComponent(roomId)}/stream`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`Stream connection failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');

          const lines = frame.split('\n');
          const dataLines = lines
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as RoomSseEvent;
              onEvent(parsed);
            } catch {
              // Ignore non-JSON frame
            }
          }
        }
      }
    } catch (err) {
      if (!stopped && !controller.signal.aborted) {
        onError?.(err);
      }
    }
  };

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}

