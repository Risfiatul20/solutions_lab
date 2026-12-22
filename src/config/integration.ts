/* ------------------------------------------------------------------ */
/*  Hardware integration configuration (offline-safe default: demo)    */
/* ------------------------------------------------------------------ */

export type DataMode = 'demo' | 'rest' | 'mqtt';

function envText(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

const rawMode = envText(import.meta.env.VITE_DATA_MODE).toLowerCase();
export const DATA_MODE: DataMode = rawMode === 'rest' || rawMode === 'mqtt' ? rawMode : 'demo';

export const INTEGRATION_CONFIG = {
  dataMode: DATA_MODE,
  apiBaseUrl: (envText(import.meta.env.VITE_API_BASE_URL) || 'http://localhost:8000/api/v1').replace(/\/+$/, ''),
  apiKey: envText(import.meta.env.VITE_API_KEY),
  mqttWsUrl: envText(import.meta.env.VITE_MQTT_WS_URL) || 'ws://localhost:9001/mqtt',
  mqttUsername: envText(import.meta.env.VITE_MQTT_USERNAME),
  mqttPassword: envText(import.meta.env.VITE_MQTT_PASSWORD),
  mqttTopicPrefix: (envText(import.meta.env.VITE_MQTT_TOPIC_PREFIX) || 'halcom/mining').replace(/\/+$/, ''),
  requestTimeoutMs: 4500,
  healthTimeoutMs: 2800,
} as const;

/** REST paths relative to VITE_API_BASE_URL (default suffix /api/v1). */
export const REST_PATHS = {
  health: '/health',
  summary: '/dashboard/summary',
  uc1: '/uc1/fatigue-checks',
  uc2: '/uc2/tailgate-events',
  uc3: '/uc3/truck-pairing',
  uc4: '/uc4/stockpile-scans',
} as const;

/** Publish topic suffix per use case (prefixed by VITE_MQTT_TOPIC_PREFIX). */
export const MQTT_PUBLISH_SUFFIX = {
  UC1: 'uc1/fatigue',
  UC2: 'uc2/tailgate',
  UC3: 'uc3/pairing',
  UC4: 'uc4/stockpile',
} as const;

export const MQTT_SUBSCRIPTIONS = [
  `${INTEGRATION_CONFIG.mqttTopicPrefix}/+/telemetry`,
  `${INTEGRATION_CONFIG.mqttTopicPrefix}/uc2/tailgate/alert`,
  `${INTEGRATION_CONFIG.mqttTopicPrefix}/uc3/pairing/status`,
] as const;

export const REST_ENDPOINTS_DOC = [
  { method: 'GET', path: '/api/v1/health', note: 'Health check' },
  { method: 'GET', path: '/api/v1/dashboard/summary', note: 'Ringkasan dashboard' },
  { method: 'POST', path: '/api/v1/uc1/fatigue-checks', note: 'UC 1A / 1B' },
  { method: 'POST', path: '/api/v1/uc2/tailgate-events', note: 'UC 2A / 2B' },
  { method: 'POST', path: '/api/v1/uc3/truck-pairing', note: 'UC 3A / 3B' },
  { method: 'POST', path: '/api/v1/uc4/stockpile-scans', note: 'UC 4A / 4B' },
] as const;
