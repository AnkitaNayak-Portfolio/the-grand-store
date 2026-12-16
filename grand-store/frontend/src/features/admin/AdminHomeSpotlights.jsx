import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Save,
  RefreshCw,
  Upload,
  CheckCircle2,
  AlertCircle,
  Search,
  X,
  Image as ImageIcon,
  Smartphone,
} from 'lucide-react';
import api from '../../api';

const EMPTY_SLOT = {
  enabled: false,
  purpose: '',
  imageUrl: '',
  mediaType: 'image',
  productId: '',
  productRefId: '',
  productIds: [],
  productRefIds: [],
  product: null,
  products: [],
};

function isVideoMedia(url, mediaType) {
  if (mediaType === 'video') return true;
  const s = String(url || '');
  return /\/video\/upload\//i.test(s) || /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i.test(s);
}

function SlotEditorCard({
  slotKey,
  title,
  accentLabel,
  placeholderPurpose,
  slotData,
  products,
  uploading,
  onToggle,
  onPurposeChange,
  onImageUpload,
  onImageClear,
  onUpdateProducts,
}) {
  const [productQuery, setProductQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedProducts = useMemo(() => {
    if (!slotData) return [];
    if (Array.isArray(slotData.products) && slotData.products.length > 0) {
      return slotData.products;
    }
    const refs = [
      ...(Array.isArray(slotData.productIds) ? slotData.productIds : []),
      ...(Array.isArray(slotData.productRefIds) ? slotData.productRefIds : []),
      ...(slotData.productId ? [slotData.productId] : []),
      ...(slotData.productRefId ? [slotData.productRefId] : []),
    ]
      .map((v) => String(v || '').trim())
      .filter(Boolean);

    const uniqueRefs = [...new Set(refs)];
    if (uniqueRefs.length === 0) {
      return slotData.product && (slotData.product._id || slotData.product.id)
        ? [slotData.product]
        : [];
    }

    const seen = new Set();
    const matched = [];
    uniqueRefs.forEach((ref) => {
      const prod = products.find(
        (p) => String(p._id) === ref || (p.id && String(p.id) === ref)
      );
      if (prod && !seen.has(String(prod._id))) {
        seen.add(String(prod._id));
        matched.push(prod);
      }
    });
    return matched;
  }, [slotData, products]);

  const toggleProductSelection = (prod) => {
    const pid = String(prod._id || prod.id);
    const exists = selectedProducts.some(
      (item) => String(item._id || item.id) === pid || (prod.id && String(item.id) === String(prod.id))
    );
    const nextList = exists
      ? selectedProducts.filter(
          (item) => String(item._id || item.id) !== pid && !(prod.id && String(item.id) === String(prod.id))
        )
      : [...selectedProducts, prod];
    onUpdateProducts(nextList);
  };

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const name = String(p.name || '').toLowerCase();
      const brand = String(p.brand || '').toLowerCase();
      const cat = String(p.category || '').toLowerCase();
      return name.includes(q) || brand.includes(q) || cat.includes(q);
    });
  }, [products, productQuery]);

  const willRenderOnMobile = Boolean(
    slotData.enabled && (selectedProducts.length > 0 || slotData.imageUrl)
  );

  return (
    <div className="bg-[#0e0d0b] border border-white/10 rounded-2xl p-6 flex flex-col gap-5">
      {/* Header + Toggle Switch */}
      <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
        <div>
          <span className="text-[10px] uppercase tracking-[0.2em] text-[#c9a35b] font-semibold">
            {accentLabel}
          </span>
          <h2 className="text-lg font-serif text-white mt-0.5">{title}</h2>
          <p className="text-xs text-white/50 mt-1">
            {slotData.enabled
              ? willRenderOnMobile
                ? 'Active — visible above Categories in the mobile app.'
                : 'Turned ON — upload an image or pick a product to show on mobile.'
              : 'Turned OFF — hidden on the mobile app.'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={Boolean(slotData.enabled)}
          onClick={onToggle}
          className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            slotData.enabled
              ? 'bg-[#c9a35b] border-[#c9a35b]'
              : 'bg-white/10 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-black transition-transform ${
              slotData.enabled ? 'translate-x-7' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* What is this for */}
      <div>
        <label className="block text-xs uppercase tracking-wider text-white/70 font-semibold mb-2">
          What is this for
        </label>
        <input
          type="text"
          value={slotData.purpose || ''}
          onChange={(e) => onPurposeChange(e.target.value)}
          placeholder={placeholderPurpose}
          className="w-full bg-black/50 border border-white/15 focus:border-[#c9a35b] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 outline-none"
        />
      </div>

      {/* Media Upload (Image or Video) */}
      <div>
        <label className="block text-xs uppercase tracking-wider text-white/70 font-semibold mb-2">
          Banner Media (Image or Video)
        </label>
        {slotData.imageUrl ? (
          <div className="relative rounded-xl overflow-hidden border border-white/15 bg-black/60">
            {isVideoMedia(slotData.imageUrl, slotData.mediaType) ? (
              <video
                src={slotData.imageUrl}
                autoPlay
                muted
                loop
                playsInline
                controls
                className="w-full h-44 object-cover bg-black"
              />
            ) : (
              <img
                src={slotData.imageUrl}
                alt={title}
                className="w-full h-44 object-cover"
              />
            )}
            <div className="absolute top-2.5 right-2.5 flex items-center gap-2 z-10">
              <label className="cursor-pointer bg-black/80 hover:bg-black text-white text-xs px-3 py-1.5 rounded-lg border border-white/20 flex items-center gap-1.5">
                <Upload size={13} />
                <span>{uploading ? 'Uploading...' : 'Replace'}</span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImageUpload(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onImageClear}
                className="bg-black/80 hover:bg-red-950/90 text-white/80 hover:text-red-300 p-1.5 rounded-lg border border-white/20"
                title="Remove media"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center gap-2 h-36 rounded-xl border border-dashed border-white/20 hover:border-[#c9a35b]/60 bg-black/30 cursor-pointer transition-colors">
            <ImageIcon size={24} className="text-[#c9a35b]" />
            <span className="text-xs text-white/75 font-medium">
              {uploading ? 'Uploading media...' : `Click to upload ${title} image or video`}
            </span>
            <span className="text-[11px] text-white/40">PNG, JPG, WEBP, MP4, MOV, or WEBM up to 60MB</span>
            <input
              type="file"
              accept="image/*,video/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImageUpload(file);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>

      {/* Product Selector (1 or multiple) */}
      <div className="relative">
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs uppercase tracking-wider text-white/70 font-semibold">
            Select Linked Product(s) ({selectedProducts.length} selected)
          </label>
          {selectedProducts.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateProducts([])}
              className="text-[11px] text-white/50 hover:text-red-400"
            >
              Clear all
            </button>
          )}
        </div>
        <p className="text-[11px] text-white/40 mb-2.5">
          Pick 1 bottle to open its detail page directly, or pick multiple to open a curated collection list on tap.
        </p>

        {selectedProducts.length > 0 && (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5 mb-2.5">
            {selectedProducts.map((item) => (
              <div
                key={item._id || item.id}
                className="flex items-center justify-between gap-3 bg-white/[0.04] border border-[#c9a35b]/35 rounded-xl p-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.image ? (
                    <div className="w-10 h-10 rounded-lg bg-black/60 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-[#c9a35b]">
                      {item.category || 'Spirit'} · R{Number(item.price || 0).toFixed(2)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleProductSelection(item)}
                  className="text-xs text-white/50 hover:text-red-400 px-2 py-1 shrink-0"
                  title="Remove product"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-3 text-white/40" />
          <input
            type="text"
            value={productQuery}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setProductQuery(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder={`Search & click to add/remove products for ${slotKey === 'new' ? 'New Product' : 'Festive Product'}...`}
            className="w-full bg-black/50 border border-white/15 focus:border-[#c9a35b] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/30 outline-none"
          />
        </div>

        {dropdownOpen && (
          <div className="mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-white/15 bg-[#12110e] shadow-2xl divide-y divide-white/[0.05]">
            <div className="sticky top-0 z-10 flex items-center justify-between px-3 py-2 bg-[#1a1712] border-b border-white/10 text-[11px] text-white/60">
              <span>
                Showing {filteredProducts.length} of {products.length} products · {selectedProducts.length} selected
              </span>
              <button
                type="button"
                onClick={() => setDropdownOpen(false)}
                className="text-[#c9a35b] font-semibold hover:underline"
              >
                Done
              </button>
            </div>
            {filteredProducts.length === 0 ? (
              <div className="p-4 text-center text-xs text-white/45">
                No products matched your search.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isSelected = selectedProducts.some(
                  (sel) =>
                    String(sel._id) === String(p._id) ||
                    (sel.id && p.id && String(sel.id) === String(p.id))
                );
                return (
                  <button
                    key={p._id || p.id}
                    type="button"
                    onClick={() => toggleProductSelection(p)}
                    className={`w-full flex items-center justify-start gap-3 px-3 py-2.5 text-left hover:bg-white/[0.06] transition-colors ${
                      isSelected ? 'bg-[#c9a35b]/15' : ''
                    }`}
                  >
                    {p.image ? (
                      <div className="w-10 h-10 rounded-lg bg-black/60 border border-white/10 shrink-0 overflow-hidden flex items-center justify-center p-0.5">
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-white/5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1 text-left">
                      <div className="text-xs font-medium text-white truncate">
                        {p.name || 'Unnamed Product'}
                      </div>
                      <div className="text-[11px] text-white/55 truncate">
                        {p.category || 'Collection'} · R{Number(p.price || 0).toFixed(2)}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase shrink-0 ${
                        isSelected ? 'text-[#c9a35b]' : 'text-white/35'
                      }`}
                    >
                      {isSelected ? '✓ Added' : '+ Add'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminHomeSpotlights() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [products, setProducts] = useState([]);

  const [newSlot, setNewSlot] = useState({ ...EMPTY_SLOT });
  const [festiveSlot, setFestiveSlot] = useState({ ...EMPTY_SLOT });

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [configRes, prodRes] = await Promise.all([
        api.get('/home-spotlight'),
        api.get('/products'),
      ]);

      const cfg = configRes.data || {};
      setNewSlot({ ...EMPTY_SLOT, ...(cfg.newSlot || {}) });
      setFestiveSlot({ ...EMPTY_SLOT, ...(cfg.festiveSlot || {}) });

      const prodList = Array.isArray(prodRes.data)
        ? prodRes.data
        : Array.isArray(prodRes.data?.products)
        ? prodRes.data.products
        : [];
      setProducts(prodList.filter((p) => !p.vendorId || p.approvalStatus === 'approved'));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load New & Festive banner settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUploadImage = async (slotKey, file) => {
    try {
      setUploadingSlot(slotKey);
      setError(null);
      const formData = new FormData();
      formData.append('media', file);
      const res = await api.post('/home-spotlight/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.url;
      if (!url) throw new Error('Media upload did not return a URL');
      const mediaType =
        res.data?.mediaType ||
        (file?.type?.startsWith('video/') || isVideoMedia(url) ? 'video' : 'image');

      if (slotKey === 'new') {
        setNewSlot((prev) => ({ ...prev, imageUrl: url, mediaType }));
      } else {
        setFestiveSlot((prev) => ({ ...prev, imageUrl: url, mediaType }));
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Media upload failed');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const buildSlotPayload = (slot) => {
        const list = Array.isArray(slot.products) && slot.products.length > 0
          ? slot.products
          : slot.product
          ? [slot.product]
          : [];
        const productIds = list.length > 0
          ? list.map((p) => p._id).filter(Boolean)
          : Array.isArray(slot.productIds)
          ? slot.productIds
          : slot.productId
          ? [slot.productId]
          : [];
        const productRefIds = list.length > 0
          ? list.map((p) => p.id || String(p._id)).filter(Boolean)
          : Array.isArray(slot.productRefIds)
          ? slot.productRefIds
          : slot.productRefId
          ? [slot.productRefId]
          : [];

        return {
          enabled: Boolean(slot.enabled),
          purpose: slot.purpose || '',
          imageUrl: slot.imageUrl || '',
          mediaType: slot.imageUrl ? (isVideoMedia(slot.imageUrl, slot.mediaType) ? 'video' : 'image') : 'image',
          productId: productIds[0] || null,
          productRefId: productRefIds[0] || '',
          productIds,
          productRefIds,
        };
      };

      const payload = {
        displayMode: 'both',
        newSlot: buildSlotPayload(newSlot),
        festiveSlot: buildSlotPayload(festiveSlot),
      };

      const res = await api.put('/home-spotlight', payload);
      if (res.data?.newSlot) setNewSlot({ ...EMPTY_SLOT, ...res.data.newSlot });
      if (res.data?.festiveSlot) setFestiveSlot({ ...EMPTY_SLOT, ...res.data.festiveSlot });
      setMessage('New & Festive Product mobile banners saved!');
      setTimeout(() => setMessage(null), 4000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save spotlight banners');
    } finally {
      setSaving(false);
    }
  };

  const previewSlots = [
    ...(newSlot.enabled && (newSlot.imageUrl || (newSlot.products?.length > 0) || newSlot.product)
      ? [{ key: 'new', badge: 'New Product', ...newSlot }]
      : []),
    ...(festiveSlot.enabled && (festiveSlot.imageUrl || (festiveSlot.products?.length > 0) || festiveSlot.product)
      ? [{ key: 'festive', badge: 'Festive Product', ...festiveSlot }]
      : []),
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-white/70 gap-3">
        <RefreshCw className="animate-spin text-[#c9a35b]" size={20} />
        <span className="text-sm">Loading New & Festive Product settings...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2 text-[#c9a35b] text-xs uppercase tracking-[0.2em] font-semibold">
            <Sparkles size={14} />
            <span>Mobile Home Spotlight</span>
          </div>
          <h1 className="text-2xl font-serif text-white mt-1">
            New Product &amp; Festive Product
          </h1>
          <p className="text-xs text-white/55 mt-1">
            Configure what appears right above Categories in the mobile app. Tapping any banner opens its linked product.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#c9a35b] hover:bg-[#d6b26d] text-black font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-60 shrink-0"
        >
          {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
        </button>
      </div>

      {message && (
        <div className="flex items-center gap-2.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 px-4 py-3 rounded-xl text-sm">
          <CheckCircle2 size={17} className="shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 bg-red-950/60 border border-red-500/40 text-red-200 px-4 py-3 rounded-xl text-sm">
          <AlertCircle size={17} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Two Slot Editors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SlotEditorCard
          slotKey="new"
          title="New Product"
          accentLabel="SLOT 1"
          placeholderPurpose="e.g. Just Landed · Limited Allocation"
          slotData={newSlot}
          products={products}
          uploading={uploadingSlot === 'new'}
          onToggle={() => setNewSlot((prev) => ({ ...prev, enabled: !prev.enabled }))}
          onPurposeChange={(val) => setNewSlot((prev) => ({ ...prev, purpose: val }))}
          onImageUpload={(file) => handleUploadImage('new', file)}
          onImageClear={() => setNewSlot((prev) => ({ ...prev, imageUrl: '', mediaType: 'image' }))}
          onUpdateProducts={(nextList) =>
            setNewSlot((prev) => ({
              ...prev,
              products: nextList,
              product: nextList[0] || null,
              productIds: nextList.map((p) => p._id).filter(Boolean),
              productRefIds: nextList.map((p) => p.id || String(p._id)).filter(Boolean),
              productId: nextList[0]?._id || '',
              productRefId: nextList[0]?.id || '',
            }))
          }
        />

        <SlotEditorCard
          slotKey="festive"
          title="Festive Product"
          accentLabel="SLOT 2"
          placeholderPurpose="e.g. Festive Celebration Special"
          slotData={festiveSlot}
          products={products}
          uploading={uploadingSlot === 'festive'}
          onToggle={() => setFestiveSlot((prev) => ({ ...prev, enabled: !prev.enabled }))}
          onPurposeChange={(val) => setFestiveSlot((prev) => ({ ...prev, purpose: val }))}
          onImageUpload={(file) => handleUploadImage('festive', file)}
          onImageClear={() => setFestiveSlot((prev) => ({ ...prev, imageUrl: '', mediaType: 'image' }))}
          onUpdateProducts={(nextList) =>
            setFestiveSlot((prev) => ({
              ...prev,
              products: nextList,
              product: nextList[0] || null,
              productIds: nextList.map((p) => p._id).filter(Boolean),
              productRefIds: nextList.map((p) => p.id || String(p._id)).filter(Boolean),
              productId: nextList[0]?._id || '',
              productRefId: nextList[0]?.id || '',
            }))
          }
        />
      </div>

      {/* Mobile Preview */}
      <div className="bg-[#0e0d0b] border border-white/10 rounded-2xl p-5">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-white/70 font-semibold mb-3">
          <Smartphone size={14} className="text-[#c9a35b]" />
          <span>Mobile Home Preview (above Categories)</span>
        </div>

        {previewSlots.length === 0 ? (
          <div className="text-xs text-white/45 py-4 text-center border border-dashed border-white/10 rounded-xl">
            Nothing will be shown above Categories right now (enable a switch and add an image or product above).
          </div>
        ) : (
          <div className="space-y-5 max-w-md mx-auto">
            {previewSlots.map((slot) => (
              <div key={slot.key} className="space-y-2.5">
                <div className="flex items-center justify-center gap-3">
                  <div className="flex-1 h-px bg-[#c9a35b]/40" />
                  <span className="text-sm font-serif uppercase tracking-[0.14em] text-[#f0ece3] font-bold text-center">
                    {slot.purpose || (slot.key === 'festive' ? 'Festive Selection' : 'New Arrival')}
                  </span>
                  <div className="flex-1 h-px bg-[#c9a35b]/40" />
                </div>

                <div className="relative rounded-2xl overflow-hidden border border-[#c9a35b]/30 bg-[#0c0b09] h-48 flex items-end shadow-xl">
                  {(slot.imageUrl || slot.product?.image) &&
                    (isVideoMedia(slot.imageUrl, slot.mediaType) ? (
                      <video
                        src={slot.imageUrl}
                        autoPlay
                        muted
                        loop
                        playsInline
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={slot.imageUrl || slot.product?.image}
                        alt={slot.purpose || slot.badge}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ))}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="relative px-4 py-3 w-full flex items-center justify-between gap-3">
                    <div className="text-xs text-[#f4efe6] font-medium truncate">
                      {(slot.products?.length || 0) > 1
                        ? `${slot.products.length} Curated Bottles`
                        : slot.products?.[0]?.name || slot.product?.name || ''}
                    </div>
                    <span className="shrink-0 text-[11px] font-bold text-[#e6c278] bg-black/75 border border-[#c9a35b]/50 rounded-full px-3 py-1">
                      {(slot.products?.length || 0) > 1 ? 'View Collection →' : 'Explore →'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}
