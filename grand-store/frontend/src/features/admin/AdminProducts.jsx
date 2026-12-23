import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { 
  Package, Clock, CheckCircle2, XCircle, Eye, Edit, Trash2, Search, X,
  Barcode, Copy, Check, UploadCloud, Image as ImageIcon, Flame, Wine, Plus
} from 'lucide-react';
import Price from '../../components/ui/Price';
import BarcodeImageModal from '../../components/BarcodeImageModal';
import { findWineFarmByParam, findWineFarmForProduct } from './wineFarmHelpers';

const getProductBarcodes = (product) => {
  let single = product.barcode || product.ean || product.ean13 || product.identity?.barcode || product.identity?.ean;
  if (!single) {
    const idStr = String(product.id || product._id || 'prod_0000');
    let hash = 0;
    for (let i = 0; i < idStr.length; i++) {
      hash = ((hash << 5) - hash) + idStr.charCodeAt(i);
      hash |= 0;
    }
    const positiveHash = Math.abs(hash).toString().padStart(6, '0').slice(-6);
    const base12 = `6009800${positiveHash}`.slice(0, 12);
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += parseInt(base12[i], 10) * (i % 2 === 0 ? 1 : 3);
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    single = `${base12}${checkDigit}`;
  }

  let carton = product.cartonBarcode || product.caseBarcode || product.itf14 || product.identity?.cartonBarcode;
  if (!carton) {
    const base12 = single.slice(0, 12);
    const base13 = `1${base12}`;
    let sum = 0;
    for (let i = 0; i < 13; i++) {
      sum += parseInt(base13[i], 10) * (i % 2 === 0 ? 3 : 1);
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    carton = `${base13}${checkDigit}`;
  }

  return { single, carton };
};

const matchesProductSearch = (product, query) => {
  const searchableFields = [
    product.name,
    product.brand,
    product.supplierName,
    product.supplierUrl,
    product.type,
    product.category,
    product.subcategory,
    product.country,
    product.id,
    product._id,
    product.barcode,
    product.identity?.barcode,
    ...(Array.isArray(product.tags) ? product.tags : []),
  ];

  return searchableFields.some((value) =>
    String(value || '').toLowerCase().includes(query)
  );
};

const getProductSearchRank = (product, query) => {
  const name = String(product.name || '').toLowerCase();
  const brand = String(product.brand || '').toLowerCase();
  const type = String(product.type || product.category || '').toLowerCase();
  const productId = String(product.id || product._id || '').toLowerCase();

  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  if (brand.startsWith(query)) return 3;
  if (brand.includes(query)) return 4;
  if (type.startsWith(query)) return 5;
  if (type.includes(query)) return 6;
  if (productId.startsWith(query)) return 7;
  return 8;
};

export default function AdminProducts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialFarmParam = searchParams.get('farm');

  const [products, setProducts] = useState([]);
  const [wineFarms, setWineFarms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedWineFarm, setSelectedWineFarm] = useState(() => {
    if (!initialFarmParam) return 'All';
    return initialFarmParam === 'exclusives' ? 'EXCLUSIVES_ALL' : initialFarmParam;
  });
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedSupplier, setSelectedSupplier] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedBarcode, setCopiedBarcode] = useState(null);
  const [selectedBarcodeProduct, setSelectedBarcodeProduct] = useState(null);

  const selectedFarmSelectValue = useMemo(() => {
    if (selectedWineFarm === 'All' || selectedWineFarm === 'EXCLUSIVES_ALL') {
      return selectedWineFarm;
    }
    const matched = findWineFarmByParam(selectedWineFarm, wineFarms);
    return matched ? matched.slug : selectedWineFarm;
  }, [selectedWineFarm, wineFarms]);

  useEffect(() => {
    if (!initialFarmParam) {
      setSelectedWineFarm('All');
    } else {
      setSelectedWineFarm(initialFarmParam === 'exclusives' ? 'EXCLUSIVES_ALL' : initialFarmParam);
    }
  }, [initialFarmParam]);

  const wineFarmFilteredProducts = useMemo(() => {
    if (selectedWineFarm === 'All') return products;
    if (selectedWineFarm === 'EXCLUSIVES_ALL') {
      return products.filter((product) => findWineFarmForProduct(product, wineFarms) !== null);
    }
    const farm = findWineFarmByParam(selectedWineFarm, wineFarms);
    if (farm) {
      return products.filter((product) => findWineFarmForProduct(product, [farm]) !== null);
    }
    return wineFarms.length > 0 ? [] : products;
  }, [products, selectedWineFarm, wineFarms]);

  const suppliers = useMemo(
    () => ['All', ...new Set(wineFarmFilteredProducts.map((product) => product.supplierName || 'Unassigned (Check Source)').sort())],
    [wineFarmFilteredProducts]
  );

  const supplierProducts = useMemo(
    () => selectedSupplier === 'All'
      ? wineFarmFilteredProducts
      : wineFarmFilteredProducts.filter((product) => (product.supplierName || 'Unassigned (Check Source)') === selectedSupplier),
    [wineFarmFilteredProducts, selectedSupplier]
  );

  const categories = useMemo(
    () => ['All', ...new Set(supplierProducts.map((product) => product.type || 'Other'))],
    [supplierProducts]
  );

  const categoryProducts = useMemo(
    () => selectedCategory === 'All'
      ? supplierProducts
      : supplierProducts.filter((product) => (product.type || 'Other') === selectedCategory),
    [supplierProducts, selectedCategory]
  );

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filteredProducts = useMemo(() => {
    if (!normalizedSearchTerm) return categoryProducts;

    return categoryProducts
      .filter((product) => matchesProductSearch(product, normalizedSearchTerm))
      .sort((first, second) => {
        const rankDifference = getProductSearchRank(first, normalizedSearchTerm)
          - getProductSearchRank(second, normalizedSearchTerm);
        return rankDifference || String(first.name || '').localeCompare(String(second.name || ''));
      });
  }, [categoryProducts, normalizedSearchTerm]);

  useEffect(() => {
    if (!user || !['admin', 'super_admin', 'product_manager'].includes(user.role)) {
      navigate('/login');
      return;
    }

    const fetchProductsAndEstates = async () => {
      try {
        const [productsRes, estatesRes] = await Promise.all([
          api.get(`/products/vendor/me`),
          api.get(`/estates/admin/published`).catch(() => ({ data: [] })),
        ]);
        setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
        setWineFarms(Array.isArray(estatesRes.data) ? estatesRes.data : []);
      } catch (err) {
        console.error(err);
        setError('Failed to load your retail products.');
      } finally {
        setLoading(false);
      }
    };

    fetchProductsAndEstates();
  }, [user, navigate]);

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      await api.delete(`/products/${id}`);
      setProducts(products.filter(p => p._id !== id && p.id !== id));
    } catch (err) {
      console.error('Failed to delete product', err);
      alert('Failed to delete product');
    }
  };

  const getStatusBadge = (status) => {
    switch(status) {
      case 'pending_approval':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-500/10 text-yellow-500 border border-yellow-500/20"><Clock size={12} /> Pending Review</span>;
      case 'upcoming':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-500 border border-blue-500/20"><Package size={12} /> Upcoming</span>;
      case 'live':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-500/10 text-green-500 border border-green-500/20"><CheckCircle2 size={12} /> Live Auction</span>;
      case 'closed':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/20"><XCircle size={12} /> Closed</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-500/10 text-gray-400 border border-gray-500/20">{status}</span>;
    }
  };

  const handleProductBarcodeUpdated = (updated) => {
    setProducts((prev) => prev.map((p) => ((p.id === updated.id || p._id === updated._id) ? { ...p, ...updated } : p)));
    setSelectedBarcodeProduct(updated);
  };

  const handleCopyBarcode = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedBarcode(code);
    setTimeout(() => setCopiedBarcode(null), 2000);
  };

  return (
    <div className="flex flex-col gap-8 w-full max-w-7xl mx-auto">
      {/* Welcome Section */}
      <section className="mb-2">
        <h1 className="text-[var(--color-ivory)] font-serif text-4xl mb-4">
          Retail <span className="text-5xl text-[#e1bd70] font-normal ml-2 tracking-wide ">Products</span>
        </h1>
        <p className="text-[var(--color-ivory-muted)] text-lg font-light">
          Manage your retail products, update stock and prices, verify GS1 barcodes, and upload Cloudinary barcode images.
        </p>
      </section>

      {error && (
        <div className="bg-red-950/20 backdrop-blur-md border border-red-500/20 text-red-400 p-4 rounded-xl shadow-lg">
          {error}
        </div>
      )}

      {/* Data Table Section */}
      <section className="w-full bg-[#0a0a0a] border border-white/5 rounded-2xl p-4 md:p-8 shadow-2xl">
        <div className="pb-5 border-b border-white/[0.05] flex flex-wrap items-center justify-between gap-3">
          {/* Title & Count */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="p-1.5 rounded-lg bg-[var(--color-gold)]/10 text-[#e1bd70] flex items-center justify-center">
              <Package size={17} />
            </div>
            <h3 className="text-[var(--color-ivory)] font-serif text-lg tracking-wide whitespace-nowrap">
              My Retail Products
            </h3>
            <span className="bg-[#141311] text-[#888075] text-[11px] font-sans px-2.5 py-0.5 rounded-full border border-white/5 whitespace-nowrap">
              {filteredProducts.length} Total
            </span>
          </div>

          {/* Controls Group: All on One Single Clean Row */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Compact Search Input */}
            <div className="relative w-44 sm:w-48">
              <div className="flex items-center gap-2 bg-[#141311] border border-white/10 rounded-lg px-2.5 py-1.5 transition-colors focus-within:border-[#c9a35b]/70 focus-within:ring-1 focus-within:ring-[#c9a35b]/20">
                <Search size={13} className="text-[#918a7f] shrink-0" aria-hidden="true" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search products..."
                  aria-label="Search products"
                  autoComplete="off"
                  className="w-full bg-transparent text-xs text-[#eee8dd] placeholder:text-white/30 outline-none [&::-webkit-search-cancel-button]:hidden"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-[#918a7f] hover:text-white transition-colors"
                    aria-label="Clear product search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Farm Filter */}
            <select 
              value={selectedFarmSelectValue} 
              onChange={(e) => setSelectedWineFarm(e.target.value)}
              aria-label="Filter products by Wine Farm"
              className="bg-[#141311] border border-amber-500/30 text-[#e1bd70] text-xs rounded-lg focus:ring-[#c9a35b] focus:border-[#c9a35b] block py-1.5 px-2.5 transition-colors font-medium max-w-[175px] truncate cursor-pointer"
            >
              <option value="All">All Vendors & Farms</option>
              <option value="EXCLUSIVES_ALL">🍷 All {wineFarms.length} Partner Wine Farms</option>
              {wineFarms.map((farm) => (
                <option key={farm.slug} value={farm.slug}>
                  🍇 {farm.estateName} ({farm.country || 'Global'})
                </option>
              ))}
            </select>

            {/* Supplier Filter (Admin-Only Internal Source) */}
            <select 
              value={selectedSupplier} 
              onChange={(e) => setSelectedSupplier(e.target.value)}
              aria-label="Filter products by Supplier"
              className="bg-[#141311] border border-emerald-500/30 text-emerald-300 text-xs rounded-lg focus:ring-emerald-400 focus:border-emerald-400 block py-1.5 px-2.5 transition-colors font-medium max-w-[175px] truncate cursor-pointer"
            >
              {suppliers.map(sup => (
                <option key={sup} value={sup}>{sup === 'All' ? 'All Suppliers' : `Supplier: ${sup}`}</option>
              ))}
            </select>

            {/* Category Filter */}
            <select 
              value={selectedCategory} 
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter products by category"
              className="bg-[#141311] border border-white/10 text-[#eee8dd] text-xs rounded-lg focus:ring-[#c9a35b] focus:border-[#c9a35b] block py-1.5 px-2.5 transition-colors max-w-[125px] cursor-pointer"
            >
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            {/* Mosi Pricing Button */}
            <button
              onClick={() => navigate('/admin/mosi-pricing')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 hover:bg-amber-500/20 text-[11px] font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer"
              title="Manage Mosi Oa Tunya Dynamic Pricing"
            >
              <Flame size={12} className="text-amber-400" />
              <span>Mosi Pricing</span>
            </button>

            {/* New Product Button */}
            <button 
              onClick={() => navigate('/admin/product-add')} 
              className="px-4 py-1.5 rounded-full bg-[var(--color-gold)]/12 text-[#e1bd70] border border-[var(--color-gold)]/35 font-semibold uppercase tracking-wider text-[11px] transition-all hover:bg-[#c9a35b] hover:text-black whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus size={13} className="shrink-0" />
              <span>New Product</span>
            </button>
          </div>
        </div>
        
        {loading ? (
          <div className="py-24 text-center text-[var(--color-ivory-muted)] font-light tracking-wide">Loading your products...</div>
        ) : products.length === 0 ? (
          <div className="py-24 text-center flex flex-col items-center">
            <div className="w-24 h-24 rounded-full bg-white/5 flex items-center justify-center mb-6 shadow-inner">
              <Package size={32} className="text-[var(--color-ivory-muted)] opacity-50" />
            </div>
            <h3 className="text-[var(--color-ivory)] font-serif text-3xl mb-3">No Products Found</h3>
            <p className="text-[var(--color-ivory-muted)] mb-10 max-w-md mx-auto font-light">You haven't added any retail products yet. Start by adding your first item to our store.</p>
            <button
              onClick={() => navigate('/admin/product-add')}
              className="px-8 py-3 rounded-full bg-[#c9a35b] text-black font-bold uppercase tracking-widest text-sm  transition-all"
            >
              Add your first product
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-20 text-center flex flex-col items-center">
            <Search size={30} className="mb-4 text-white/20" />
            <h3 className="text-[var(--color-ivory)] font-serif text-2xl mb-2">No matching products</h3>
            <p className="text-[var(--color-ivory-muted)] mb-6 text-sm">
              Try another search term or category.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('All');
                setSelectedSupplier('All');
                setSelectedWineFarm('All');
              }}
              className="px-5 py-2 rounded-full border border-[var(--color-gold)]/30 text-[#e1bd70] text-xs font-semibold uppercase tracking-widest hover:bg-[var(--color-gold)]/10 transition-colors"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-6">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest">Product Details</th>
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest">Price</th>
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest">Stock</th>
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest">GS Barcodes & Image</th>
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest">Status</th>
                  <th className="p-4 md:p-5 text-xs font-bold text-[var(--color-ivory-muted)] uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredProducts.map((product) => {
                  const barcodes = getProductBarcodes(product);
                  const barcodeImage = product.barcodeImage || product.identity?.barcodeImage;
                  return (
                    <tr key={product._id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="py-5 px-5">
                        <div className="flex items-center gap-4">
                          <div className="w-14 h-14 bg-black/40 rounded-xl flex items-center justify-center p-2 border border-white/[0.05] shadow-inner group-hover:border-white/10 transition-colors shrink-0">
                            <img 
                              src={product.image || '/assets/auction/macallan-25.png'} 
                              alt={product.name} 
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = '/assets/auction/macallan-25.png';
                              }}
                              className="max-w-full max-h-full object-contain" 
                            />
                          </div>
                          <div>
                            <p className="text-[var(--color-ivory)] font-medium font-serif text-lg tracking-wide">{product.name}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              <p className="text-[10px] text-[var(--color-ivory-muted)] tracking-widest uppercase">{product.brand ? `${product.brand} • ` : ''}{product.type}</p>
                              {product.supplierName && (
                                product.supplierUrl ? (
                                  <a
                                    href={product.supplierUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] font-bold tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 uppercase hover:bg-emerald-500/25 transition-colors"
                                    title={`Open supplier source: ${product.supplierUrl}`}
                                  >
                                    Supplier: {product.supplierName} ↗
                                  </a>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] font-bold tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 uppercase">
                                    Supplier: {product.supplierName}
                                  </span>
                                )
                              )}
                              {(() => {
                                const farm = findWineFarmForProduct(product, wineFarms);
                                return farm ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] font-bold tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30 uppercase">
                                    🍇 Wine Farm: {farm.estateName}
                                  </span>
                                ) : null;
                              })()}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-5 px-5 text-[var(--color-ivory)] font-sans font-medium tracking-wide whitespace-nowrap">
                        {product.offer_active && Number(product.offer_price) > 0 && Number(product.offer_price) < Number(product.price) ? (
                          <div className="flex flex-col">
                            <span className="text-[#f5c242] font-bold">
                              <Price amount={Number(product.offer_price)} />
                            </span>
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="line-through text-stone-500">
                                <Price amount={Number(product.price)} />
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold text-[9.5px]">
                                -{Math.round(((Number(product.price) - Number(product.offer_price)) / Number(product.price)) * 100)}%
                              </span>
                            </div>
                          </div>
                        ) : (
                          <Price amount={Number(product.price)} />
                        )}
                      </td>
                      <td className="py-5 px-5 text-[#e1bd70] font-sans font-semibold tracking-wide whitespace-nowrap">{product.stock} units</td>
                      
                      {/* GS Barcodes & Cloudinary Barcode Image */}
                      <td className="py-5 px-5">
                        <div className="flex flex-col gap-1.5 min-w-[220px]">
                          {/* Single EAN-13 */}
                          <div className="flex items-center justify-between gap-2 bg-[#121212] px-2.5 py-1 rounded-lg border border-white/5 hover:border-[#c9a35b]/30 transition-colors">
                            <div className="flex items-center gap-1.5 truncate">
                              <Barcode size={13} className="text-[#c9a35b] shrink-0" />
                              <span className="text-[9.5px] text-stone-400 uppercase font-sans font-bold">Single</span>
                              <span className="text-stone-200 tracking-wider text-[11px] font-mono truncate">{barcodes.single}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyBarcode(barcodes.single)}
                              title="Copy EAN-13 Single Barcode"
                              className="text-stone-500 hover:text-[#c9a35b] transition-colors p-0.5 shrink-0"
                            >
                              {copiedBarcode === barcodes.single ? (
                                <Check size={12} className="text-emerald-400" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>

                          {/* Barcode Image & Cloudinary Upload Button */}
                          <div className="flex items-center gap-2">
                            {barcodeImage ? (
                              <button
                                type="button"
                                onClick={() => setSelectedBarcodeProduct(product)}
                                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-semibold hover:bg-emerald-500/20 transition-all"
                                title="View Cloudinary Barcode Image"
                              >
                                <ImageIcon size={11} />
                                Barcode Image
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => setSelectedBarcodeProduct(product)}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#c9a35b]/10 border border-[#c9a35b]/20 text-[#e1bd70] text-[10px] font-semibold hover:bg-[#c9a35b] hover:text-black transition-all"
                              title="Upload Barcode Image to Cloudinary"
                            >
                              <UploadCloud size={11} />
                              {barcodeImage ? 'Update' : 'Upload Cloudinary'}
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="py-5 px-5">{getStatusBadge(product.approvalStatus)}</td>
                      <td className="py-5 px-5">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setSelectedBarcodeProduct(product)}
                            className="p-2 rounded-full text-[#c9a35b] hover:bg-[#c9a35b]/10 transition-all"
                            title="Barcode & Cloudinary Image"
                          >
                            <Barcode size={18} strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={() => navigate(`/product/${product.slug || product.id || product._id}`)}
                            className="p-2 rounded-full text-[#e1bd70] hover:bg-[#e1bd70]/10 hover:text-[#f4d699] transition-all"
                            title="View Product"
                          >
                            <Eye size={18} strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={() => navigate(`/admin/product-edit/${product.id || product._id}`)}
                            className="p-2 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-all"
                            title="Edit Product"
                          >
                            <Edit size={18} strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(product.id || product._id)}
                            className="p-2 rounded-full text-red-400/80 hover:text-red-400 hover:bg-red-500/10 transition-all"
                            title="Delete Product"
                          >
                            <Trash2 size={18} strokeWidth={1.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cloudinary Barcode Image Modal */}
      <BarcodeImageModal
        product={selectedBarcodeProduct}
        isOpen={!!selectedBarcodeProduct}
        onClose={() => setSelectedBarcodeProduct(null)}
        onUpdated={handleProductBarcodeUpdated}
      />
    </div>
  );
}
