'use client';

import { useState, useEffect, useRef } from 'react';
import { showToast } from '@/components/ui/Toast';
import QRCode from 'qrcode';
import PageHeader from '@/components/ui/PageHeader';
import { DEFAULT_COLOR, type WidgetSettings } from '@/lib/widget/settings';

interface TenantInfo {
  slug: string;
}

export default function WidgetPage() {
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [config, setConfig] = useState<WidgetSettings>({
    logo_url: null,
    primary_color: DEFAULT_COLOR,
    welcome_message_ar: 'أهلاً بيك في دكتور تريو! أنا هنا أساعدك تلاقي الدكتور المناسب.',
    widget_domains: [],
    booking_mode: 'native',
  });
  const [newDomain, setNewDomain] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/admin/widget');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        setTenant(data.tenant as TenantInfo | null);
        if (data.settings) setConfig(data.settings as WidgetSettings);
      } catch {
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  // Generate QR code when tenant changes
  useEffect(() => {
    if (tenant?.slug) {
      const url = `https://app.doctortrio.online/ar/chat?tenant=${tenant.slug}`;
      QRCode.toDataURL(url, { width: 200, margin: 2 }).then((dataUrl) => {
        setQrDataUrl(dataUrl);
      }).catch(() => {
        // Fallback
      });
    }
  }, [tenant?.slug]);

  async function handleSave() {
    setSaving(true);
    try {
      // The other booking modes are set from the HIS page, so only send 'native'.
      const { booking_mode, ...fields } = config;
      const res = await fetch('/api/admin/widget', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(booking_mode === 'native' ? { ...fields, booking_mode } : fields),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setConfig(data.settings as WidgetSettings);
      showToast('Widget config saved.', 'success');
    } catch (err) {
      showToast((err instanceof Error && err.message) || 'Failed to save config.', 'error');
    }
    setSaving(false);
  }

  function addDomain() {
    const domain = newDomain.trim().toLowerCase();
    if (domain && !config.widget_domains.includes(domain)) {
      setConfig((prev) => ({
        ...prev,
        widget_domains: [...prev.widget_domains, domain],
      }));
      setNewDomain('');
    }
  }

  function removeDomain(domain: string) {
    setConfig((prev) => ({
      ...prev,
      widget_domains: prev.widget_domains.filter((d) => d !== domain),
    }));
  }

  function copyEmbedCode() {
    const code = getEmbedCode();
    navigator.clipboard.writeText(code).then(() => {
      showToast('Embed code copied to clipboard.', 'success');
    });
  }

  function getEmbedCode(): string {
    return `<!-- DoctorTrio Medical Triage Widget -->
<script>
  window.DoctorTrioConfig = {
    tenantSlug: '${tenant?.slug ?? ''}',
    primaryColor: '${config.primary_color}',
  };
</script>
<script src="https://app.doctortrio.online/widget.js" async></script>
<div id="triaji-widget"></div>`;
  }

  if (loading) {
    return (
      <div>
        <PageHeader icon="⚙️" title="Widget & Embed" />
        <div className="card animate-pulse h-64" />
      </div>
    );
  }

  // A failed read must not look like an account without a hospital.
  if (loadFailed) {
    return (
      <div>
        <PageHeader icon="⚙️" title="Widget & Embed" />
        <div className="card">
          <p role="alert" className="py-12 text-center text-sm text-gray-500">
            Could not load this page. Please refresh to try again.
          </p>
        </div>
      </div>
    );
  }

  if (!tenant) {
    return (
      <div>
        <PageHeader icon="⚙️" title="Widget & Embed" />
        <p className="text-gray-500">No tenant associated with your account. Contact the platform admin.</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <PageHeader icon="⚙️" title="Widget & Embed" />

      {/* Configuration */}
      <div className="card space-y-5 mb-6">
        <h2 className="text-lg font-semibold text-gray-900">Configuration</h2>

        <div>
          <label className="label">Logo URL</label>
          <input
            type="text"
            value={config.logo_url ?? ''}
            onChange={(e) => setConfig((p) => ({ ...p, logo_url: e.target.value }))}
            className="input-field"
            placeholder="https://your-hospital.com/logo.png"
          />
          {config.logo_url && (
            <img src={config.logo_url} alt="Logo preview" className="mt-2 h-10 object-contain" />
          )}
        </div>

        <div>
          <label className="label">Primary Color</label>
          <div className="flex gap-3 items-center">
            <input
              type="color"
              value={config.primary_color}
              onChange={(e) => setConfig((p) => ({ ...p, primary_color: e.target.value }))}
              className="h-10 w-12 cursor-pointer rounded"
            />
            <input
              type="text"
              value={config.primary_color}
              onChange={(e) => setConfig((p) => ({ ...p, primary_color: e.target.value }))}
              className="input-field w-32 font-mono"
            />
            <div className="w-8 h-8 rounded" style={{ backgroundColor: config.primary_color }} />
          </div>
        </div>

        <div>
          <label className="label">Welcome Message (Arabic)</label>
          <textarea
            dir="rtl"
            value={config.welcome_message_ar}
            onChange={(e) => setConfig((p) => ({ ...p, welcome_message_ar: e.target.value }))}
            className="input-field h-24 resize-none"
          />
        </div>

        <div>
          <label className="label">Allowed Domains</label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDomain(); } }}
              className="input-field flex-1"
              placeholder="cairo-hospital.com"
            />
            <button onClick={addDomain} className="btn-secondary">Add</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {config.widget_domains.map((domain) => (
              <span key={domain} className="inline-flex items-center gap-1 bg-gray-100 px-3 py-1 rounded-full text-sm">
                {domain}
                <button onClick={() => removeDomain(domain)} className="text-gray-400 hover:text-rose-500">&times;</button>
              </span>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Booking Mode</label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={config.booking_mode === 'native'} onChange={() => setConfig((p) => ({ ...p, booking_mode: 'native' }))} />
              Native
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-400">
              <input type="radio" disabled />
              HIS Integration <span className="text-xs text-amber-600">(Not available yet)</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-400">
              <input type="radio" disabled />
              Hybrid <span className="text-xs text-amber-600">(Not available yet)</span>
            </label>
          </div>
        </div>

        <button onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>

      {/* Embed Code */}
      <div className="card mb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Embed Code</h2>
        <pre className="bg-gray-900 text-green-400 p-4 rounded-lg text-sm font-mono whitespace-pre-wrap overflow-x-auto mb-4">
          {getEmbedCode()}
        </pre>
        <button onClick={copyEmbedCode} className="btn-primary">
          Copy Code
        </button>
      </div>

      {/* QR Code */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Patient Direct Link</h2>
        <div className="flex flex-col sm:flex-row items-start gap-6">
          <div className="shrink-0">
            <p className="text-sm text-gray-500 mb-2">Scan to open triage:</p>
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="QR Code" className="w-48 h-48" />
            ) : (
              <canvas ref={canvasRef} className="w-48 h-48 bg-gray-100 rounded" />
            )}
          </div>
          <div className="min-w-0 max-w-full">
            <p className="text-sm text-gray-500 mb-1">Direct URL:</p>
            <code className="text-sm bg-gray-100 px-3 py-1.5 rounded block mb-3 break-all">
              https://app.doctortrio.online/ar/chat?tenant={tenant.slug}
            </code>
            <button
              onClick={() => {
                navigator.clipboard.writeText(`https://app.doctortrio.online/ar/chat?tenant=${tenant.slug}`);
                showToast('Link copied.', 'success');
              }}
              className="btn-secondary text-sm"
            >
              Copy Link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
