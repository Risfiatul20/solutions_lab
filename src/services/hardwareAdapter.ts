import {
  INTEGRATION_CONFIG,
  MQTT_PUBLISH_SUFFIX,
  MQTT_SUBSCRIPTIONS,
  REST_PATHS,
  type DataMode,
} from '@/config/integration';

/* ------------------------------------------------------------------ */
/*  Standard payload envelope (Solution_Lab_Halcom)                    */
/* ------------------------------------------------------------------ */

export type HardwareModule = 'UC1' | 'UC2' | 'UC3' | 'UC4';
export type HardwareVariant = '1A' | '1B' | '2A' | '2B' | '3A' | '3B' | '4A' | '4B';

export interface HardwarePayload {
  /** Unique id — anti-duplication across retries / auto-sync. */
  eventId: string;
  module: HardwareModule;
  variant: HardwareVariant;
  /** ISO 8601 */
  timestamp: string;
  /** true when re-sent from the local Store-and-Forward buffer. */
  isOfflineSynced: boolean;
  data: Record<string, unknown>;
}

export interface HardwareDataAdapter {
  readonly mode: DataMode;
  /** Sends one envelope. Never throws; false means caller should queue it. */
  send(payload: HardwarePayload): Promise<boolean>;
  /** Lightweight reachability check (no console noise). */
  healthCheck(): Promise<boolean>;
  dispose?(): void;
}

const REST_PATH_BY_MODULE: Record<HardwareModule, string> = {
  UC1: REST_PATHS.uc1,
  UC2: REST_PATHS.uc2,
  UC3: REST_PATHS.uc3,
  UC4: REST_PATHS.uc4,
};

function apiUrl(path: string): string {
  return `${INTEGRATION_CONFIG.apiBaseUrl}${path}`;
}

/* ------------------------------------------------------------------ */
/*  LocalDemoAdapter — zero network, default offline-safe mode         */
/* ------------------------------------------------------------------ */

export class LocalDemoAdapter implements HardwareDataAdapter {
  readonly mode = 'demo' as const;

  async send(): Promise<boolean> {
    return true;
  }

  async healthCheck(): Promise<boolean> {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/*  RestApiAdapter — fetch + timeout + optional Bearer auth            */
/* ------------------------------------------------------------------ */

export class RestApiAdapter implements HardwareDataAdapter {
  readonly mode = 'rest' as const;

  private async request(path: string, init: RequestInit, timeoutMs: number): Promise<boolean> {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (INTEGRATION_CONFIG.apiKey) headers.Authorization = `Bearer ${INTEGRATION_CONFIG.apiKey}`;
      const response = await fetch(apiUrl(path), {
        ...init,
        headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
        signal: controller.signal,
      });
      return response.ok;
    } catch {
      // Offline / timeout / CORS: handled gracefully by Store-and-Forward queue.
      return false;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  send(payload: HardwarePayload): Promise<boolean> {
    return this.request(
      REST_PATH_BY_MODULE[payload.module],
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      INTEGRATION_CONFIG.requestTimeoutMs,
    );
  }

  healthCheck(): Promise<boolean> {
    return this.request(REST_PATHS.health, { method: 'GET' }, INTEGRATION_CONFIG.healthTimeoutMs);
  }
}

/* ------------------------------------------------------------------ */
/*  MqttAdapter — lazy dynamic import('mqtt') only in mqtt mode        */
/* ------------------------------------------------------------------ */

export type MqttConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export class MqttAdapter implements HardwareDataAdapter {
  readonly mode = 'mqtt' as const;
  onStatusChange?: (status: MqttConnectionStatus) => void;

  private client: import('mqtt').MqttClient | null = null;
  private status: MqttConnectionStatus = 'offline';
  private importFailed = false;

  private setStatus(status: MqttConnectionStatus) {
    if (this.status === status) return;
    this.status = status;
    this.onStatusChange?.(status);
  }

  private async ensureClient(): Promise<boolean> {
    if (this.client) return this.client.connected;
    if (this.importFailed) return false;

    this.setStatus('connecting');
    try {
      const mqtt = await import('mqtt');
      const client = mqtt.connect(INTEGRATION_CONFIG.mqttWsUrl, {
        username: INTEGRATION_CONFIG.mqttUsername || undefined,
        password: INTEGRATION_CONFIG.mqttPassword || undefined,
        clientId: `halcom-dashboard-${Math.random().toString(16).slice(2, 10)}`,
        reconnectPeriod: 3000,
        connectTimeout: 4000,
        clean: true,
      });
      this.client = client;

      client.on('connect', () => {
        this.setStatus('connected');
        for (const topic of MQTT_SUBSCRIPTIONS) {
          client.subscribe(topic, { qos: 1 }, () => undefined);
        }
      });
      client.on('reconnect', () => this.setStatus('reconnecting'));
      client.on('offline', () => this.setStatus('offline'));
      client.on('close', () => {
        if (!client.connected) this.setStatus('offline');
      });
      client.on('error', () => this.setStatus('offline'));

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(ok || client.connected);
        };
        const timer = globalThis.setTimeout(() => finish(client.connected), 2600);
        client.once('connect', () => finish(true));
        client.once('error', () => finish(false));
      });
    } catch {
      this.importFailed = true;
      this.setStatus('offline');
      return false;
    }
  }

  async send(payload: HardwarePayload): Promise<boolean> {
    const ready = await this.ensureClient();
    if (!ready || !this.client?.connected) return false;
    const topic = `${INTEGRATION_CONFIG.mqttTopicPrefix}/${MQTT_PUBLISH_SUFFIX[payload.module]}`;
    return await new Promise<boolean>((resolve) => {
      try {
        this.client!.publish(topic, JSON.stringify(payload), { qos: 1 }, (error) => resolve(!error));
      } catch {
        resolve(false);
      }
    });
  }

  async healthCheck(): Promise<boolean> {
    return this.ensureClient();
  }

  dispose(): void {
    try {
      this.client?.end(true);
    } catch {
      /* noop */
    }
    this.client = null;
    this.setStatus('offline');
  }
}

export function createHardwareAdapter(mode: DataMode): HardwareDataAdapter {
  if (mode === 'rest') return new RestApiAdapter();
  if (mode === 'mqtt') return new MqttAdapter();
  return new LocalDemoAdapter();
}
