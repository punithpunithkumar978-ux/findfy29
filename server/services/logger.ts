export type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

interface StructuredLogPayload {
  severity: LogSeverity;
  message: string;
  component: string;
  timestamp: string;
  [key: string]: unknown;
}

function isProductionRuntime(): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') {
    return false;
  }
  return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
}

function emit(severity: LogSeverity, component: string, message: string, meta?: Record<string, unknown>): void {
  if (isProductionRuntime()) {
    const payload: StructuredLogPayload = {
      severity,
      component,
      message,
      timestamp: new Date().toISOString(),
      ...(meta || {}),
    };
    const serialized = JSON.stringify(payload);
    if (severity === 'ERROR') {
      console.error(serialized);
    } else {
      console.log(serialized);
    }
    return;
  }

  // Human-readable single-line logging in dev/test while preserving exact warning text for test assertions
  if (severity === 'ERROR') {
    console.error(message, ...(meta ? [meta] : []));
  } else if (severity === 'WARNING') {
    console.warn(message, ...(meta ? [meta] : []));
  } else if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
    console.info(message, ...(meta ? [meta] : []));
  }
}

export const logger = {
  info: (component: string, message: string, meta?: Record<string, unknown>) =>
    emit('INFO', component, message, meta),
  warn: (component: string, message: string, meta?: Record<string, unknown>) =>
    emit('WARNING', component, message, meta),
  error: (component: string, message: string, meta?: Record<string, unknown>) =>
    emit('ERROR', component, message, meta),
};
