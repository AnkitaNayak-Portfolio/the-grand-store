import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { resolveImageUrl, preparedVendorImages } from "../utils/imageUtils";
import ConfirmCheckoutModal from "./modals/ConfirmCheckoutModal";
import {
  GitCompareArrows,
  Heart,
  Search,
  ShoppingBag,
  Plus,
  Store,
  CreditCard,
  Wine,
  Mail,
} from "lucide-react";
import IconButton from "./IconButton";
import { useWishlist } from "../wishlistContext";
import Price from "./ui/Price";
import { isCigarProduct, getCigarQuotationMailto } from "../utils/cigarUtils";

const fallbackBadges = [
  "Just in",
  "Limited",
  "Cellar pick",
  "New vintage",
  "Sommelier pick",
];
const trimmedUploadCache = new Map();
const vendorImageFitVersion = "full-bottle-v6";

function VendorProductImage({ src, alt }) {
  const resolvedSrc = resolveImageUrl(src);
  const isPreparedSource =
    Object.values(preparedVendorImages).includes(resolvedSrc);
  const cacheKey = `${vendorImageFitVersion}:${resolvedSrc}`;
  const [displaySource, setDisplaySource] = useState(
    () => trimmedUploadCache.get(cacheKey) || resolvedSrc,
  );
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
    if (isPreparedSource) {
      setDisplaySource(resolvedSrc);
      return undefined;
    }

    if (
      !resolvedSrc ||
      (!resolvedSrc.includes(import.meta.env.VITE_API_URL || "http://localhost:5015") &&
        !resolvedSrc.includes("res.cloudinary.com")) ||
      trimmedUploadCache.has(cacheKey)
    ) {
      setDisplaySource(trimmedUploadCache.get(cacheKey) || resolvedSrc);
      return undefined;
    }

    // Show the latest upload immediately while its transparent padding is
    // analysed. This prevents an older product image lingering after an edit.
    setDisplaySource(resolvedSrc);

    let cancelled = false;
    const sourceImage = new Image();
    sourceImage.decoding = "async";
    sourceImage.crossOrigin = "anonymous";

    sourceImage.onload = () => {
      try {
        const naturalWidth = sourceImage.naturalWidth;
        const naturalHeight = sourceImage.naturalHeight;
        const analysisScale = Math.min(
          1,
          800 / Math.max(naturalWidth, naturalHeight),
        );
        const analysisWidth = Math.max(
          1,
          Math.round(naturalWidth * analysisScale),
        );
        const analysisHeight = Math.max(
          1,
          Math.round(naturalHeight * analysisScale),
        );
        const analysisCanvas = document.createElement("canvas");
        const analysisContext = analysisCanvas.getContext("2d", {
          willReadFrequently: true,
        });

        if (!analysisContext) return;

        analysisCanvas.width = analysisWidth;
        analysisCanvas.height = analysisHeight;
        analysisContext.drawImage(
          sourceImage,
          0,
          0,
          analysisWidth,
          analysisHeight,
        );

        const pixels = analysisContext.getImageData(
          0,
          0,
          analysisWidth,
          analysisHeight,
        ).data;
        let minX = analysisWidth;
        let minY = analysisHeight;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < analysisHeight; y += 1) {
          for (let x = 0; x < analysisWidth; x += 1) {
            const alpha = pixels[(y * analysisWidth + x) * 4 + 3];
            if (alpha <= 12) continue;
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
          }
        }

        if (maxX < minX || maxY < minY) return;

        const visibleWidth = maxX - minX + 1;
        const visibleHeight = maxY - minY + 1;
        const needsTrim =
          visibleWidth < analysisWidth * 0.88 ||
          visibleHeight < analysisHeight * 0.88;

        if (!needsTrim) {
          trimmedUploadCache.set(cacheKey, resolvedSrc);
          return;
        }

        const sourceX = minX / analysisScale;
        const sourceY = minY / analysisScale;
        const sourceWidth = visibleWidth / analysisScale;
        const sourceHeight = visibleHeight / analysisScale;
        // Pad from the detected object dimensions rather than the longest
        // side. This preserves a natural portrait ratio for tall bottles.
        const horizontalPadding = sourceWidth * 0.14;
        const topPadding = sourceHeight * 0.1;
        const bottomPadding = sourceHeight * 0.12;
        const paddedWidth = sourceWidth + horizontalPadding * 2;
        const paddedHeight = sourceHeight + topPadding + bottomPadding;
        const outputScale = Math.min(
          1,
          1200 / Math.max(paddedWidth, paddedHeight),
        );
        const outputCanvas = document.createElement("canvas");
        const outputContext = outputCanvas.getContext("2d");

        if (!outputContext) return;

        outputCanvas.width = Math.max(1, Math.round(paddedWidth * outputScale));
        outputCanvas.height = Math.max(
          1,
          Math.round(paddedHeight * outputScale),
        );
        outputContext.drawImage(
          sourceImage,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          horizontalPadding * outputScale,
          topPadding * outputScale,
          sourceWidth * outputScale,
          sourceHeight * outputScale,
        );

        const trimmedSource = outputCanvas.toDataURL("image/png");
        trimmedUploadCache.set(cacheKey, trimmedSource);
        if (!cancelled) setDisplaySource(trimmedSource);
      } catch {
        trimmedUploadCache.set(cacheKey, src);
      }
    };

    sourceImage.onerror = () => trimmedUploadCache.set(cacheKey, resolvedSrc);
    sourceImage.crossOrigin = "anonymous";
    sourceImage.src = resolvedSrc;

    return () => {
      cancelled = true;
    };
  }, [cacheKey, isPreparedSource, resolvedSrc]);

  if (!resolvedSrc || hasError) {
    return (
      <span className="vendor-product-image-frame vendor-product-image-empty" role="img" aria-label={`${alt} image unavailable`}>
        <Wine aria-hidden="true" size={42} strokeWidth={1.25} />
        <small>Image coming soon</small>
      </span>
    );
  }

  if (isPreparedSource) {
    return (
      <span
        className="prepared-vendor-product"
        role="img"
        aria-label={alt}
        style={{ backgroundImage: `url(${resolvedSrc})` }}
      />
    );
  }

  return (
    <span className="vendor-product-image-frame">
      <img
        className="vendor-product-image"
        src={displaySource}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setHasError(true)}
      />
    </span>
  );
}

export default function ProductCard({
  product,
  index = 0,
  onAdd,
  onWish,
  onCompare,
  isCompared = false,
  onQuickView,
  isGlobalWine = false,
}) {
  const { country_code, country_name } = (typeof useGeoLocation === 'function' ? useGeoLocation() : {}) || {};
  const navigate = useNavigate();
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const productId = product.id || product._id;
  const productPath = `/product/${product.slug || productId}`;
  const { isWishlisted } = useWishlist();
  const wishlisted = isWishlisted(product);
  const productName = product.name || product.fullName || "Cellar selection";
  const category = product.category || product.type || "Wine & spirits";
  const isCigar = isCigarProduct(product);
  const regPrice = Number(product.price) || 0;
  const offPrice = Number(product.offer_price) || 0;
  const hasOffer = Boolean(product.offer_active) && offPrice > 0 && regPrice > 0 && offPrice < regPrice;
  const effectivePrice = hasOffer ? offPrice : regPrice;
  const offerPct = hasOffer ? Math.max(1, Math.round(((regPrice - offPrice) / regPrice) * 100)) : 0;
  const badge = hasOffer ? `${offerPct}% OFF` : (product.badge || fallbackBadges[index % fallbackBadges.length]);

  // EXPORT READY badge: strictly for products belonging to approved partner vendors:
  // Bruno Andreu, Long Dog, Tesselaarsdal, Dogliotti 1870, Cantina del Conte, Maison Dobbé, Giuliani Vini
  const isWineVendorProduct = !isCigar && (() => {
    const vendorIdentityString = [
      product.brand,
      product.storeName,
      product.vendorName,
      typeof product.vendor === 'string' ? product.vendor : (product.vendor?.storeName || product.vendor?.tradingName || product.vendor?.name),
      product.estateSlug,
      product.estateName,
      product.name
    ].filter(Boolean).join(' ');

    return /bruno\s*andr|long\s*dog|tessel?aarsdal|dogliotti|cantina\s*del|dobb[eé]|g[iu][iu]liani/i.test(vendorIdentityString);
  })();

  const safeId = String(productId || index).replace(/[^a-zA-Z0-9_-]/g, '') || String(index);
  const curveId = `export-curve-${safeId}`;
  const gradId = `goldGrad-${safeId}`;

  return (
    <>
      <article className="product-card relative">
        <div className="product-visual">
          <span className="product-badge">{badge}</span>

          {/* Straight vertical line "EXPORT READY" link strictly for partner vendors */}
          {isWineVendorProduct && (
            <Link
              to="/trade"
              onClick={(e) => {
                e.stopPropagation();
              }}
              title="Export Ready — Grand Store International B2B Trade Portal"
              aria-label="Export Ready — View Trade Portal"
              className="export-ready-curved-link group/export absolute left-0 top-0 bottom-0 w-24 sm:w-28 z-20 pointer-events-none select-none"
            >
              <svg
                viewBox="0 0 100 280"
                className="w-full h-full overflow-visible pointer-events-none"
              >
                <defs>
                  {/* Highlighting vibrant 24k gold gradient */}
                  <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#fff8d6" />
                    <stop offset="35%" stopColor="#ffd54f" />
                    <stop offset="100%" stopColor="#ffb300" />
                  </linearGradient>
                </defs>

                <g className="pointer-events-auto cursor-pointer transition-all duration-300 group-hover/export:brightness-125">
                  <text
                    x="31"
                    y="200"
                    transform="rotate(-90, 31, 200)"
                    fontFamily="'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
                    fontSize="11.5"
                    fontWeight="900"
                    letterSpacing="2.8"
                    fill={`url(#${gradId})`}
                    className="font-black uppercase select-none transition-all duration-300"
                    style={{
                      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,1)) drop-shadow(0 0 5px rgba(255,213,79,0.85)) drop-shadow(0 0 12px rgba(212,175,55,0.5))',
                    }}
                  >
                    EXPORT READY
                  </text>
                </g>
              </svg>
            </Link>
          )}

          <div className="quick-actions">
            {onCompare && (
              <IconButton
                className={isCompared ? "compare-action-active" : ""}
                label={
                  isCompared
                    ? `View ${productName} in comparison`
                    : `Compare ${productName}`
                }
                onClick={() => onCompare(product)}
              >
                <GitCompareArrows size={17} />
              </IconButton>
            )}

            {onWish && (
              <IconButton
                className={wishlisted ? "wishlist-action-active" : ""}
                label={
                  wishlisted
                    ? `Remove ${productName} from wishlist`
                    : `Add ${productName} to wishlist`
                }
                onClick={() => onWish(product)}
              >
                <Heart size={17} fill={wishlisted ? "currentColor" : "none"} />
              </IconButton>
            )}

            {onQuickView ? (
              <IconButton
                label={`Quick view ${productName}`}
                onClick={() => onQuickView(product)}
              >
                <Search size={17} />
              </IconButton>
            ) : (
              <Link
                className="icon-button"
                to={productPath}
                aria-label={`View ${productName}`}
              >
                <Search size={17} />
              </Link>
            )}
          </div>

          <Link
              className="product-image-link"
              to={productPath}
              aria-label={`View ${productName}`}
            >
              <VendorProductImage src={product.image} alt={productName} />
            </Link>
          <div className="product-glow" />
        </div>

        <div className="product-info">
          <p className="product-category">{category}</p>
          <h3>
            <Link to={productPath}>{productName}</Link>
          </h3>
          {product.brand && <p className="product-origin">{product.brand}</p>}

          {product.storeName && product.storeId && (
            <Link
              to={`/store/${product.storeId}`}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "11px",
                color: "var(--gold-bright)",
                marginTop: "4px",
                marginBottom: "8px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                fontWeight: 600,
              }}
            >
              <Store size={12} />
              {product.storeName}
            </Link>
          )}

          <div className="product-buy-section" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: 'auto' }}>
            {isCigar ? (
              <div style={{ width: '100%', marginTop: 'auto' }}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    window.location.href = getCigarQuotationMailto(product);
                  }}
                  aria-label={`Send quotation request for ${productName}`}
                  style={{ 
                    width: '100%', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '8px', 
                    padding: '12px 10px', 
                    backgroundColor: 'rgba(212, 175, 55, 0.12)', 
                    color: '#e1bd70', 
                    border: '1px solid rgba(212, 175, 55, 0.5)', 
                    borderRadius: '2px', 
                    fontSize: '11px', 
                    fontWeight: '700',
                    textTransform: 'uppercase', 
                    letterSpacing: '0.12em', 
                    cursor: 'pointer',
                    transition: 'all 0.25s ease',
                    boxSizing: 'border-box'
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.backgroundColor = '#e1bd70';
                    e.currentTarget.style.color = '#0b0a08';
                    e.currentTarget.style.borderColor = '#e1bd70';
                    e.currentTarget.style.boxShadow = '0 0 16px rgba(225, 189, 112, 0.35)';
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(212, 175, 55, 0.12)';
                    e.currentTarget.style.color = '#e1bd70';
                    e.currentTarget.style.borderColor = 'rgba(212, 175, 55, 0.5)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <Mail size={15} style={{ display: 'block' }} /> 
                  <span style={{ lineHeight: 1, paddingTop: '1px' }}>Send a Quotation</span>
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.25rem', color: hasOffer ? '#e1bd70' : '#fff', letterSpacing: '0.05em' }}>
                    <Price amount={effectivePrice} />
                  </strong>
                  {hasOffer && (
                    <span style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.45)', textDecoration: 'line-through' }}>
                      <Price amount={regPrice} />
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
                  {onAdd && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsCheckoutModalOpen(true);
                      }}
                      aria-label={`Add ${productName} to bag`}
                      style={{ 
                        flex: '1 1 80px', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        gap: '6px', 
                        padding: '10px 4px', 
                        backgroundColor: 'rgba(255,255,255,0.05)', 
                        color: '#fff', 
                        border: '1px solid rgba(255,255,255,0.1)', 
                        borderRadius: '2px', 
                        fontSize: '10px', 
                        textTransform: 'uppercase', 
                        letterSpacing: '0.1em', 
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxSizing: 'border-box'
                      }}
                      onMouseOver={(e) => {
                        e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)';
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
                      }}
                      onMouseOut={(e) => {
                        e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.05)';
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                      }}
                    >
                      <ShoppingBag size={14} style={{ display: 'block' }} /> 
                      <span style={{ lineHeight: 1, paddingTop: '1px' }}>Add</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (onAdd) {
                        onAdd({ ...product, price: effectivePrice }, 1, product.options?.[0] || "Pack of 1", false);
                      }
                      const isIntl = country_code && country_code !== 'ZA';
                      if (isIntl) {
                        navigate(`/customer/checkout?mode=international_aramex${country_name ? `&country=${encodeURIComponent(country_name)}` : ''}`);
                      } else {
                        navigate('/customer/checkout?mode=domestic_sa');
                      }
                    }}
                    style={{ 
                      flex: '1 1 80px', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      gap: '6px', 
                      padding: '10px 4px', 
                      backgroundColor: 'var(--gold-bright)', 
                      color: '#000', 
                      border: '1px solid var(--gold-bright)', 
                      borderRadius: '2px', 
                      fontSize: '10px', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.1em', 
                      cursor: 'pointer', 
                      textDecoration: 'none', 
                      fontWeight: 'bold',
                      transition: 'all 0.2s ease',
                      boxSizing: 'border-box'
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--gold)';
                      e.currentTarget.style.borderColor = 'var(--gold)';
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--gold-bright)';
                      e.currentTarget.style.borderColor = 'var(--gold-bright)';
                    }}
                  >
                    <CreditCard size={14} style={{ display: 'block' }} /> 
                    <span style={{ lineHeight: 1, paddingTop: '1px' }}>Checkout</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <ConfirmCheckoutModal 
          isOpen={isCheckoutModalOpen} 
          onClose={() => setIsCheckoutModalOpen(false)} 
          product={{ ...product, price: effectivePrice }}
          initialQuantity={1}
          selectedOption={product.options?.[0] || "Pack of 1"}
          mode="add"
          onAddToCart={(prod, qty, opt, openCart) => {
            if (onAdd) onAdd({ ...prod, price: effectivePrice }, qty, opt, openCart);
          }}
          onProceed={(prod, qty, opt) => {
            if (onAdd) onAdd({ ...prod, price: effectivePrice }, qty, opt, false);
            const isIntl = country_code && country_code !== 'ZA';
            if (isIntl) {
              navigate(`/customer/checkout?mode=international_aramex${country_name ? `&country=${encodeURIComponent(country_name)}` : ''}`);
            } else {
              navigate('/customer/checkout?mode=domestic_sa');
            }
          }}
        />
      </article>
    </>
  );
}




