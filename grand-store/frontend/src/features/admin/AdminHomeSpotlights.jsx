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
  productId: '',
  productRefId: '',
  product: null,
};

function SlotEditorCard({
  slotKey,
  title,
  accentLabel,
  placeholderPurpose,
  slotData,
  products,
  isModeAllowed,
  uploading,
  onToggle,
  onPurposeChange,
  onImageUpload,
  onImageClear,
  onSelectProduct,
}) {
  const [productQuery, setProductQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedProduct = useMemo(() => {
    if (!slotData) return null;
    if (slotData.product && (slotData.product._id || slotData.product.id)) {
      return slotData.product;
    }
    return (
      products.find(
        (p) =>
          (slotData.productId && String(p._id) === String(slotData.productId)) ||
          (slotData.productRefId && String(p.id) === String(slotData.productRefId))
      ) || null
    );
  }, [slotData, products]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    return products
      .filter((p) => {
        const name = String(p.name || '').toLowerCase();
        const brand = String(p.brand || '').toLowerCase();
        const cat = String(p.category || '').toLowerCase();
        return name.includes(q) || brand.includes(q) || cat.includes(q);
      })
      .slice(0, 25);
  }, [products, productQuery]);

  const willRenderOnMobile = Boolean(
    isModeAllowed && slotData.enabled && (selectedProduct || slotData.imageUrl)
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
            {!isModeAllowed
              ? 'Hidden because another option is chosen in Display Mode above.'
              : slotData.enabled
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

      {/* Image Upload */}
      <div>
        <label className="block text-xs uppercase tracking-wider text-white/70 font-semibold mb-2">
          Banner Image
        </label>
        {slotData.imageUrl ? (
          <div className="relative rounded-xl overflow-hidden border border-white/15 bg-black/60">
            <img
              src={slotData.imageUrl}
              alt={title}
              className="w-full h-44 object-cover"
            />
            <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
              <label className="cursor-pointer bg-black/80 hover:bg-black text-white text-xs px-3 py-1.5 rounded-lg border border-white/20 flex items-center gap-1.5">
                <Upload size={13} />
                <span>{uploading ? 'Uploading...' : 'Replace'}</span>
                <input
                  type="file"
                  accept="image/*"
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
                title="Remove image"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center gap-2 h-36 rounded-xl border border-dashed border-white/20 hover:border-[#c9a35b]/60 bg-black/30 cursor-pointer transition-colors">
            <ImageIcon size={24} className="text-[#c9a35b]" />
            <span className="text-xs text-white/75 font-medium">
              {uploading ? 'Uploading image...' : `Click to upload ${title} image`}
            </span>
            <span className="text-[11px] text-white/40">PNG, JPG, or WEBP up to 10MB</span>
            <input
              type="file"
              accept="image/*"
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

      {/* Product Selector */}
      <div className="relative">
        <label className="block text-xs uppercase tracking-wider text-white/70 font-semibold mb-2">
          Select Linked Product (redirects on tap)
        </label>

        {selectedProduct && (
          <div className="flex items-center justify-between gap-3 bg-white/[0.04] border border-[#c9a35b]/35 rounded-xl p-2.5 mb-2.5">
            <div className="flex items-center gap-3 min-w-0">
              {selectedProduct.image ? (
                <img
                  src={selectedProduct.image}
                  alt={selectedProduct.name}
                  className="w-11 h-11 object-contain rounded-lg bg-black/60 p-1 shrink-0"
                />
              ) : null}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">
                  {selectedProduct.name}
                </div>
                <div className="text-xs text-[#c9a35b]">
                  {selectedProduct.category || 'Spirit'} · R{Number(selectedProduct.price || 0).toFixed(2)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectProduct(null)}
              className="text-xs text-white/50 hover:text-red-400 px-2 py-1"
            >
              Clear
            </button>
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
            placeholder={`Search product for ${slotKey === 'new' ? 'New Product' : 'Festive Product'}...`}
            className="w-full bg-black/50 border border-white/15 focus:border-[#c9a35b] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/30 outline-none"
          />
        </div>

        {dropdownOpen && (
          <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-white/15 bg-[#12110e] shadow-2xl divide-y divide-white/[0.05]">
            <div className="flex items-center justify-between px-3 py-1.5 bg-white/[0.03] text-[11px] text-white/50">
              <span>{filteredProducts.length} matching products</span>
              <button
                type="button"
                onClick={() => setDropdownOpen(false)}
                className="text-[#c9a35b] hover:underline"
              >
                Close
              </button>
            </div>
            {filteredProducts.length === 0 ? (
              <div className="p-4 text-center text-xs text-white/45">
                No products matched your search.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isSelected =
                  selectedProduct &&
                  (String(selectedProduct._id) === String(p._id) ||
                    String(selectedProduct.id) === String(p.id));
                return (
                  <button
                    key={p._id || p.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct(p);
                      setProductQuery('');
                      setDropdownOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.06] transition-colors ${
                      isSelected ? 'bg-[#c9a35b]/15' : ''
                    }`}
                  >
                    {p.image ? (
                      <img
                        src={p.image}
                        alt={p.name}
                        className="w-9 h-9 object-contain rounded bg-black/50 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded bg-white/5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-white/50 truncate">
                        {p.category || 'Collection'} · R{Number(p.price || 0).toFixed(2)}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="text-[10px] font-bold uppercase text-[#c9a35b]">
                        Selected
                      </span>
                    )}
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

  const [displayMode, setDisplayMode] = useState('both');
  const [newSlot, setNewSlot] = useState({ ...EMPTY_SLOT, purpose: 'New Arrival' });
  const [festiveSlot, setFestiveSlot] = useState({ ...EMPTY_SLOT, purpose: 'Festive Pick' });

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [configRes, prodRes] = await Promise.all([
        api.get('/home-spotlight'),
        api.get('/products'),
      ]);

      const cfg = configRes.data || {};
      setDisplayMode(['new', 'festive', 'both'].includes(cfg.displayMode) ? cfg.displayMode : 'both');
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
      formData.append('image', file);
      const res = await api.post('/home-spotlight/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.url;
      if (!url) throw new Error('Image upload did not return a URL');

      if (slotKey === 'new') {
        setNewSlot((prev) => ({ ...prev, imageUrl: url }));
      } else {
        setFestiveSlot((prev) => ({ ...prev, imageUrl: url }));
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Image upload failed');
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

      const payload = {
        displayMode,
        newSlot: {
          enabled: Boolean(newSlot.enabled),
          purpose: newSlot.purpose || '',
          imageUrl: newSlot.imageUrl || '',
          productId: newSlot.productId || newSlot.product?._id || null,
          productRefId: newSlot.productRefId || newSlot.product?.id || '',
        },
        festiveSlot: {
          enabled: Boolean(festiveSlot.enabled),
          purpose: festiveSlot.purpose || '',
          imageUrl: festiveSlot.imageUrl || '',
          productId: festiveSlot.productId || festiveSlot.product?._id || null,
          productRefId: festiveSlot.productRefId || festiveSlot.product?.id || '',
        },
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

  const allowNew = displayMode === 'new' || displayMode === 'both';
  const allowFestive = displayMode === 'festive' || displayMode === 'both';

  const previewSlots = [
    ...(allowNew && newSlot.enabled && (newSlot.imageUrl || newSlot.product)
      ? [{ key: 'new', badge: 'New Product', ...newSlot }]
      : []),
    ...(allowFestive && festiveSlot.enabled && (festiveSlot.imageUrl || festiveSlot.product)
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

      {/* Radio Button Group */}
      <div className="bg-[#0e0d0b] border border-white/10 rounded-2xl p-5">
        <div className="text-xs uppercase tracking-wider text-white/70 font-semibold mb-3">
          Which section should appear on Mobile Home?
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { value: 'new', title: 'New Product', desc: 'Show only the New Product banner' },
            { value: 'festive', title: 'Festive Product', desc: 'Show only the Festive Product banner' },
            { value: 'both', title: 'Both', desc: 'Show any active New & Festive banners side by side' },
          ].map((opt) => {
            const active = displayMode === opt.value;
            return (
              <label
                key={opt.value}
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  active
                    ? 'bg-[#c9a35b]/12 border-[#c9a35b] text-white'
                    : 'bg-black/40 border-white/10 text-white/75 hover:border-white/25'
                }`}
              >
                <input
                  type="radio"
                  name="displayMode"
                  value={opt.value}
                  checked={active}
                  onChange={() => setDisplayMode(opt.value)}
                  className="mt-1 accent-[#c9a35b]"
                />
                <div>
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className="text-xs text-white/50 mt-0.5">{opt.desc}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Two Slot Editors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SlotEditorCard
          slotKey="new"
          title="New Product"
          accentLabel="SLOT 1"
          placeholderPurpose="e.g. Just Landed · Limited Allocation"
          slotData={newSlot}
          products={products}
          isModeAllowed={allowNew}
          uploading={uploadingSlot === 'new'}
          onToggle={() => setNewSlot((prev) => ({ ...prev, enabled: !prev.enabled }))}
          onPurposeChange={(val) => setNewSlot((prev) => ({ ...prev, purpose: val }))}
          onImageUpload={(file) => handleUploadImage('new', file)}
          onImageClear={() => setNewSlot((prev) => ({ ...prev, imageUrl: '' }))}
          onSelectProduct={(prod) =>
            setNewSlot((prev) => ({
              ...prev,
              productId: prod?._id || '',
              productRefId: prod?.id || '',
              product: prod || null,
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
          isModeAllowed={allowFestive}
          uploading={uploadingSlot === 'festive'}
          onToggle={() => setFestiveSlot((prev) => ({ ...prev, enabled: !prev.enabled }))}
          onPurposeChange={(val) => setFestiveSlot((prev) => ({ ...prev, purpose: val }))}
          onImageUpload={(file) => handleUploadImage('festive', file)}
          onImageClear={() => setFestiveSlot((prev) => ({ ...prev, imageUrl: '' }))}
          onSelectProduct={(prod) =>
            setFestiveSlot((prev) => ({
              ...prev,
              productId: prod?._id || '',
              productRefId: prod?.id || '',
              product: prod || null,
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
          <div
            className={`grid gap-3 ${
              previewSlots.length === 2 ? 'grid-cols-2 max-w-md' : 'grid-cols-1 max-w-md'
            }`}
          >
            {previewSlots.map((slot) => (
              <div
                key={slot.key}
                className="relative rounded-xl overflow-hidden border border-white/10 bg-[#161513] h-32 flex items-end"
              >
                {(slot.imageUrl || slot.product?.image) && (
                  <img
                    src={slot.imageUrl || slot.product?.image}
                    alt={slot.purpose || slot.badge}
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                <div className="relative p-3 w-full">
                  <div className="text-[10px] uppercase tracking-wider text-[#d9ae5f] font-bold">
                    {slot.badge}
                  </div>
                  {slot.purpose ? (
                    <div className="text-xs text-white font-semibold truncate">
                      {slot.purpose}
                    </div>
                  ) : null}
                  {slot.product?.name ? (
                    <div className="text-[11px] text-white/75 truncate">
                      {slot.product.name}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}
