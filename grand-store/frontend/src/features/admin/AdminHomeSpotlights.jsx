import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import api from '../../api';

const DEFAULT_SLOT = {
  enabled: false,
  purposeText: '',
  imageUrl: '',
  imagePublicId: '',
  productId: '',
};

const DISPLAY_MODE_OPTIONS = [
  {
    value: 'new',
    title: 'New Product Only',
    description: 'Only the New Product spotlight can appear above Categories on mobile.',
  },
  {
    value: 'festive',
    title: 'Festive Product Only',
    description: 'Only the Festive Product spotlight can appear above Categories on mobile.',
  },
  {
    value: 'both',
    title: 'Both (Vertical Stack)',
    description: 'Show any enabled slot(s), stacked vertically on top of Categories.',
  },
];

function extractId(prodOrId) {
  if (!prodOrId) return '';
  if (typeof prodOrId === 'string') return prodOrId;
  return prodOrId._id || prodOrId.id || '';
}

function resolvePreviewImage(src) {
  if (!src) return '';
  if (src.startsWith('http://') || src.startsWith('https://')) return src;
  return `https://ik.imagekit.io/thegrandstore/images/products/${src}`;
}

function SlotEditorCard({
  slotKey,
  title,
  subtitle,
  slot,
  displayMode,
  products,
  uploading,
  onChangeSlot,
  onUploadImage,
}) {
  const [search, setSearch] = useState('');

  const modeAllows = displayMode === 'both' || displayMode === slotKey;
  const selectedProduct = useMemo(
    () => products.find((p) => String(p._id || p.id) === String(slot.productId)) || null,
    [products, slot.productId]
  );

  const isLiveOnApp = modeAllows && slot.enabled && Boolean(selectedProduct) && Boolean(slot.imageUrl || selectedProduct?.image);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products
      .filter((p) =>
        [p.name, p.brand, p.category, p.type]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(q))
      )
      .slice(0, 40);
  }, [products, search]);

  return (
    <div className="rounded-2xl bg-[#110f0c] border border-white/10 p-6 flex flex-col gap-5">
      {/* Header + Toggle Switch */}
      <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-serif text-[var(--color-ivory)]">{title}</h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                isLiveOnApp
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-white/5 text-white/50 border-white/10'
              }`}
            >
              {isLiveOnApp ? 'Visible on App' : !modeAllows ? 'Hidden by Mode' : !slot.enabled ? 'Toggled Off' : 'Needs Product/Image'}
            </span>
          </div>
          <p className="text-xs text-white/60 mt-1">{subtitle}</p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={slot.enabled}
          onClick={() => onChangeSlot({ ...slot, enabled: !slot.enabled })}
          className={`flex items-center gap-2.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer shrink-0 ${
            slot.enabled
              ? 'bg-[#c9a35b]/20 border-[#c9a35b] text-[#f5d078]'
              : 'bg-white/5 border-white/15 text-white/55'
          }`}
        >
          <span
            className={`w-8 h-4 rounded-full relative transition-colors ${
              slot.enabled ? 'bg-[#c9a35b]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 w-3 h-3 rounded-full bg-black transition-transform ${
                slot.enabled ? 'left-4' : 'left-0.5'
              }`}
            />
          </span>
          <span>{slot.enabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Purpose / Description */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-white/70 mb-2">
          What is this for?
        </label>
        <input
          type="text"
          value={slot.purposeText}
          onChange={(e) => onChangeSlot({ ...slot, purposeText: e.target.value })}
          placeholder={
            slotKey === 'new'
              ? 'e.g. Just Arrived · Rare Japanese Single Malt'
              : 'e.g. Festive Special · Holiday Gifting Selection'
          }
          className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#c9a35b]"
        />
      </div>

      {/* Image Upload + Preview */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-white/70 mb-2">
          Banner Image
        </label>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-full sm:w-44 h-28 rounded-xl bg-black/60 border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
            {slot.imageUrl ? (
              <img
                src={slot.imageUrl}
                alt={`${title} banner`}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-1 text-white/30">
                <ImageIcon size={22} />
                <span className="text-[11px]">No image uploaded</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c9a35b] text-black text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#dfc07b] transition-colors">
              {uploading ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
              <span>{uploading ? 'Uploading...' : slot.imageUrl ? 'Replace Image' : 'Upload Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={onUploadImage}
              />
            </label>

            {slot.imageUrl && (
              <button
                type="button"
                onClick={() => onChangeSlot({ ...slot, imageUrl: '', imagePublicId: '' })}
                className="inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                <Trash2 size={12} /> Remove image
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Linked Product Selection */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-white/70 mb-2">
          Select Linked Product (redirects on tap)
        </label>

        {selectedProduct ? (
          <div className="mb-3 p-3 rounded-xl bg-[#181510] border border-[#c9a35b]/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={resolvePreviewImage(selectedProduct.image)}
                alt={selectedProduct.name}
                className="w-10 h-10 rounded-lg object-contain bg-black/50 p-1 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{selectedProduct.name}</div>
                <div className="text-[11px] text-[#d4af37]">
                  {selectedProduct.category || selectedProduct.type || 'Spirit'} · R{Number(selectedProduct.offer_price || selectedProduct.price || 0).toFixed(2)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onChangeSlot({ ...slot, productId: '' })}
              className="text-xs text-white/60 hover:text-white px-2 py-1 rounded border border-white/15 shrink-0 cursor-pointer"
            >
              Clear
            </button>
          </div>
        ) : (
          <div className="mb-3 p-3 rounded-xl bg-white/[0.03] border border-dashed border-white/15 text-xs text-white/45">
            No product selected yet. Choose a bottle below.
          </div>
        )}

        <div className="relative mb-2">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by name, brand, or category..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#c9a35b]"
          />
        </div>

        <div className="max-h-48 overflow-y-auto rounded-xl border border-white/10 bg-black/40 divide-y divide-white/5">
          {filteredProducts.length === 0 ? (
            <div className="p-4 text-center text-xs text-white/40">No matching products found.</div>
          ) : (
            filteredProducts.map((p) => {
              const pid = String(p._id || p.id);
              const isSelected = String(slot.productId) === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onChangeSlot({ ...slot, productId: p._id })}
                  className={`w-full flex items-center gap-3 p-2.5 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#c9a35b]/20' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <img
                    src={resolvePreviewImage(p.image)}
                    alt={p.name}
                    className="w-8 h-8 rounded bg-black/60 object-contain shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-white truncate">{p.name}</div>
                    <div className="text-[11px] text-white/50 truncate">
                      {p.category || p.type || 'Collection'} · R{Number(p.offer_price || p.price || 0).toFixed(2)}
                    </div>
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-bold uppercase text-[#d4af37] shrink-0">Selected</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminHomeSpotlights() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [products, setProducts] = useState([]);
  const [displayMode, setDisplayMode] = useState('both');
  const [newSlot, setNewSlot] = useState({ ...DEFAULT_SLOT });
  const [festiveSlot, setFestiveSlot] = useState({ ...DEFAULT_SLOT });

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const [cfgRes, prodRes] = await Promise.all([
          api.get('/home-spotlight'),
          api.get('/products'),
        ]);

        const rawList = Array.isArray(prodRes.data)
          ? prodRes.data
          : prodRes.data?.products || prodRes.data?.data || [];
        setProducts(rawList);

        const cfg = cfgRes.data || {};
        if (['new', 'festive', 'both'].includes(cfg.displayMode)) {
          setDisplayMode(cfg.displayMode);
        }
        if (cfg.newSlot) {
          setNewSlot({
            ...DEFAULT_SLOT,
            ...cfg.newSlot,
            productId: extractId(cfg.newSlot.productId),
          });
        }
        if (cfg.festiveSlot) {
          setFestiveSlot({
            ...DEFAULT_SLOT,
            ...cfg.festiveSlot,
            productId: extractId(cfg.festiveSlot.productId),
          });
        }
      } catch (err) {
        console.error('Failed to load home spotlight config:', err);
        setError('Could not load New & Festive Product settings.');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const handleImageUpload = (slotKey) => async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }

    const fd = new FormData();
    fd.append('image', file);

    setUploadingKey(slotKey);
    setError('');
    try {
      const res = await api.post('/home-spotlight/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const setter = slotKey === 'new' ? setNewSlot : setFestiveSlot;
      setter((prev) => ({
        ...prev,
        imageUrl: res.data.url,
        imagePublicId: res.data.public_id || '',
      }));
    } catch (err) {
      setError(err.response?.data?.message || 'Image upload failed.');
    } finally {
      setUploadingKey(null);
      e.target.value = null;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api.put('/home-spotlight', {
        displayMode,
        newSlot,
        festiveSlot,
      });
      setMessage('New & Festive Product banners saved. Changes are live on the mobile app.');
      setTimeout(() => setMessage(''), 5000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save spotlight configuration.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[380px]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="animate-spin text-[#d4af37]" size={30} />
          <p className="text-xs uppercase tracking-widest text-[#d4af37]">
            Loading New &amp; Festive Products...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 w-full max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-[#d4af37]/15 text-[#d4af37] border border-[#d4af37]/30 inline-flex items-center gap-1.5">
              <Sparkles size={12} /> Mobile App Top Slot
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-serif text-[var(--color-ivory)]">
            New &amp; Festive Products
          </h1>
          <p className="text-xs md:text-sm text-white/60 mt-1">
            Choose what shows directly above Categories in the mobile app. Tapping a banner opens its linked product.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b8972e] text-black font-semibold text-xs uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Save size={15} />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-3">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-3">
          <AlertCircle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Display Mode Radio Selector */}
      <div className="rounded-2xl bg-[#110f0c] border border-white/10 p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-white/75 mb-3">
          Which Spotlight Should Show?
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {DISPLAY_MODE_OPTIONS.map((opt) => {
            const checked = displayMode === opt.value;
            return (
              <label
                key={opt.value}
                className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all ${
                  checked
                    ? 'bg-[#c9a35b]/15 border-[#c9a35b]'
                    : 'bg-black/30 border-white/10 hover:border-white/25'
                }`}
              >
                <input
                  type="radio"
                  name="displayMode"
                  value={opt.value}
                  checked={checked}
                  onChange={() => setDisplayMode(opt.value)}
                  className="mt-1 accent-[#c9a35b] cursor-pointer"
                />
                <div>
                  <div className="text-sm font-semibold text-white">{opt.title}</div>
                  <div className="text-xs text-white/55 mt-0.5">{opt.description}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Independent Slot Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SlotEditorCard
          slotKey="new"
          title="New Product"
          subtitle="Highlight a newly added or limited-drop bottle."
          slot={newSlot}
          displayMode={displayMode}
          products={products}
          uploading={uploadingKey === 'new'}
          onChangeSlot={setNewSlot}
          onUploadImage={handleImageUpload('new')}
        />

        <SlotEditorCard
          slotKey="festive"
          title="Festive Product"
          subtitle="Highlight a seasonal, gifting, or festive celebration bottle."
          slot={festiveSlot}
          displayMode={displayMode}
          products={products}
          uploading={uploadingKey === 'festive'}
          onChangeSlot={setFestiveSlot}
          onUploadImage={handleImageUpload('festive')}
        />
      </div>
    </div>
  );
}
