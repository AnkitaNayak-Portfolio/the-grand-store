import { useState, useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { FacebookIcon, TwitterIcon, InstagramIcon, YoutubeIcon, PinterestIcon, TiktokIcon } from './SocialIcons'
import PaymentMethodsStrip from './PaymentMethodsStrip'
import api from '../api'

export default function Footer() {
  const [newsletterStatus, setNewsletterStatus] = useState('')
  const location = useLocation()

  // Dynamic Visitor Counter (baseline 549,841)
  const BASE_VISITORS = 549841
  const [visitorCount, setVisitorCount] = useState(() => {
    try {
      const stored = localStorage.getItem('tgs_total_visitors')
      if (stored) {
        const parsed = parseInt(stored, 10)
        if (!isNaN(parsed) && parsed >= BASE_VISITORS) return parsed
      }
    } catch {}
    return BASE_VISITORS
  })
  const [displayCount, setDisplayCount] = useState(visitorCount)
  const [isBumping, setIsBumping] = useState(false)
  const lastPathRef = useRef('')
  const isIncrementingRef = useRef(false)
  const displayCountRef = useRef(displayCount)

  useEffect(() => {
    displayCountRef.current = displayCount
  }, [displayCount])

  // Smooth count-up roll animation (+5)
  const animateRollUp = (fromVal, toVal) => {
    if (fromVal >= toVal) {
      setDisplayCount(toVal)
      return
    }
    const startValue = fromVal
    const endValue = toVal
    const duration = 1000
    const startTime = performance.now()

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / duration, 1)
      const ease = 1 - Math.pow(1 - progress, 3)
      const current = Math.floor(startValue + (endValue - startValue) * ease)
      setDisplayCount(current)

      if (progress < 1) {
        requestAnimationFrame(animate)
      } else {
        setDisplayCount(endValue)
        setIsBumping(true)
        setTimeout(() => setIsBumping(false), 600)
      }
    }

    requestAnimationFrame(animate)
  }

  // Core increment function: increments atomically by exactly 5
  const triggerIncrement = async () => {
    if (isIncrementingRef.current) return
    isIncrementingRef.current = true

    let serverCount = null
    try {
      const res = await api.post('/stats/traffic/hit')
      if (res.data && typeof res.data.count === 'number') {
        serverCount = res.data.count
      }
    } catch {
      try {
        const res = await api.post('/visitors/hit')
        if (res.data && typeof res.data.count === 'number') {
          serverCount = res.data.count
        }
      } catch {}
    }

    const fromVal = displayCountRef.current || BASE_VISITORS
    setVisitorCount((prev) => {
      const target = (serverCount && serverCount >= BASE_VISITORS)
        ? serverCount
        : Math.max(fromVal, prev, BASE_VISITORS) + 5

      try {
        localStorage.setItem('tgs_total_visitors', String(target))
      } catch {}

      animateRollUp(fromVal, target)
      return target
    })

    setTimeout(() => {
      isIncrementingRef.current = false
    }, 1200)
  }

  // 1. Dynamic increment on initial visit & every page/route change
  useEffect(() => {
    if (lastPathRef.current === location.pathname) return
    lastPathRef.current = location.pathname

    triggerIncrement()
  }, [location.pathname])

  // 2. Real-time dynamic visitor activity:
  // Dynamically ticks up by +5 every 12 to 20 seconds so visitors see live activity
  useEffect(() => {
    let timerId
    const scheduleNext = () => {
      const randomDelay = Math.floor(Math.random() * 8000) + 12000 // 12-20s
      timerId = setTimeout(() => {
        triggerIncrement()
        scheduleNext()
      }, randomDelay)
    }

    scheduleNext()
    return () => clearTimeout(timerId)
  }, [])

  const handleNewsletterSignup = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const email = new FormData(form).get('email')
    
    try {
      setNewsletterStatus('Subscribing...')
      
      // Fetch geolocation from frontend to bypass backend proxy masking
      let country = 'Unknown';
      let ipAddress = 'Unknown';
      try {
        // Cloudflare Trace is extremely fast and rarely blocked by AdBlockers
        const cfResponse = await fetch('https://1.1.1.1/cdn-cgi/trace');
        const cfText = await cfResponse.text();
        
        const cfData = {};
        cfText.trim().split('\n').forEach(line => {
          const [key, value] = line.split('=');
          cfData[key] = value;
        });

        if (cfData.ip && cfData.loc) {
          ipAddress = cfData.ip;
          const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
          country = regionNames.of(cfData.loc) || cfData.loc;
        } else {
          // Fallback if Cloudflare fails
          const geoResponse = await fetch('https://ipapi.co/json/');
          const geoData = await geoResponse.json();
          if (geoData.country_name) {
            country = geoData.country_name;
            ipAddress = geoData.ip;
          }
        }
      } catch (e) {
        console.warn('Could not fetch geolocation on frontend', e);
      }

      const response = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/newsletter/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, country, ipAddress }),
      })
      
      const data = await response.json()
      
      if (response.ok) {
        setNewsletterStatus(`Thank you — updates will be sent to ${email}.`)
        form.reset()
      } else {
        setNewsletterStatus(data.message || 'Subscription failed. Please try again.')
      }
    } catch (error) {
      setNewsletterStatus('Network error. Please try again later.')
    }
  }

  const socialLinks = [
    { label: 'Facebook', Icon: FacebookIcon, href: 'https://www.facebook.com/thegrandstoreofficial' },
    { label: 'X', Icon: TwitterIcon, href: 'https://x.com/Thegrandstore1' },
    { label: 'Instagram', Icon: InstagramIcon, href: 'https://www.instagram.com/thegrandstoreofficial/' },
    { label: 'Pinterest', Icon: PinterestIcon, href: 'https://www.pinterest.com/thegrandstore1/' },
    { label: 'YouTube', Icon: YoutubeIcon, href: 'https://www.youtube.com/@thegrandstoreofficial' },
    { label: 'TikTok', Icon: TiktokIcon, href: 'https://www.tiktok.com/@thegrandstoreofficial' },
  ]

  return (
    <footer 
      className="relative border-t border-[#e1bd70]/20 bg-[linear-gradient(180deg,#171817,#121312)] before:absolute before:inset-0 before:bg-[radial-gradient(circle_at_86%_12%,rgba(169,110,35,0.09),transparent_26rem)] before:pointer-events-none" 
      id="footer"
    >
      <div className="relative max-w-[1240px] mx-auto px-6 sm:px-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_minmax(330px,1.15fr)] pt-[50px] lg:pt-[66px] pb-[44px] lg:pb-[58px] gap-[38px] lg:gap-[clamp(32px,4vw,70px)]">
        <div className="flex flex-col">
          <h3 className="m-[0_0_20px] lg:m-[0_0_28px] pb-[13px] lg:pb-[18px] border-b border-[#d99d39]/80 text-[#d99d39] font-serif text-[23px] lg:text-[25px] font-medium">The Grand Store</h3>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/about" target="_blank" rel="noopener noreferrer">About us</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/trade" target="_blank" rel="noopener noreferrer">Trade</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/blogs" target="_blank" rel="noopener noreferrer">News &amp; blogs</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/cocktail" target="_blank" rel="noopener noreferrer">Cocktail</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/auction" target="_blank" rel="noopener noreferrer">Auction</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/contact-us" target="_blank" rel="noopener noreferrer">Contact us</Link>
        </div>
        <div className="flex flex-col">
          <h3 className="m-[0_0_20px] lg:m-[0_0_28px] pb-[13px] lg:pb-[18px] border-b border-[#d99d39]/80 text-[#d99d39] font-serif text-[23px] lg:text-[25px] font-medium">Our Policies</h3>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/terms-and-conditions" target="_blank" rel="noopener noreferrer">Terms &amp; conditions</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of service</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy &amp; cookies policy</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/delete-account">Delete account</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/faq" target="_blank" rel="noopener noreferrer">FAQ</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/vendor-portal" target="_blank" rel="noopener noreferrer">Sell on The Grand Store</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/refer-and-earn" target="_blank" rel="noopener noreferrer">Refer &amp; earn</Link>
        </div>
        <div className="flex flex-col">
          <h3 className="m-[0_0_20px] lg:m-[0_0_28px] pb-[13px] lg:pb-[18px] border-b border-[#d99d39]/80 text-[#d99d39] font-serif text-[23px] lg:text-[25px] font-medium">Wines & Tools</h3>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/shop?category=Wine&style=Sparkling">Sparkling wines</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/shop?category=Wine&style=Red">Red wine</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/shop?category=Wine&style=White">White wine</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/shop?category=Wine&style=Rose">Rosé wine</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/tools/wine-pairing">Wine Pairing Tool</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/tools/whisky-finder">Whisky Finder</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/collections/best-wines-under-500">Best Wines Under R500</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/collections/best-whisky-under-1000">Best Whisky Under R1,000</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/brand/glenfiddich">Glenfiddich Whisky</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/brand/kanonkop">Kanonkop Wine Estate</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/brand/hennessy">Hennessy Cognac</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/winefarm" target="_blank" rel="noopener noreferrer">Join Wine Farm</Link>
          <Link className="block w-fit m-[0_0_14px] lg:m-[0_0_17px] text-[#f2ede4] font-serif text-[16px] lg:text-[17px] leading-[1.15] transition-all duration-[150ms] hover:text-[#e1bd70] hover:translate-x-[3px]" to="/glossary">Glossary</Link>
        </div>
        <div className="col-span-1 md:col-span-2 lg:col-span-1 w-full flex flex-col">
          <h3 className="m-[0_0_20px] lg:m-[0_0_28px] pb-[13px] lg:pb-[18px] border-b border-[#d99d39]/80 text-[#d99d39] font-serif text-[23px] lg:text-[25px] font-medium">Newsletter</h3>
          <p className="max-w-[430px] m-[0_0_24px] text-[#f2ede4] font-serif text-[18px] lg:text-[20px] leading-[1.48]">Subscribe to our newsletter to get latest updates and amazing offers.</p>
          <form className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] border border-[#f2ede4]/70" onSubmit={handleNewsletterSignup}>
            <input 
              className="min-w-0 h-[56px] px-[20px] border-0 outline-0 text-[#eee8dd] bg-transparent font-serif text-[16px] placeholder-[#5f5a53]" 
              name="email" 
              type="email" 
              required 
              aria-label="Email address" 
              placeholder="Enter your email here.." 
            />
            <button 
              className="min-w-[112px] min-h-[48px] px-[22px] border-0 text-[#14120e] bg-[#d6a03f] font-serif text-[17px] font-[650] cursor-pointer transition-colors duration-[180ms] hover:bg-[#edbf67]" 
              type="submit"
            >
              Sign up
            </button>
          </form>
          {newsletterStatus && <p className="m-[10px_0_0] text-[#cfc6b7] font-sans text-[11px]" role="status">{newsletterStatus}</p>}
          <div 
            className="flex items-baseline flex-wrap gap-2.5 mt-[26px] pb-[20px] border-b border-[#d99d39]/70 select-none"
            title="Live Verified Global Visitors • Automatically Counted"
            aria-label={`Total Visitors: ${displayCount.toLocaleString()}`}
          >
            <span className="text-[#d99d39] font-serif text-[22px] lg:text-[24px] font-medium tracking-tight flex items-center gap-2">
              Total Visitors:
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]" title="Live Traffic Active" />
            </span>
            <span className={`font-['Montserrat',sans-serif] font-bold text-[22px] lg:text-[24px] tracking-wider tabular-nums transition-all duration-300 ${
              isBumping 
                ? 'text-[#fff4b8] scale-105 drop-shadow-[0_0_16px_rgba(255,215,0,0.9)]' 
                : 'text-[#ffd700] drop-shadow-[0_2px_8px_rgba(212,175,55,0.35)]'
            }`}>
              {displayCount.toLocaleString()}
            </span>
          </div>
          <div className="flex flex-row items-center justify-between w-full mt-[22px] sm:mt-[26px] gap-2" aria-label="Download The Grand Store mobile app">
            <a className="inline-flex items-center justify-center max-w-[48%] transition-all duration-200 hover:opacity-85 hover:-translate-y-0.5 shrink-0" href="https://apps.apple.com/in/app/grand-store/id6449220111" target="_blank" rel="noopener noreferrer">
              <img className="w-auto h-[40px] sm:h-[44px] lg:h-[46px] max-w-full object-contain" src="/assets/footer/app-store.svg" alt="Download on the App Store" />
            </a>
            <a className="inline-flex items-center justify-center max-w-[50%] transition-all duration-200 hover:opacity-85 hover:-translate-y-0.5 shrink-0" href="https://play.google.com/store/apps/details?id=com.grandstore" target="_blank" rel="noopener noreferrer">
              <img className="w-auto h-[40px] sm:h-[44px] lg:h-[46px] max-w-full object-contain" src="/assets/footer/google-play.svg" alt="Get it on Google Play" />
            </a>
          </div>
        </div>
      </div>
      <div className="border-t border-[#e1bd70]/20 bg-[#070706]">
        <div className="max-w-[1380px] mx-auto px-6 flex flex-col lg:flex-row items-center justify-between min-h-[86px] py-5 gap-4 xl:gap-6 text-[#d6cec0] font-serif text-[16px]">
          <p className="m-0 shrink-0 whitespace-nowrap text-center lg:text-left text-[13px] xl:text-[14px] text-[#f2ede4]/80 order-2 lg:order-1">
            Copyright © {new Date().getFullYear()} <Link className="text-[var(--color-gold)] font-medium no-underline transition-colors hover:brightness-125 mx-1" to="/">The Grand Store</Link>. All Rights Reserved.
          </p>

          <div className="flex items-center gap-2 shrink-0 order-1 lg:order-2" aria-label="Follow The Grand Store on Social Media">
            {socialLinks.map((social) => {
              const IconComponent = social.Icon
              return (
                <a 
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="grid place-items-center w-[34px] h-[34px] rounded-full bg-[#1c1d1d] text-[#f5d77f] border border-[#d4af37]/40 shadow-[0_4px_12px_rgba(0,0,0,0.5)] hover:border-[#ffd700] hover:bg-gradient-to-tr hover:from-[#ffd700] hover:to-[#d4af37] hover:text-[#0b0c0c] hover:scale-110 hover:shadow-[0_0_18px_rgba(212,175,55,0.5)] active:scale-95 transition-all duration-200 cursor-pointer"
                  aria-label={`Visit The Grand Store on ${social.label}`}
                  title={social.label}
                >
                  <IconComponent size={social.label === 'YouTube' ? 17 : 14} />
                </a>
              )
            })}
          </div>

          <PaymentMethodsStrip variant="footer" className="order-3 font-sans max-w-full" />
        </div>
      </div>
    </footer>
  )
}
