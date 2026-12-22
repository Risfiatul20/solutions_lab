import { useEffect, useRef, useState } from 'react';
import { Check, CloudUpload, Copy, Inbox, Radio, Server, Wifi, WifiOff } from 'lucide-react';

import { DATA_MODE, INTEGRATION_CONFIG, MQTT_PUBLISH_SUFFIX, MQTT_SUBSCRIPTIONS, REST_ENDPOINTS_DOC } from '@/config/integration';
import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { useDemoStore } from '@/store/useDemoStore';

function copyToClipboard(text: string): Promise<boolean> {
  const fallback = (): boolean => {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  };
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => fallback(),
    );
  }
  return Promise.resolve(fallback());
}

const BACKBONE = [
  {
    code: 'Opsi 1',
    title: 'Blank Spot',
    tech: 'LoRa + Panel Surya',
    note: 'Telemetri ringan area tanpa listrik & sinyal seluler.',
  },
  {
    code: 'Opsi 2',
    title: 'Eksisting Klien',
    tech: 'Wi-Fi / LTE',
    note: 'Memanfaatkan jaringan yang sudah tersedia di site.',
  },
] as const;

export function HardwareInspectorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const lastPayload = useDemoStore((s) => s.lastPayload);
  const payloadHistory = useDemoStore((s) => s.payloadHistory);
  const syncOfflineQueue = useDemoStore((s) => s.syncOfflineQueue);

  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const queueCount = offlineQueue.length;
  const canSync = !isOffline && !isSyncing && queueCount > 0;
  const jsonText = JSON.stringify(lastPayload ?? {}, null, 2);

  const handleCopy = async () => {
    const ok = await copyToClipboard(jsonText);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4 text-muted-foreground" />
            Hardware Inspector
          </DialogTitle>
          <DialogDescription className="text-xs">
            Koneksi otomatis, kontrak integrasi, dan payload terakhir.
          </DialogDescription>
        </DialogHeader>

        {/* Connection summary */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="panel-inset p-2.5">
            <div className="micro-label text-[10px]">Mode Aktif</div>
            <div className="mt-1.5 font-mono text-sm font-bold tracking-wide text-foreground">
              {DATA_MODE.toUpperCase()}
            </div>
          </div>
          <div className="panel-inset p-2.5">
            <div className="micro-label text-[10px]">Jaringan</div>
            <div className="mt-1.5">
              <ToneBadge tone={isOffline ? 'amber' : 'emerald'} pulse={!isOffline} className="text-[10px]">
                {isOffline ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
                {isOffline ? 'Offline' : 'Online'}
              </ToneBadge>
            </div>
          </div>
          <div className="panel-inset p-2.5">
            <div className="micro-label text-[10px]">Antrean</div>
            <div className={cn('mt-1.5 flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums', queueCount > 0 ? 'text-warning' : 'text-foreground')}>
              <Inbox className="h-3.5 w-3.5" />
              {queueCount}
            </div>
          </div>
          <div className="flex items-center">
            <Button size="sm" variant="outline" className="h-9 w-full text-xs" disabled={!canSync} onClick={() => syncOfflineQueue()}>
              <CloudUpload className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
              {isSyncing ? 'Sinkron…' : 'Sinkronkan Antrean'}
            </Button>
          </div>
        </div>

        {/* Integration contract */}
        <Tabs defaultValue="rest">
          <TabsList className="grid h-9 w-full grid-cols-3">
            <TabsTrigger value="rest" className="gap-1.5 py-1">
              <Server className="h-3.5 w-3.5" />
              REST API
            </TabsTrigger>
            <TabsTrigger value="mqtt" className="gap-1.5 py-1">
              <Radio className="h-3.5 w-3.5" />
              MQTT
            </TabsTrigger>
            <TabsTrigger value="backbone" className="py-1">
              Backbone
            </TabsTrigger>
          </TabsList>

          <TabsContent value="rest" className="mt-3">
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="grid grid-cols-[52px_1fr_auto] items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Method</span>
                <span>Endpoint</span>
                <span>Fungsi</span>
              </div>
              {REST_ENDPOINTS_DOC.map((ep) => (
                <div
                  key={`${ep.method}-${ep.path}`}
                  className="grid grid-cols-[52px_1fr_auto] items-center gap-2 border-b border-border/60 px-3 py-1.5 last:border-b-0"
                >
                  <span
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-center font-mono text-[9px] font-bold',
                      ep.method === 'GET'
                        ? 'border-border bg-muted text-muted-foreground'
                        : 'border-primary/25 bg-primary/10 text-primary',
                    )}
                  >
                    {ep.method}
                  </span>
                  <code className="truncate font-mono text-[11px] text-foreground">{ep.path}</code>
                  <span className="text-[10px] text-muted-foreground">{ep.note}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 font-mono text-[10px] text-muted-foreground">
              Base URL: {INTEGRATION_CONFIG.apiBaseUrl} · Auth: Bearer VITE_API_KEY (opsional)
            </p>
          </TabsContent>

          <TabsContent value="mqtt" className="mt-3 space-y-3">
            <div>
              <div className="micro-label mb-1.5 text-[10px]">Subscribe</div>
              <div className="space-y-1 rounded-lg border border-border bg-muted/25 p-2.5">
                {MQTT_SUBSCRIPTIONS.map((topic) => (
                  <div key={topic} className="font-mono text-[11px] text-foreground">
                    {topic}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="micro-label mb-1.5 text-[10px]">Publish</div>
              <div className="space-y-1 rounded-lg border border-border bg-muted/25 p-2.5">
                {(Object.keys(MQTT_PUBLISH_SUFFIX) as Array<keyof typeof MQTT_PUBLISH_SUFFIX>).map((mod) => (
                  <div key={mod} className="flex items-center gap-2 font-mono text-[11px] text-foreground">
                    <span className="w-7 shrink-0 text-muted-foreground">{mod}</span>
                    <span className="truncate">
                      {INTEGRATION_CONFIG.mqttTopicPrefix}/{MQTT_PUBLISH_SUFFIX[mod]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Broker: <span className="font-mono">{INTEGRATION_CONFIG.mqttWsUrl}</span> · payload envelope JSON.
            </p>
          </TabsContent>

          <TabsContent value="backbone" className="mt-3 space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {BACKBONE.map((b) => (
                <div key={b.code} className="panel-inset p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="micro-label text-[10px]">{b.code}</span>
                    <span className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[9px] font-semibold text-muted-foreground">
                      {b.tech}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-foreground">{b.title}</div>
                  <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{b.note}</p>
                </div>
              ))}
            </div>
            <p className="rounded-lg border border-border bg-muted/25 px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
              Foto proof UC 3B dan model 3D UC 4A/4B dikirim melalui HTTPS REST API — bukan lewat LoRa atau MQTT.
            </p>
          </TabsContent>
        </Tabs>

        {/* Live payload preview */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="micro-label text-[10px]">Live Payload Preview</span>
              {lastPayload ? (
                <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[9px] font-bold text-muted-foreground">
                  {lastPayload.module} · {lastPayload.variant}
                </span>
              ) : null}
              {payloadHistory.length > 0 ? (
                <span className="font-mono text-[9px] text-muted-foreground">
                  {payloadHistory.length} terbaru
                </span>
              ) : null}
            </div>
            <Button size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => void handleCopy()}>
              {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Tersalin' : 'Copy JSON'}
            </Button>
          </div>
          {lastPayload ? (
            <pre
              data-testid="payload-preview"
              className="max-h-52 overflow-auto rounded-lg border border-border bg-background/70 p-3 font-mono text-[10.5px] leading-relaxed text-foreground tabular-nums"
            >
              {jsonText}
            </pre>
          ) : (
            <div className="rounded-lg border border-dashed border-input bg-background/40 px-3 py-5 text-center text-[11px] text-muted-foreground">
              Belum ada payload — jalankan aksi UC 1–4.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
