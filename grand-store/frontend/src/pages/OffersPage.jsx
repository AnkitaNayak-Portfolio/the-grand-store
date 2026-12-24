import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingBag,
  Heart,
  Sparkles,
  ShieldCheck,
  Truck,
  ArrowRight,
  Eye,
  X,
  Award,
  Percent,
  ChevronRight
} from "lucide-react";
import Price from "../components/ui/Price";
import { useWishlist } from "../wishlistContext";
import { resolveImageUrl } from "../utils/imageUtils";
import SEO from "../components/SEO";
import api from "../api";

const normalizeWebsiteOffer = (p) => {
  const originalPrice = Number(p?.price) || 0;
  const offerPrice = Number(p?.offer_price) || 0;
  const savings = Math.max(0, originalPrice - offerPrice);
  const discountPercent =
    originalPrice > 0 ? Math.max(1, Math.round((savings / originalPrice) * 100)) : 0;
  const category = String(p?.category || p?.type || "Cellar").trim();

  return {
    ...p,
    id: p?.id || p?._id,
    _id: p?._id || p?.id,
    name: p?.name || p?.title || "Luxury Selection",
    brand: p?.brand || p?.storeName || category,
    category,
    subcategory: p?.subcategory || p?.identity?.style || "",
    country: p?.country || p?.identity?.origin || "South Africa",
    size: p?.size || p?.identity?.bottleSize || p?.options?.[0] || "750ml",
    abv: p?.identity?.abv || p?.abv || "",
    price: offerPrice,
    originalPrice,
    offer_price: offerPrice,
    offer_active: true,
    savings,
    discountPercent,
    barcode: p?.barcode || p?.identity?.barcode || "",
    barcodeImage: p?.barcodeImage || p?.identity?.barcodeImage || "",
    image:
      (Array.isArray(p?.images) && p.images[0]) ||
      p?.image ||
      (Array.isArray(p?.gallery) && p.gallery[0]) ||
      "",
    shortDescription: p?.description || "",
    tastingNotes: Array.isArray(p?.tastingNotes) ? p.tastingNotes : [],
    foodPairing: Array.isArray(p?.foodPairing) ? p.foodPairing : [],
    filterCategory: category.toLowerCase(),
  };
};

export default function OffersPage({ onAdd, onWish, onCompare, onNotify }) {
  const navigate = useNavigate();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const [activeCategory, setActiveCategory] = useState("all");
  const [sortBy, setSortBy] = useState("featured");
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [addedItemIds, setAddedItemIds] = useState(new Set());
  const [offerProducts, setOfferProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const loadLiveOffers = async () => {
      try {
        setLoading(true);
        const res = await api.get("/products");
        const liveCatalog = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
          ? res.data.data
          : [];

        if (isMounted) {
          const activeOffers = liveCatalog
            .filter(
              (p) =>
                p?.offer_active === true &&
                Number(p?.offer_price) > 0 &&
                Number(p?.price) > 0 &&
                Number(p.offer_price) < Number(p.price) &&
                (!p?.vendorId || p?.approvalStatus === "approved")
            )
            .map(normalizeWebsiteOffer)
            .sort((a, b) => b.discountPercent - a.discountPercent);
          setOfferProducts(activeOffers);
        }
      } catch (e) {
        if (isMounted) setOfferProducts([]);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadLiveOffers();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleAddToCart = (product, redirectToCart = false) => {
    if (onAdd) {
      onAdd(
        {
          ...product,
          id: product.id || product._id,
          name: product.name,
          price: product.price,
          image: product.image,
          brand: product.brand,
          category: product.category,
          storeId: "admin",
          storeName: "The Grand Store",
          option: `${product.size} Bottle`
        },
        1,
        `${product.size} Bottle`,
        redirectToCart
      );
    } else if (onNotify) {
      onNotify(`${product.name} added to your bag`);
    }

    setAddedItemIds((prev) => new Set([...prev, product.id]));
    setTimeout(() => {
      setAddedItemIds((prev) => {
        const next = new Set(prev);
        next.delete(product.id);
        return next;
      });
    }, 2200);

    if (redirectToCart) {
      navigate("/customer/cart");
    }
  };

  const handleWishlistToggle = (product) => {
    if (onWish) {
      onWish(product);
    } else {
      const added = toggleWishlist(product);
      if (onNotify) {
        onNotify(`${product.name} ${added ? "added to" : "removed from"} wishlist`);
      }
    }
  };

  const categoryTabs = useMemo(() => {
    const counts = new Map();
    offerProducts.forEach((p) => {
      const label = p.category || "Cellar";
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return [
      { id: "all", label: "All Offers", count: offerProducts.length },
      ...[...counts.entries()].map(([label, count]) => ({
        id: label.toLowerCase(),
        label,
        count,
      })),
    ];
  }, [offerProducts]);

  const filteredProducts = useMemo(() => {
    let result = [...offerProducts];

    if (activeCategory !== "all") {
      result = result.filter((p) => p.filterCategory === activeCategory);
    }

    if (sortBy === "savings") {
      result.sort((a, b) => b.savings - a.savings);
    } else if (sortBy === "price-low") {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === "price-high") {
      result.sort((a, b) => b.price - a.price);
    } else if (sortBy === "discount") {
      result.sort((a, b) => b.discountPercent - a.discountPercent);
    }

    return result;
  }, [offerProducts, activeCategory, sortBy]);

  return (
    <div className="min-h-screen bg-[#070707] text-[#eee8dd] font-sans selection:bg-[#c9a35b] selection:text-black">
      <SEO
        title="Exclusive Cellar Offers | The Grand Store"
        description="Live promotional pricing curated directly from The Grand Store cellar vault."
        url="/offers"
      />

      {/* Atmospheric Background Glows */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-[15%] left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-[#c9a35b]/10 rounded-full blur-[160px]" />
        <div className="absolute top-[40%] -left-[10%] w-[600px] h-[600px] bg-[#8a682b]/5 rounded-full blur-[180px]" />
        <div className="absolute bottom-[10%] -right-[10%] w-[700px] h-[700px] bg-[#c9a35b]/8 rounded-full blur-[200px]" />
      </div>

      <div className="relative z-10 max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-24">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#c9a35b]/80 mb-6 font-mono">
          <Link to="/" className="hover:text-white transition-colors">Home</Link>
          <ChevronRight size={12} className="text-stone-600" />
          <Link to="/shop" className="hover:text-white transition-colors">Cellar</Link>
          <ChevronRight size={12} className="text-stone-600" />
          <span className="text-[#eee8dd]">Exclusive Offers</span>
        </nav>

        {/* Hero Section */}
        <header className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#c9a35b]/10 border border-[#c9a35b]/30 text-[#c9a35b] text-xs font-semibold tracking-[0.25em] uppercase mb-5 backdrop-blur-sm shadow-[0_0_20px_rgba(201,163,91,0.15)]">
            <Sparkles size={14} />
            <span>Curated Cellar Privileges</span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif text-[#eee8dd] tracking-tight mb-5 leading-[1.1]">
            Prestige Spirits <span className="italic font-light text-[#c9a35b]">Promotional Offers</span>
          </h1>

          <p className="text-base sm:text-lg text-stone-300/80 leading-relaxed max-w-2xl mx-auto font-light">
            Selected releases available at limited member offer pricing directly from The Grand Store cellar.
          </p>
        </header>

        {/* Filters and Controls */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-10 pb-6 border-b border-stone-800/80">
          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {categoryTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveCategory(tab.id)}
                className={`px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] rounded-lg transition-all duration-300 flex items-center gap-2 ${
                  activeCategory === tab.id
                    ? "bg-[#c9a35b] text-black shadow-[0_0_15px_rgba(201,163,91,0.3)] font-bold"
                    : "bg-stone-900/60 text-stone-400 hover:text-white hover:bg-stone-800 border border-stone-800/80"
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  activeCategory === tab.id ? "bg-black/20 text-black font-mono" : "bg-stone-800 text-stone-400 font-mono"
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Sort By Dropdown */}
          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
            <span className="text-xs uppercase tracking-[0.15em] text-stone-400 font-mono hidden sm:inline">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-stone-900 border border-stone-800 text-stone-200 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-[#c9a35b] cursor-pointer"
            >
              <option value="featured">Highest % Discount</option>
              <option value="discount">Highest % Discount</option>
              <option value="savings">Greatest Savings</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* 5-Column Products Grid */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 mb-16">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-80 rounded-xl bg-stone-900/50 border border-stone-800/60 animate-pulse" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-stone-950/80 border border-stone-800/80 rounded-2xl p-12 text-center mb-16">
            <h3 className="font-serif text-2xl text-[#eee8dd] mb-2">No Active Cellar Offers Right Now</h3>
            <p className="text-sm text-stone-400 font-light max-w-md mx-auto mb-6">
              Bottles assigned an Offer Price in Admin will automatically appear here with their savings.
            </p>
            <Link
              to="/shop"
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#c9a35b] hover:bg-[#dfb76c] text-black rounded-lg text-xs font-bold tracking-[0.18em] uppercase transition-colors"
            >
              <span>Browse All Bottles</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 gap-3 sm:gap-3.5 lg:gap-4 mb-16">
          {filteredProducts.map((product, index) => {
            const isAdded = addedItemIds.has(product.id);
            const wishlisted = isWishlisted(product);
            const detailUrl = `/product/${product.slug || product.id}`;

            return (
              <motion.article
                key={product.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
                className="group relative bg-gradient-to-b from-[#151413] via-[#0d0d0c] to-[#080808] rounded-xl border border-stone-800/80 hover:border-[#c9a35b]/60 transition-all duration-300 overflow-hidden flex flex-col shadow-md hover:shadow-[0_12px_28px_rgba(201,163,91,0.15)] hover:-translate-y-1"
              >
                {/* Glow Effect */}
                <div className="absolute top-0 right-0 w-24 h-24 bg-[#c9a35b]/10 rounded-full blur-2xl pointer-events-none group-hover:bg-[#c9a35b]/20 transition-all duration-500" />

                {/* Card Top Badges */}
                <div className="p-3 pb-0 flex items-start justify-between z-10">
                  <div className="flex flex-col gap-0.5 items-start">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#c9a35b] text-black font-extrabold text-[9px] tracking-wider uppercase shadow-sm">
                      <Percent size={9} strokeWidth={3} />
                      {product.discountPercent}% OFF
                    </span>
                    <span className="text-[9px] font-mono text-[#c9a35b]/90 font-medium tracking-wide">
                      SAVE <Price amount={product.savings} presentation="badge" />
                    </span>
                  </div>

                  {/* Quick Action Buttons */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setQuickViewProduct(product)}
                      className="w-7 h-7 rounded-full bg-black/50 hover:bg-[#c9a35b] text-stone-300 hover:text-black border border-stone-800/80 flex items-center justify-center transition-colors"
                      title="Quick View Details"
                      aria-label={`Quick view ${product.name}`}
                    >
                      <Eye size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWishlistToggle(product)}
                      className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors ${
                        wishlisted
                          ? "bg-red-500/20 text-red-400 border-red-500/50"
                          : "bg-black/50 hover:bg-stone-800 text-stone-300 border-stone-800/80"
                      }`}
                      title={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
                      aria-label="Wishlist toggle"
                    >
                      <Heart size={12} fill={wishlisted ? "currentColor" : "none"} />
                    </button>
                  </div>
                </div>

                {/* Product Image Stage */}
                <Link
                  to={detailUrl}
                  className="relative block w-full pt-2 pb-3 px-4 text-center overflow-hidden z-10"
                >
                  <div className="h-44 sm:h-48 w-full flex items-center justify-center relative">
                    <img
                      src={resolveImageUrl(product.image)}
                      alt={product.name}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain filter drop-shadow-[0_8px_16px_rgba(0,0,0,0.85)] group-hover:scale-105 group-hover:-translate-y-1 transition-all duration-300 ease-out"
                    />
                  </div>
                  {/* Subtle ground reflection glow */}
                  <div className="w-1/2 h-1.5 mx-auto bg-[#c9a35b]/15 rounded-full blur-sm mt-1" />
                </Link>

                {/* Product Metadata & Info (Compact Minimalist Luxury Layout) */}
                <div className="p-3 pt-0 flex-1 flex flex-col z-10">
                  <div className="flex items-center justify-between text-[10px] font-mono text-stone-400 mb-1">
                    <span className="text-[#c9a35b] uppercase tracking-wider font-semibold truncate max-w-[65%]">
                      {product.brand}
                    </span>
                    <span className="text-stone-400 shrink-0">
                      {product.size}
                    </span>
                  </div>

                  <h3 className="font-serif text-[13px] sm:text-sm text-[#eee8dd] font-medium leading-snug mb-2 group-hover:text-[#c9a35b] transition-colors line-clamp-2 min-h-[34px]">
                    <Link to={detailUrl} title={product.name}>{product.name}</Link>
                  </h3>

                  {/* Origin & ABV pill */}
                  <div className="flex items-center gap-1.5 text-[9px] font-mono text-stone-400 mb-2.5">
                    <span className="px-1.5 py-0.5 rounded bg-black/40 border border-stone-800/80 truncate">
                      {product.country}
                    </span>
                    {product.abv ? (
                      <span className="px-1.5 py-0.5 rounded bg-black/40 border border-stone-800/80 shrink-0">
                        ABV {product.abv}
                      </span>
                    ) : null}
                  </div>

                  {/* Pricing Box (Offer price first, crossed-out original price beside it) */}
                  <div className="mt-auto pt-2 border-t border-stone-800/80 flex items-baseline justify-between mb-2.5">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-lg sm:text-xl font-sans font-bold text-[#c9a35b] tracking-tight">
                        <Price amount={product.price} />
                      </span>
                      <span className="text-[11px] text-stone-400 line-through font-sans opacity-70">
                        <Price amount={product.originalPrice} />
                      </span>
                    </div>
                  </div>

                  {/* Action CTA Buttons */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(product, false)}
                      className={`py-1.5 px-1.5 rounded text-[10px] font-semibold tracking-wider uppercase flex items-center justify-center gap-1 transition-all duration-300 ${
                        isAdded
                          ? "bg-emerald-600 text-white"
                          : "bg-stone-800/90 hover:bg-stone-700 text-stone-200 border border-stone-700/60"
                      }`}
                    >
                      {isAdded ? (
                        <>
                          <ShoppingBag size={11} />
                          <span>Added</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag size={11} />
                          <span>Add</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddToCart(product, true)}
                      className="py-1.5 px-1.5 rounded text-[10px] font-bold tracking-wider uppercase bg-[#c9a35b] hover:bg-[#dfb76c] text-black transition-all duration-300 shadow-sm flex items-center justify-center gap-0.5"
                    >
                      <span>Buy</span>
                      <ArrowRight size={10} />
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
        )}

        {/* Confidence & Provenance Banner */}
        <section className="bg-gradient-to-r from-stone-950 via-stone-900 to-stone-950 border border-stone-800 rounded-2xl p-8 mb-16 shadow-2xl">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#c9a35b]/10 border border-[#c9a35b]/30 flex items-center justify-center text-[#c9a35b] flex-shrink-0">
                <ShieldCheck size={24} />
              </div>
              <div>
                <h4 className="font-serif text-lg text-[#eee8dd] mb-1">100% Whiskyshop Provenance</h4>
                <p className="text-xs text-stone-400 leading-relaxed font-light">
                  Seeded and imported directly from verified bonded logistics. Every bottle carries an authentic international manufacturer barcode and verifiable carton batch numbers.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#c9a35b]/10 border border-[#c9a35b]/30 flex items-center justify-center text-[#c9a35b] flex-shrink-0">
                <Truck size={24} />
              </div>
              <div>
                <h4 className="font-serif text-lg text-[#eee8dd] mb-1">Aramex Insured Transit</h4>
                <p className="text-xs text-stone-400 leading-relaxed font-light">
                  Packed in reinforced temperature-insulated heavy-bottle packaging. Fully insured against transit damage and signature-verified upon delivery.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#c9a35b]/10 border border-[#c9a35b]/30 flex items-center justify-center text-[#c9a35b] flex-shrink-0">
                <Award size={24} />
              </div>
              <div>
                <h4 className="font-serif text-lg text-[#eee8dd] mb-1">Sommelier Guarantee</h4>
                <p className="text-xs text-stone-400 leading-relaxed font-light">
                  Stored in climate-controlled cellars at optimal humidity. Need cellar pairing advice? Our resident spirit advisors are on standby for private consultation.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA & Explore Catalog */}
        <div className="text-center">
          <p className="text-sm text-stone-400 font-light mb-4">
            Looking for older vintages, rare Cognacs, or boutique estate wines?
          </p>
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 px-8 py-3.5 bg-transparent hover:bg-[#c9a35b] text-[#c9a35b] hover:text-black border border-[#c9a35b]/60 rounded-lg text-xs font-bold tracking-[0.2em] uppercase transition-all duration-300"
          >
            <span>Explore Entire Cellar Catalog</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* Quick View Modal */}
      <AnimatePresence>
        {quickViewProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl bg-[#111111] border border-stone-700/80 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between p-5 border-b border-stone-800">
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-widest text-[#c9a35b] font-mono font-semibold">
                    Whiskyshop Offer Specification
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#c9a35b] text-black font-bold uppercase">
                    {quickViewProduct.discountPercent}% OFF
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickViewProduct(null)}
                  className="w-8 h-8 rounded-full bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-white flex items-center justify-center transition-colors"
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Left Column: Visual & Barcode */}
                <div className="flex flex-col items-center justify-center bg-black/40 rounded-xl p-6 border border-stone-800/80">
                  <div className="h-64 flex items-center justify-center mb-4">
                    <img
                      src={resolveImageUrl(quickViewProduct.image)}
                      alt={quickViewProduct.name}
                      className="max-h-full max-w-full object-contain filter drop-shadow-[0_15px_30px_rgba(0,0,0,0.9)]"
                    />
                  </div>
                  {/* Digital Barcode Preview */}
                  {quickViewProduct.barcodeImage ? (
                    <div className="w-full bg-white/95 rounded p-3 text-center text-black">
                      <p className="text-[9px] uppercase font-mono tracking-widest text-stone-600 mb-1">
                        EAN-13 Authenticated Barcode
                      </p>
                      <img
                        src={quickViewProduct.barcodeImage}
                        alt={`Barcode ${quickViewProduct.barcode}`}
                        className="h-10 mx-auto object-contain"
                      />
                      <p className="text-xs font-mono font-bold tracking-widest text-stone-900 mt-1">
                        {quickViewProduct.barcode}
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Right Column: Spirit Details */}
                <div className="flex flex-col">
                  <span className="text-xs text-[#c9a35b] uppercase tracking-widest font-mono font-semibold mb-1">
                    {quickViewProduct.brand} • {quickViewProduct.category}
                  </span>
                  <h3 className="font-serif text-2xl text-stone-100 font-medium mb-3">
                    {quickViewProduct.name}
                  </h3>

                  {/* Pricing Box */}
                  <div className="flex items-baseline gap-3 p-3 bg-stone-900/60 rounded-lg border border-stone-800 mb-4">
                    <span className="text-2xl font-sans font-bold text-[#c9a35b] tracking-tight">
                      <Price amount={quickViewProduct.price} />
                    </span>
                    <span className="text-sm text-stone-400 line-through font-sans opacity-70">
                      <Price amount={quickViewProduct.originalPrice} />
                    </span>
                    <span className="text-xs text-emerald-400 font-sans font-semibold ml-auto">
                      Save <Price amount={quickViewProduct.savings} presentation="badge" />
                    </span>
                  </div>

                  {quickViewProduct.shortDescription ? (
                    <p className="text-xs text-stone-300 leading-relaxed font-light mb-4">
                      {quickViewProduct.shortDescription}
                    </p>
                  ) : null}

                  {/* Tasting Profile */}
                  {quickViewProduct.tastingNotes?.length > 0 && (
                    <div className="mb-4">
                      <h5 className="text-[11px] font-mono uppercase tracking-wider text-stone-400 mb-2">
                        Tasting Notes & Palate
                      </h5>
                      <div className="flex flex-wrap gap-1.5">
                        {quickViewProduct.tastingNotes.map((note, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] px-2.5 py-1 rounded bg-stone-900 border border-stone-800 text-stone-200 font-mono"
                          >
                            {note}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Food Pairing */}
                  {quickViewProduct.foodPairing?.length > 0 && (
                    <div className="mb-6">
                      <h5 className="text-[11px] font-mono uppercase tracking-wider text-stone-400 mb-1.5">
                        Sommelier Food Pairing
                      </h5>
                      <p className="text-xs text-stone-300">
                        {quickViewProduct.foodPairing.join(" • ")}
                      </p>
                    </div>
                  )}

                  {/* Modal CTA */}
                  <div className="mt-auto pt-4 border-t border-stone-800 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        handleAddToCart(quickViewProduct, true);
                        setQuickViewProduct(null);
                      }}
                      className="flex-1 py-3 bg-[#c9a35b] hover:bg-[#dfb76c] text-black font-bold text-xs uppercase tracking-widest rounded-lg transition-colors flex items-center justify-center gap-2 shadow-lg"
                    >
                      <ShoppingBag size={16} />
                      <span>Instant Secure Checkout</span>
                    </button>
                    <Link
                      to={`/product/${quickViewProduct.slug || quickViewProduct.id}`}
                      className="py-3 px-4 bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors"
                      onClick={() => setQuickViewProduct(null)}
                    >
                      Full Details
                    </Link>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
