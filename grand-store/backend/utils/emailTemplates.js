const { emailLogoHeader } = require('./emailBranding');
const { getOrderDepositReference } = require('./referenceHelper');

const BRAND_COLOR_GOLD = '#c9a35b';
const BRAND_COLOR_DARK = '#050505';
const BRAND_COLOR_LIGHT = '#f5f5f5';

const formatRand = (amount) => `R ${Number(amount || 0).toFixed(2)}`;

const generateEmailTemplate = (title, content, options = {}) => {
  const isLight = Boolean(options && (options.theme === 'light' || options.theme === 'luxury-light'));

  const bodyBg = isLight ? '#f6f4ee' : BRAND_COLOR_DARK;
  const bodyText = isLight ? '#292524' : BRAND_COLOR_LIGHT;
  const containerBg = isLight ? '#ffffff' : '#0a0a0a';
  const containerBorder = isLight ? '#e7e0d4' : '#222';
  const containerShadow = isLight ? 'box-shadow: 0 4px 24px rgba(0,0,0,0.06);' : '';
  const contentColor = isLight ? '#292524' : '#e0e0e0';
  const headingColor = isLight ? '#1c1917' : BRAND_COLOR_GOLD;
  const detailsBg = isLight ? '#faf8f5' : '#111';
  const detailsBorder = isLight ? '#e8e2d8' : '#333';
  const footerBg = isLight ? '#f2ede4' : BRAND_COLOR_DARK;
  const footerBorder = isLight ? '#e7e0d4' : '#222';
  const footerText = isLight ? '#78716c' : '#888';
  const goldAccent = isLight ? '#8c6823' : BRAND_COLOR_GOLD;
  const sigCardBg = isLight ? '#faf8f5' : '#14120f';
  const sigCardBorder = isLight ? '#e8e2d8' : '#3a3022';
  const sigTitle = isLight ? '#1c1917' : '#eee8dd';
  const sigText = isLight ? '#57534e' : '#a39c91';
  const sigLink = isLight ? '#8c6823' : BRAND_COLOR_GOLD;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    * {
      box-sizing: border-box;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    body {
      margin: 0;
      padding: 0;
      width: 100% !important;
      background-color: ${bodyBg};
      color: ${bodyText};
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .email-container {
      width: 100% !important;
      max-width: 600px;
      margin: 0 auto;
      background-color: ${containerBg};
      border: 1px solid ${containerBorder};
      ${containerShadow}
      overflow: hidden;
    }
    .content {
      padding: 30px 22px;
      line-height: 1.6;
      font-size: 14px;
      color: ${contentColor};
    }
    h1, h2, h3 {
      color: ${headingColor};
      font-family: 'Playfair Display', 'Times New Roman', Times, serif;
      font-weight: normal;
      margin-top: 14px;
      margin-bottom: 8px;
    }
    h1 {
      font-size: 24px;
      letter-spacing: 1px;
      margin-bottom: 16px;
    }
    h2 {
      font-size: 20px;
      letter-spacing: 0.5px;
      margin-bottom: 12px;
    }
    h3 {
      font-size: 16px;
      margin-bottom: 10px;
    }
    p {
      margin: 0 0 14px 0;
      line-height: 1.65;
    }
    blockquote {
      border-left: 3px solid ${goldAccent};
      padding: 8px 16px;
      margin: 16px 0;
      background-color: ${isLight ? '#fcfaf6' : '#12100d'};
      color: ${isLight ? '#44403c' : '#ded8ce'};
      font-style: italic;
    }
    ul, ol {
      padding-left: 24px;
      margin: 10px 0 16px 0;
    }
    li {
      margin-bottom: 6px;
    }
    .btn {
      display: inline-block;
      padding: 12px 30px;
      background-color: ${BRAND_COLOR_GOLD};
      color: #050505;
      text-decoration: none;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 1px;
      font-size: 14px;
      margin-top: 20px;
      border-radius: 4px;
    }
    .footer {
      padding: 30px;
      text-align: center;
      background-color: ${footerBg};
      border-top: 1px solid ${footerBorder};
      font-size: 12px;
      color: ${footerText};
      letter-spacing: 0.5px;
    }
    .divider {
      height: 1px;
      background-color: ${isLight ? '#e7e0d4' : '#222'};
      margin: 25px 0;
    }
    .details-box {
      background-color: ${detailsBg};
      border: 1px solid ${detailsBorder};
      padding: 18px 16px;
      margin: 18px 0;
      border-radius: 8px;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .details-box p {
      margin: 5px 0;
    }
    a {
      color: ${goldAccent};
      text-decoration: none;
    }
    @media only screen and (max-width: 600px) {
      .email-container {
        width: 100% !important;
        border-left: none !important;
        border-right: none !important;
      }
      .content {
        padding: 20px 14px !important;
      }
      .details-box {
        padding: 14px 12px !important;
        margin: 14px 0 !important;
      }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; width: 100%; background-color: ${bodyBg}; color: ${bodyText}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
  <div class="email-container" style="width: 100%; max-width: 600px; margin: 0 auto; background-color: ${containerBg}; border: 1px solid ${containerBorder}; ${containerShadow}">
    ${emailLogoHeader()}
    <div class="content" style="padding: 32px 26px; line-height: 1.6; font-size: 14px; color: ${contentColor}; background-color: ${containerBg};">
      ${content}
      <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid ${isLight ? '#e7e0d4' : '#3a3022'}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <p style="margin: 0 0 4px 0; font-size: 13px; color: ${isLight ? '#78716c' : '#a39c91'};">Best Regards,</p>
        <p style="margin: 0 0 12px 0; font-size: 14px; font-weight: 700; color: ${goldAccent}; letter-spacing: 0.5px;">THE GRAND STORE CONCIERGE</p>
        <div style="background-color: ${sigCardBg}; border: 1px solid ${sigCardBorder}; border-radius: 6px; padding: 14px 16px;">
          <p style="margin: 0 0 4px 0; font-size: 12.5px; font-weight: 700; color: ${sigTitle};">NIVARP INTERNATIONAL PTY LTD</p>
          <p style="margin: 0 0 4px 0; font-size: 11.5px; color: ${sigText}; line-height: 1.45;">
            Reg No: 2015/268820/07 &bull; VAT No: 4040275077
          </p>
          <p style="margin: 0 0 6px 0; font-size: 11.5px; color: ${sigText}; line-height: 1.45;">
            Registered Office: 1st Floor, Block E, The Pivot, Montecasino, Fourways, 2191, South Africa
          </p>
          <p style="margin: 0; font-size: 11.5px; color: ${sigLink};">
            Direct Concierge: <a href="tel:+27824967256" style="color: ${sigLink}; text-decoration: none; font-weight: 600;">+27 82 496 7256</a> &bull; 
            Email: <a href="mailto:concierge@grandstoreglobal.com" style="color: ${sigLink}; text-decoration: none; font-weight: 600;">concierge@grandstoreglobal.com</a> &bull; 
            Web: <a href="https://grandstoreglobal.com" style="color: ${sigLink}; text-decoration: none; font-weight: 600;">grandstoreglobal.com</a>
          </p>
        </div>
      </div>
    </div>
    <div class="footer" style="padding: 22px 26px; text-align: center; background-color: ${footerBg}; border-top: 1px solid ${footerBorder}; font-size: 12px; color: ${footerText}; letter-spacing: 0.3px;">
      <p style="margin: 0 0 6px 0; color: ${footerText};">&copy; ${new Date().getFullYear()} The Grand Store (NIVARP INTERNATIONAL PTY LTD). All rights reserved.</p>
      <p style="margin: 0; color: ${footerText};">If you have any questions, please contact our concierge team at <a href="mailto:concierge@grandstoreglobal.com" style="color: ${sigLink}; text-decoration: none; font-weight: 600;">concierge@grandstoreglobal.com</a> or call <a href="tel:+27824967256" style="color: ${sigLink}; text-decoration: none; font-weight: 600;">+27 82 496 7256</a>.</p>
    </div>
  </div>
</body>
</html>
  `;
};

const welcomeEmailTemplate = (name) => {
  const content = `
    <h1>Welcome to The Grand Store!</h1>
    <p>Dear ${name},</p>
    <p>We are absolutely thrilled to welcome you to The Grand Store, your ultimate destination for premium and exclusive products.</p>
    <p>Your account has been successfully created. You can now explore our curated collections, track your orders, and enjoy a seamless luxury shopping experience.</p>
    <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}" class="btn">Start Shopping</a>
  `;
  return generateEmailTemplate('Welcome to The Grand Store', content);
};

const verificationEmailTemplate = (name, verificationLink) => {
  const content = `
    <h1>Verify Your Email Address</h1>
    <p>Dear ${name},</p>
    <p>Thank you for registering at The Grand Store. To complete your registration and secure your account, please verify your email address by clicking the button below.</p>
    <a href="${verificationLink}" class="btn">Verify Email</a>
    <p style="margin-top: 30px; font-size: 14px; color: #888;">If the button doesn't work, you can copy and paste this link into your browser:<br>${verificationLink}</p>
  `;
  return generateEmailTemplate('Verify your email - The Grand Store', content);
};

const passwordResetTemplate = (name, resetUrl) => {
  const content = `
    <h1>Password Reset Request</h1>
    <p>Dear ${name},</p>
    <p>We received a request to reset your password for The Grand Store. If you didn't make this request, you can safely ignore this email.</p>
    <p>To reset your password, please click the button below. This link is valid for 10 minutes.</p>
    <a href="${resetUrl}" class="btn">Reset Password</a>
    <p style="margin-top: 30px; font-size: 14px; color: #888;">If the button doesn't work, you can copy and paste this link into your browser:<br>${resetUrl}</p>
  `;
  return generateEmailTemplate('Password Reset Request - The Grand Store', content);
};

const newsletterWelcomeTemplate = () => {
  const content = `
    <h1>Thank You for Subscribing!</h1>
    <p>Welcome to The Grand Store Newsletter.</p>
    <p>You are now on the list to receive our latest updates, exclusive offers, and invitations to premium events. We promise to only send you the best of what we have to offer.</p>
    <p>Stay tuned for our upcoming curations!</p>
    <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}" class="btn">Visit Our Store</a>
  `;
  return generateEmailTemplate('Welcome to The Grand Store Newsletter', content);
};

const millionaireNewsletterWelcomeTemplate = () => {
  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #d9b768; font-weight: bold; display: block; margin-bottom: 8px;">The Private List</span>
      <h1 style="color: #fffaf0; font-size: 26px; font-family: 'Times New Roman', serif; margin: 0 0 10px 0; letter-spacing: 1px;">WELCOME TO THE COLLECTION</h1>
      <p style="color: #c8bda8; font-size: 15px; margin: 0; line-height: 1.6;">You are now on the private list of the Millionaires Collection.</p>
    </div>

    <div style="background: linear-gradient(145deg, #161310 0%, #0c0a08 100%); border: 1px solid #d9b768; border-radius: 8px; padding: 25px; margin: 25px 0; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
      <p style="color: #fffaf0; font-size: 15px; line-height: 1.7; margin: 0 0 18px 0;">
        As a distinguished subscriber, you will receive priority announcements regarding limited edition sparkling wine vintages, private cellar allocations, and bespoke invitations.
      </p>
      <a href="https://millionairescollection.com/" style="display: inline-block; padding: 12px 28px; background: #7a263c; color: #fffaf0; border: 1px solid #d9b768; font-size: 13px; font-weight: bold; letter-spacing: 2px; text-transform: uppercase; text-decoration: none; border-radius: 4px;">
        Discover The Collection
      </a>
    </div>

    <div style="border-top: 1px solid #222; margin-top: 30px; padding-top: 20px; font-size: 12px; color: #777; text-align: center; line-height: 1.6;">
      <p style="margin: 0;">Millionaires Collection — A Private World of Exceptional Sparkling Wine.</p>
      <p style="margin: 4px 0 0 0;">Strictly 18+. Enjoy responsibly.</p>
    </div>
  `;
  return generateEmailTemplate('Welcome to the Millionaires Collection', content);
};

const cigarNewsletterWelcomeTemplate = () => {
  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #d99a4e; font-weight: bold; display: block; margin-bottom: 8px;">The Connoisseur Circle</span>
      <h1 style="color: #fffaf0; font-size: 26px; font-family: 'Times New Roman', serif; margin: 0 0 10px 0; letter-spacing: 1px;">WELCOME TO MCIGAR CLUB</h1>
      <p style="color: #c8bda8; font-size: 15px; margin: 0; line-height: 1.6;">You are now part of our private cigar aficionado circle.</p>
    </div>

    <div style="background: linear-gradient(145deg, #1b140f 0%, #0d0a08 100%); border: 1px solid #d99a4e; border-radius: 8px; padding: 25px; margin: 25px 0; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
      <p style="color: #fffaf0; font-size: 15px; line-height: 1.7; margin: 0 0 18px 0;">
        You will receive priority access to rare Cuban and New World cigar shipments, limited edition humidor drops, tasting notes, and private lounge invitations.
      </p>
      <a href="https://cigarconnoisseurclub.com/" style="display: inline-block; padding: 12px 28px; background: #8a4b1d; color: #fffaf0; border: 1px solid #d99a4e; font-size: 13px; font-weight: bold; letter-spacing: 2px; text-transform: uppercase; text-decoration: none; border-radius: 4px;">
        Explore The Cigar Vault
      </a>
    </div>

    <div style="border-top: 1px solid #222; margin-top: 30px; padding-top: 20px; font-size: 12px; color: #777; text-align: center; line-height: 1.6;">
      <p style="margin: 0;">Mcigar — The Grand Store Fine Cigars &amp; Accessories.</p>
      <p style="margin: 4px 0 0 0;">Strictly 18+. Cigars are for adult connoisseurs only.</p>
    </div>
  `;
  return generateEmailTemplate('Welcome to Mcigar — The Cigar Connoisseur Club', content);
};


const orderConfirmationTemplate = (order) => {
  const isMongoId = (val) => typeof val === 'string' && /^[0-9a-fA-F]{24}$/.test(val.trim());
  const rawOrderRef = order.orderReference || order.orderNumber || order.orderId;
  const rawInvoiceNo = order.invoiceNumber;
  const orderDateObj = new Date(order.paidAt || order.createdAt || Date.now());
  const orderYear = orderDateObj.getFullYear() || 2026;
  const shortOrderHex = String(order._id || '984201').slice(-6).toUpperCase();

  let orderReference;
  if (rawInvoiceNo && !isMongoId(rawInvoiceNo)) {
    orderReference = String(rawInvoiceNo).replace(/^#+/, '');
  } else if (rawOrderRef && !isMongoId(rawOrderRef)) {
    orderReference = String(rawOrderRef).replace(/^#+/, '');
  } else {
    orderReference = `INV-${orderYear}-${shortOrderHex}`;
  }

  const isPostNet = order.deliveryPreference === 'postnet' || Boolean(order.selectedPostnetStore?.name);
  let courierName;
  if (isPostNet) {
    courierName = `PostNet Store Collection (${order.selectedPostnetStore?.name || 'Local Branch'})`;
  } else if (order.driver?.courierCompany) {
    courierName = order.driver.courierCompany;
    if (order.driver.serviceType) courierName += ` (${order.driver.serviceType})`;
  } else {
    courierName = 'The Courier Guy (Door-to-Door Priority Express)';
  }

  const subTotal = Number(order.subTotal || order.subtotal || 0);
  const shippingCost = Number(order.shippingCost || order.shippingFee || 120);
  const totalPrice = Number(order.totalPrice || order.total || (subTotal + shippingCost));

  // 15% South African VAT calculation (Inclusive)
  const vatAmount = Number(order.vatAmount !== undefined && order.vatAmount > 0 
    ? order.vatAmount 
    : (subTotal > 0 ? (subTotal * (15 / 115)).toFixed(2) : 0));
  const subTotalExclVat = Math.max(0, Number((subTotal - vatAmount).toFixed(2)));

  const customerName = order.guestInfo?.name || order.shippingAddress?.recipientName || order.shippingAddress?.name || order.user?.name || 'Valued Customer';
  const customerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user?.email) || 'On file';
  const customerPhone = order.guestInfo?.phone || order.shippingAddress?.phone || order.shippingAddress?.phoneNumber || (order.user?.phone) || '+27 82 496 7256';

  const itemsList = order.orderItems || order.items || [];
  const itemsHtml = itemsList.map(item => {
    const qty = Number(item.quantity || item.qty || 1);
    const unitPrice = Number(item.price || 0);
    const lineTotal = unitPrice * qty;
    const itemImg = item.image 
      ? `<img src="${item.image}" alt="${item.name}" width="50" height="50" style="width: 50px; height: 50px; object-fit: cover; border-radius: 6px; border: 1px solid #e8e2d8; display: block;" />`
      : '';

    return `
      <tr style="border-bottom: 1px solid #f0eae1;">
        <td style="padding: 14px 8px 14px 0; vertical-align: top;">
          <table border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%;">
            <tr>
              ${itemImg ? `<td style="vertical-align: top; width: 60px; padding-right: 12px;">${itemImg}</td>` : ''}
              <td style="vertical-align: top;">
                <div style="font-weight: 700; color: #1c1917; font-size: 13.5px; line-height: 1.4; margin-bottom: 4px;">${item.name}</div>
                <div style="margin-top: 3px; line-height: 1.3;">
                  ${item.option ? `<span style="display: inline-block; font-size: 11px; color: #57534e; background: #f5f2eb; padding: 2px 8px; border-radius: 4px; border: 1px solid #e5ded3; margin-right: 6px;">${item.option}</span>` : ''}
                  ${item.category ? `<span style="font-size: 11.5px; color: #8c6823; font-weight: 600;">${item.category}</span>` : ''}
                </div>
                <div style="font-size: 12px; color: #78716c; margin-top: 5px;">
                  Quantity: <strong style="color: #1c1917;">${qty}</strong> &times; ${formatRand(unitPrice)}
                </div>
              </td>
            </tr>
          </table>
        </td>
        <td style="padding: 14px 0 14px 8px; text-align: right; vertical-align: top; white-space: nowrap; width: 28%;">
          <div style="font-weight: 700; color: #1c1917; font-size: 14px;">${formatRand(lineTotal)}</div>
        </td>
      </tr>
    `;
  }).join('');

  const content = `
    <!-- TITLE & PAYMENT VERIFIED BADGE -->
    <div style="text-align: center; margin-bottom: 26px;">
      <h1 style="color: #1c1917; font-family: 'Playfair Display', Georgia, serif; font-size: 25px; font-weight: 700; margin: 0 0 6px 0; letter-spacing: 0.5px;">Order &amp; Payment Confirmation</h1>
      <p style="margin: 0; font-size: 13.5px; color: #78716c; letter-spacing: 0.3px;">Official Tax Invoice &amp; Purchase Receipt</p>
      <div style="display: inline-block; margin-top: 12px; padding: 6px 18px; border-radius: 20px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; font-size: 12px; font-weight: 700; letter-spacing: 0.5px;">
        ✓ Payment Verified &amp; Confirmed
      </div>
    </div>

    <!-- GREETING -->
    <p style="margin: 0 0 12px 0; font-size: 14px; color: #292524;">Dear ${customerName},</p>
    <p style="margin: 0 0 16px 0; font-size: 14px; color: #44403c; line-height: 1.6;">
      Thank you for choosing The Grand Store. We are pleased to confirm that your payment for order <strong style="color: #1c1917;">#${orderReference}</strong> has been successfully processed. Your order receipt is itemized below, and an official PDF Tax Invoice issued by <strong>NIVARP INTERNATIONAL PTY LTD</strong> is attached to this email.
    </p>

    <!-- INVOICE METADATA TABLE -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin: 20px 0; background: #faf8f5; border: 1px solid #e8e2d8; border-radius: 8px; font-size: 13px; overflow: hidden;">
      <tr>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #78716c; width: 40%; font-weight: 500;">Invoice Reference:</td>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #8c6823; font-weight: 700; font-family: 'Courier New', Courier, monospace; font-size: 13.5px;">#${orderReference}</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #78716c; font-weight: 500;">Order Date:</td>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #1c1917; font-weight: 600;">${orderDateObj.toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' })}</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #78716c; font-weight: 500;">Payment Method:</td>
        <td style="padding: 10px 14px; border-bottom: 1px solid #ede7dc; color: #1c1917; font-weight: 600;">${order.paymentMethod || 'Instant EFT / Card (PayFast)'}</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; color: #78716c; font-weight: 500;">Logistics &amp; Delivery:</td>
        <td style="padding: 10px 14px; color: #1c1917; font-weight: 600;">${courierName}</td>
      </tr>
    </table>

    <!-- PRODUCT RECEIPT TABLE -->
    <div style="background-color: #ffffff; border: 1px solid #e8e2d8; border-radius: 8px; padding: 20px; margin: 20px 0; box-shadow: 0 2px 10px rgba(0,0,0,0.03);">
      <h3 style="margin: 0 0 14px 0; font-size: 15px; border-bottom: 1.5px solid #e8e2d8; padding-bottom: 10px; color: #8c6823; font-weight: 700; letter-spacing: 0.5px;">
        Itemized Products
      </h3>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <thead>
          <tr style="border-bottom: 1.5px solid #e8e2d8; color: #8c6823; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; background: #fbf9f5;">
            <th style="padding: 9px 8px 9px 6px; text-align: left;">Product Item</th>
            <th style="padding: 9px 6px 9px 8px; text-align: right; white-space: nowrap; width: 28%;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      <!-- FINANCIAL SUMMARY & TAX BREAKDOWN -->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 16px; border-top: 1.5px solid #e8e2d8;">
        <tr>
          <td style="padding: 10px 0 4px; color: #57534e;">Products Subtotal (Excl. VAT):</td>
          <td style="padding: 10px 0 4px; text-align: right; color: #292524; font-weight: 500; white-space: nowrap;">${formatRand(subTotalExclVat)}</td>
        </tr>
        <tr>
          <td style="padding: 5px 0; color: #57534e;">South African VAT (15% Included):</td>
          <td style="padding: 5px 0; text-align: right; color: #8c6823; font-weight: 600; white-space: nowrap;">${formatRand(vatAmount)}</td>
        </tr>
        <tr>
          <td style="padding: 5px 0; color: #292524; font-weight: 600;">Products Subtotal (Incl. VAT):</td>
          <td style="padding: 5px 0; text-align: right; color: #1c1917; font-weight: 600; white-space: nowrap;">${formatRand(subTotal)}</td>
        </tr>
        <tr>
          <td style="padding: 5px 0; color: #57534e;">Shipping &amp; Logistics (${isPostNet ? 'PostNet Branch' : (order.driver?.courierCompany || 'The Courier Guy')}):</td>
          <td style="padding: 5px 0; text-align: right; color: #292524; font-weight: 500; white-space: nowrap;">${shippingCost > 0 ? formatRand(shippingCost) : formatRand(120)}</td>
        </tr>
        ${order.appliedWelcomeDiscount > 0 ? `
        <tr>
          <td style="padding: 5px 0; color: #047857; font-weight: 500;">Welcome Promotion Discount:</td>
          <td style="padding: 5px 0; text-align: right; color: #047857; font-weight: 600; white-space: nowrap;">- ${formatRand(order.appliedWelcomeDiscount)}</td>
        </tr>
        ` : ''}
        ${order.superCoinsDiscount > 0 ? `
        <tr>
          <td style="padding: 5px 0; color: #b45309; font-weight: 500;">Super Coins Redeemed (${order.superCoinsUsed || 0} Coins):</td>
          <td style="padding: 5px 0; text-align: right; color: #b45309; font-weight: 600; white-space: nowrap;">- ${formatRand(order.superCoinsDiscount)}</td>
        </tr>
        ` : ''}
        ${order.importDuties > 0 ? `
        <tr>
          <td style="padding: 5px 0; color: #57534e;">Estimated Import Duties &amp; Customs:</td>
          <td style="padding: 5px 0; text-align: right; color: #292524; font-weight: 500; white-space: nowrap;">${formatRand(order.importDuties + (order.customsFees || 0))}</td>
        </tr>
        ` : ''}
        <tr style="border-top: 2px solid #c9a35b;">
          <td style="padding: 14px 0 4px; font-weight: 700; color: #1c1917; font-size: 14px;">
            Grand Total Paid:
            <div style="font-size: 11px; color: #78716c; font-weight: normal; margin-top: 2px;">Inclusive of all 15% VAT, duties &amp; logistics</div>
          </td>
          <td style="padding: 14px 0 4px; text-align: right; font-weight: 700; color: #8c6823; font-size: 18px; white-space: nowrap;">
            ${formatRand(totalPrice)}
          </td>
        </tr>
      </table>
    </div>

    <!-- DELIVERY / COLLECTION DESTINATION CARD -->
    <div style="background-color: #faf8f5; border: 1px solid #e8e2d8; border-radius: 8px; padding: 18px; margin: 18px 0;">
      <h3 style="margin: 0 0 8px 0; font-size: 14.5px; color: #8c6823; font-weight: 700;">
        ${isPostNet ? '🏬 PostNet Collection Point' : '📍 Delivery Address'}
      </h3>
      ${isPostNet && order.selectedPostnetStore ? `
        <p style="font-size: 14px; font-weight: 700; color: #1c1917; margin: 4px 0;">${order.selectedPostnetStore.name}</p>
        <p style="font-size: 13px; color: #44403c; margin: 2px 0;">${order.selectedPostnetStore.address}</p>
        <p style="font-size: 13px; color: #44403c; margin: 2px 0;">${order.selectedPostnetStore.city || ''} ${order.selectedPostnetStore.postalCode || ''}</p>
        ${order.selectedPostnetStore.telephone ? `<p style="font-size: 12px; color: #78716c; margin: 4px 0;">Branch Tel: ${order.selectedPostnetStore.telephone}</p>` : ''}
      ` : `
        <p style="font-size: 14px; font-weight: 600; color: #1c1917; margin: 4px 0;">${order.shippingAddress?.address || 'Standard Delivery Address'}</p>
        <p style="font-size: 13px; color: #44403c; margin: 2px 0;">${order.shippingAddress?.city || ''}${order.shippingAddress?.postalCode ? ', ' + order.shippingAddress.postalCode : ''}</p>
        <p style="font-size: 13px; color: #44403c; margin: 2px 0;">${order.shippingAddress?.country || 'South Africa'}</p>
      `}
    </div>

    ${order.isGift ? `
    <!-- GIFT DELIVERY CARD -->
    <div style="background-color: #fcfaf6; border: 1px solid #e8e2d8; border-left: 4px solid #c9a35b; border-radius: 8px; padding: 18px; margin: 18px 0;">
      <h3 style="margin: 0 0 8px 0; color: #8c6823; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        🎁 Complimentary Gift Delivery
      </h3>
      ${order.giftRecipientName ? `<p style="margin: 4px 0; font-size: 13px; color: #1c1917;"><strong>Recipient:</strong> ${order.giftRecipientName}</p>` : ''}
      ${order.giftMessage ? `<p style="margin: 8px 0 2px 0; font-size: 13px; color: #44403c; font-style: italic; background: #ffffff; padding: 10px 14px; border-radius: 6px; border: 1px dashed rgba(201, 163, 91, 0.4);">"${order.giftMessage}"</p>` : ''}
    </div>
    ` : ''}

    <!-- NOTIFICATIONS & TRACKING BOX -->
    <div style="background-color: #faf8f5; border: 1px solid #e8e2d8; border-left: 4px solid #c9a35b; border-radius: 8px; padding: 18px; margin: 18px 0;">
      <h3 style="margin: 0 0 8px 0; color: #8c6823; font-size: 14px; font-weight: 700; letter-spacing: 0.5px;">
        📦 Waybill Tracking &amp; Courier Dispatch
      </h3>
      <p style="margin: 0 0 8px 0; font-size: 13px; color: #57534e; line-height: 1.5;">
        Real-time dispatch tracking, SMS delivery PINs, and courier status updates are registered to:
      </p>
      <p style="margin: 3px 0; font-size: 13px; color: #1c1917;">
        ✉️ <strong>Email:</strong> ${customerEmail}
      </p>
      <p style="margin: 3px 0; font-size: 13px; color: #1c1917;">
        📱 <strong>Phone / SMS:</strong> ${customerPhone}
      </p>
    </div>

    <!-- TAX INVOICE ATTACHMENT NOTICE -->
    <div style="background-color: #f0f7ff; border: 1px solid #bae0ff; border-radius: 8px; padding: 14px 16px; margin-top: 20px; font-size: 12.5px; color: #003a8c; line-height: 1.55;">
      📄 <strong>Tax Invoice PDF Attached:</strong> Your formal South African tax invoice (VAT compliant) issued by <strong>NIVARP INTERNATIONAL PTY LTD</strong> is attached to this email. You can retain or print it for your business records and tax clearance.
    </div>
  `;

  return generateEmailTemplate(`Payment Receipt #${orderReference}`, content, { theme: 'light' });
};

const bankTransferInstructionsTemplate = (order, bankDetails = {}) => {
  const depositRef = getOrderDepositReference(order);
  const formattedAmount = formatRand(order.totalPrice);
  const customerName = order.user?.name || order.shippingAddress?.name || order.guestInfo?.name || 'Valued Customer';
  const frontendUrl = process.env.FRONTEND_URL || 'https://grandstoreglobal.com';
  const uploadUrl = order.isGuest
    ? `${frontendUrl}/order-success/${order._id}?token=${order.guestAccessToken || ''}&payment=bank-transfer`
    : `${frontendUrl}/customer/order/${order._id}?payment=bank-transfer`;

  const content = `
    <h1 style="margin-bottom: 8px;">Bank Transfer Instructions</h1>
    <p style="margin-top: 0; color: #a1a1aa; font-size: 14px;">Order Invoice & Deposit Reference: <strong style="color: #ffffff;">${depositRef}</strong></p>
    
    <p>Dear ${customerName},</p>
    <p>Thank you for shopping at The Grand Store. To finalize your order and initiate immediate dispatch, please transfer the exact total to our official banking account below.</p>
    
    <!-- HIGHLIGHTED AMOUNT & SHORT DEPOSIT REFERENCE HERO CARD -->
    <div style="background: linear-gradient(145deg, #161410 0%, #0a0a09 100%); border: 1.5px solid ${BRAND_COLOR_GOLD}; border-radius: 12px; padding: 22px 20px; margin: 24px 0; text-align: center; box-shadow: 0 4px 20px rgba(0,0,0,0.5);">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #a1a1aa; margin-bottom: 4px;">Total Amount Due</div>
      <div style="font-size: 32px; font-weight: 700; color: #ffffff; letter-spacing: 0.5px; margin-bottom: 16px;">
        ${formattedAmount}
      </div>
      
      <div style="background: rgba(201, 163, 91, 0.12); border: 1px dashed ${BRAND_COLOR_GOLD}; border-radius: 8px; padding: 12px 18px; display: inline-block; width: 100%; max-width: 440px; box-sizing: border-box;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: ${BRAND_COLOR_GOLD}; font-weight: 700; margin-bottom: 4px;">
          Your Deposit Reference (Required)
        </div>
        <div style="font-family: 'Courier New', Courier, monospace; font-size: 22px; font-weight: bold; color: #ffffff; letter-spacing: 2px;">
          ${depositRef}
        </div>
        <div style="font-size: 11px; color: #d4d4d8; margin-top: 4px;">
          ⚠️ Please use this exact reference in your banking app to avoid clearance delays.
        </div>
      </div>
    </div>
    
    <!-- BENEFICIARY BANKING DETAILS TABLE -->
    <div class="details-box" style="background-color: #111111; border: 1px solid #262626; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <h3 style="margin-top: 0; margin-bottom: 14px; font-size: 16px; color: ${BRAND_COLOR_GOLD}; border-bottom: 1px solid #222; padding-bottom: 8px;">
        Beneficiary Bank Account Details
      </h3>
      
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 9px 0; color: #888; width: 42%;">Bank Name:</td>
          <td style="padding: 9px 0; color: #fff; font-weight: 600; text-align: right;">${bankDetails.bankName || 'FNB'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Name:</td>
          <td style="padding: 9px 0; color: #fff; font-weight: 600; text-align: right;">${bankDetails.accountName || 'The Grand Store'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Number:</td>
          <td style="padding: 9px 0; color: #fff; font-family: monospace; font-size: 16px; font-weight: 700; text-align: right; letter-spacing: 1px;">${bankDetails.accountNumber || '62000000000'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Branch Code:</td>
          <td style="padding: 9px 0; color: #fff; font-family: monospace; font-weight: 600; text-align: right;">${bankDetails.branchCode || '250655'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Type:</td>
          <td style="padding: 9px 0; color: #fff; text-align: right;">${bankDetails.accountType || 'Business Cheque'}</td>
        </tr>
        ${bankDetails.swiftCode ? `
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">SWIFT Code:</td>
          <td style="padding: 9px 0; color: #fff; font-family: monospace; text-align: right;">${bankDetails.swiftCode}</td>
        </tr>
        ` : ''}
      </table>
    </div>
    
    <!-- 3 SIMPLE STEPS TABLE -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; background-color: #111111; border-radius: 8px; border: 1px solid #27272a; margin: 20px 0; font-size: 13px;">
      <tr>
        <td style="padding: 14px 18px 6px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">
          Next Steps to Finalize Your Order:
        </td>
      </tr>
      <tr>
        <td style="padding: 6px 18px; color: #e4e4e7; line-height: 1.5;">
          <strong style="color: #c9a35b;">1.</strong> Open your preferred South African banking app (FNB, Capitec, Standard Bank, Nedbank, ABSA).
        </td>
      </tr>
      <tr>
        <td style="padding: 6px 18px; color: #e4e4e7; line-height: 1.5;">
          <strong style="color: #c9a35b;">2.</strong> Transfer <strong>${formattedAmount}</strong> using recipient reference: <strong style="color: #ffffff; font-family: monospace;">${depositRef}</strong>.
        </td>
      </tr>
      <tr>
        <td style="padding: 6px 18px 14px; color: #e4e4e7; line-height: 1.5;">
          <strong style="color: #c9a35b;">3.</strong> Tap the button below to upload your Proof of Payment (POP) for priority dispatch.
        </td>
      </tr>
    </table>
    
    <!-- CALL TO ACTION -->
    <div style="text-align: center; margin: 28px 0 16px 0;">
      <a href="${uploadUrl}" style="display: inline-block; background: linear-gradient(135deg, #c9a35b 0%, #b58b38 100%); color: #000000; font-weight: bold; padding: 14px 32px; border-radius: 6px; text-decoration: none; text-transform: uppercase; letter-spacing: 1px; font-size: 13px; box-shadow: 0 4px 14px rgba(201, 163, 91, 0.25);">
        Upload Proof of Payment &rarr;
      </a>
    </div>
    
    <p style="font-size: 12px; color: #777; text-align: center; margin-top: 15px;">
      Alternatively, you can reply directly to this email or send your POP to <a href="mailto:concierge@grandstoreglobal.com" style="color: ${BRAND_COLOR_GOLD}; text-decoration: underline;">concierge@grandstoreglobal.com</a> referencing <strong>${depositRef}</strong>.
    </p>
  `;
  return generateEmailTemplate(`Payment Required - Order ${depositRef}`, content);
};

const eventBankTransferInstructionsTemplate = (booking, event, bankDetails = {}) => {
  const reference = booking.gsReference || (booking._id ? `GS-${String(booking._id).slice(-6).toUpperCase()}` : 'GS-EVENT');
  const formattedAmount = formatRand(booking.totalPrice);
  const frontendUrl = process.env.FRONTEND_URL || 'https://grandstoreglobal.com';
  const uploadUrl = `${frontendUrl}/customer/event-order/${booking._id}?payment=bank-transfer`;

  const content = `
    <h1 style="margin-bottom: 8px;">Event Ticket Bank Transfer</h1>
    <p style="margin-top: 0; color: #a1a1aa; font-size: 14px;">Booking Reference: <strong style="color: #ffffff;">${reference}</strong></p>

    <p>Thank you for reserving tickets for <strong>${event.title}</strong>. Transfer the exact amount below and upload your proof of payment for fast verification.</p>

    <!-- HIGHLIGHTED AMOUNT & SHORT DEPOSIT REFERENCE HERO CARD -->
    <div style="background: linear-gradient(145deg, #161410 0%, #0a0a09 100%); border: 1.5px solid ${BRAND_COLOR_GOLD}; border-radius: 12px; padding: 22px 20px; margin: 24px 0; text-align: center; box-shadow: 0 4px 20px rgba(0,0,0,0.5);">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #a1a1aa; margin-bottom: 4px;">Total Amount Due</div>
      <div style="font-size: 32px; font-weight: 700; color: #ffffff; letter-spacing: 0.5px; margin-bottom: 16px;">
        ${formattedAmount}
      </div>
      
      <div style="background: rgba(201, 163, 91, 0.12); border: 1px dashed ${BRAND_COLOR_GOLD}; border-radius: 8px; padding: 12px 18px; display: inline-block; width: 100%; max-width: 440px; box-sizing: border-box;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: ${BRAND_COLOR_GOLD}; font-weight: 700; margin-bottom: 4px;">
          Your Payment Reference (Required)
        </div>
        <div style="font-family: 'Courier New', Courier, monospace; font-size: 22px; font-weight: bold; color: #ffffff; letter-spacing: 2px;">
          ${reference}
        </div>
        <div style="font-size: 11px; color: #d4d4d8; margin-top: 4px;">
          ⚠️ Please use this exact reference in your banking app so your tickets can be issued immediately.
        </div>
      </div>
    </div>

    <!-- BENEFICIARY BANKING DETAILS TABLE -->
    <div class="details-box" style="background-color: #111111; border: 1px solid #262626; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <h3 style="margin-top: 0; margin-bottom: 14px; font-size: 16px; color: ${BRAND_COLOR_GOLD}; border-bottom: 1px solid #222; padding-bottom: 8px;">
        Beneficiary Bank Account Details
      </h3>
      
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 9px 0; color: #888; width: 42%;">Bank Name:</td>
          <td style="padding: 9px 0; color: #fff; font-weight: 600; text-align: right;">${bankDetails.bankName || 'Standard Bank'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Name:</td>
          <td style="padding: 9px 0; color: #fff; font-weight: 600; text-align: right;">${bankDetails.accountName || 'The Grand Store PTY LTD'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Number:</td>
          <td style="padding: 9px 0; color: #fff; font-family: monospace; font-size: 16px; font-weight: 700; text-align: right; letter-spacing: 1px;">${bankDetails.accountNumber || '0123456789'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Branch Code:</td>
          <td style="padding: 9px 0; color: #fff; font-family: monospace; font-weight: 600; text-align: right;">${bankDetails.branchCode || '051001'}</td>
        </tr>
        <tr style="border-top: 1px solid #1a1a1a;">
          <td style="padding: 9px 0; color: #888;">Account Type:</td>
          <td style="padding: 9px 0; color: #fff; text-align: right;">${bankDetails.accountType || 'Business Cheque'}</td>
        </tr>
      </table>
    </div>

    <!-- CALL TO ACTION -->
    <div style="text-align: center; margin: 30px 0 15px 0;">
      <a href="${uploadUrl}" class="btn" style="display: inline-block; background-color: ${BRAND_COLOR_GOLD}; color: #050505; font-weight: bold; padding: 14px 32px; border-radius: 4px; text-decoration: none; text-transform: uppercase; letter-spacing: 1px; font-size: 14px; min-width: 220px;">
        Upload Proof of Payment
      </a>
    </div>
  `;
  return generateEmailTemplate(`Payment Required - ${reference}`, content);
};

const vendorApprovalTemplate = (name, fee = 0) => {
  const content = `
    <h1>Vendor Application Approved</h1>
    <p>Dear ${name},</p>
    <p>Congratulations! Your application to become a vendor at The Grand Store has been approved.</p>
    
    <div class="details-box">
      <h3 style="margin-top: 0;">Next Steps</h3>
      <p>To activate your storefront and unlock your vendor dashboard, a one-time onboarding fee is required.</p>
      <p><strong style="color: ${BRAND_COLOR_GOLD}">Amount Due:</strong> R${fee}</p>
    </div>
    
    <p>Please log in to complete your payment.</p>
    <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/vendor/dashboard" class="btn">Log In and Pay</a>
  `;
  return generateEmailTemplate('Your Vendor Account is Approved', content);
};

const genericNotificationTemplate = (title, message) => {
  const content = `
    <h1>${title}</h1>
    <p>${message}</p>
  `;
  return generateEmailTemplate(title, content);
};

const hostApplicationApprovalTemplate = (name, username, password, type) => {
  const portalPath = type === 'auction' ? '/host/auction' : '/host/event';
  const featureLabel = type === 'auction' ? 'Auction Host' : 'Event Host';
  
  let credentialsHtml = '';
  if (password) {
    credentialsHtml = `
      <div class="details-box">
        <h3 style="margin-top: 0;">Your Temporary Credentials</h3>
        <p><strong>Username:</strong> ${username}</p>
        <p><strong>Temporary Password:</strong> ${password}</p>
        <p style="font-size: 13px; color: #aaa; margin-top: 10px;">Please change your password after your first login.</p>
      </div>
    `;
  } else {
    credentialsHtml = `
      <div class="details-box">
        <h3 style="margin-top: 0;">Access Granted</h3>
        <p>Your existing account has been upgraded with ${featureLabel} privileges. You can log in using your current credentials.</p>
      </div>
    `;
  }

  const content = `
    <h1>${featureLabel} Application Approved</h1>
    <p>Dear ${name},</p>
    <p>Congratulations! Your application to become a ${featureLabel} at The Grand Store has been approved.</p>
    ${credentialsHtml}
    <p>You can now log in to your portal to manage your listings.</p>
    <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/login" class="btn">Login to Portal</a>
  `;
  return generateEmailTemplate(`Your ${featureLabel} Application is Approved`, content);
};

const hostApplicationRejectionTemplate = (name, type, reason) => {
  const featureLabel = type === 'auction' ? 'Auction Host' : 'Event Host';
  const content = `
    <h1>Update on your ${featureLabel} Application</h1>
    <p>Dear ${name},</p>
    <p>Thank you for your interest in becoming a ${featureLabel} at The Grand Store. After careful consideration, we are unable to approve your application at this time.</p>
    <div class="details-box">
      <p><strong>Reason:</strong> ${reason || 'Not specified'}</p>
    </div>
    <p>If you have any questions, please reach out to our support team.</p>
  `;
  return generateEmailTemplate(`Update on your ${featureLabel} Application`, content);
};

const eventReminderTemplate = (name, eventTitle, eventDate, eventTime, location) => {
  const content = `
    <h1>Upcoming Event Reminder</h1>
    <p>Dear ${name},</p>
    <p>This is a quick reminder that you have tickets for the upcoming event <strong>${eventTitle}</strong>!</p>
    
    <div class="details-box">
      <h3 style="margin-top: 0;">Event Details</h3>
      <p><strong>Date:</strong> ${new Date(eventDate).toLocaleDateString()}</p>
      <p><strong>Time:</strong> ${eventTime}</p>
      <p><strong>Location:</strong> ${location}</p>
    </div>
    
    <p>Please remember to bring your ticket with you.</p>
    <p>We look forward to seeing you there!</p>
  `;
  return generateEmailTemplate(`Reminder: ${eventTitle} is coming up!`, content);
};

const auctionReminderTemplate = (name, auctionTitle, startDate, lotNumber) => {
  const content = `
    <h1>Auction Starting Soon</h1>
    <p>Dear ${name},</p>
    <p>This is a reminder that an auction you are watching or registered for (<strong>${auctionTitle}</strong>) will be starting soon!</p>
    
    <div class="details-box">
      <h3 style="margin-top: 0;">Auction Details</h3>
      <p><strong>Lot Number:</strong> ${lotNumber}</p>
      <p><strong>Start Date:</strong> ${new Date(startDate).toLocaleString()}</p>
    </div>
    
    <p>Make sure to log in early to place your bids and secure this exclusive item.</p>
    <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/auction" class="btn">View Live Auctions</a>
  `;
  return generateEmailTemplate(`Reminder: Auction for ${auctionTitle} is starting soon`, content);
};

const auctionWinTemplate = (name, auctionTitle, lotNumber, winningBid, checkoutUrl, options = {}) => {
  const certRef = options.gsReference || `GS-AUC-LOT${lotNumber}-${Date.now().toString().slice(-6)}`;
  const certDownloadUrl = options.certDownloadUrl || `${checkoutUrl}`;
  const hammerPriceFormatted = Number(winningBid).toLocaleString('en-ZA', { minimumFractionDigits: 2 });
  const currentDate = new Date().toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' });

  const content = `
    <!-- Top Imperial Congratulations Banner -->
    <div style="text-align: center; margin-bottom: 25px;">
      <span style="font-size: 32px; display: block; margin-bottom: 8px;">🏆 ✦ 📜</span>
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 4px; color: #c9a35b; font-weight: bold; display: block; margin-bottom: 6px;">
        Imperial Acquisition Award • The Grand Store
      </span>
      <h1 style="color: #ffffff; font-size: 26px; font-family: 'Times New Roman', serif; margin: 0 0 10px 0; letter-spacing: 1px;">
        Auction Gavel Won: Certificate Awarded
      </h1>
      <p style="color: #a39c91; font-size: 14px; margin: 0; line-height: 1.6;">
        Distinguished Patron <strong>${name || 'Collector'}</strong>, the auction hammer has officially fallen in your favor. Full title and ownership registry have been awarded to your account.
      </p>
    </div>

    <!-- Official Certificate of Acquisition Box -->
    <div style="margin: 25px 0; padding: 25px 20px; background-color: #0b0a08; border: 2px solid #c9a35b; border-radius: 12px; position: relative; box-shadow: 0 15px 45px rgba(0,0,0,0.8);">
      
      <!-- Watermark Background Simulation -->
      <div style="text-align: center; padding-bottom: 15px; border-bottom: 1px solid rgba(201, 163, 91, 0.25);">
        <div style="font-family: 'Times New Roman', serif; font-size: 28px; font-weight: bold; color: rgba(201, 163, 91, 0.18); letter-spacing: 6px; text-transform: uppercase;">
          THE GRAND STORE
        </div>
        <div style="font-size: 9px; letter-spacing: 3px; color: rgba(201, 163, 91, 0.22); text-transform: uppercase; margin-top: 2px;">
          • OFFICIAL VAULT ARCHIVE • CERTIFIED AUTHENTIC PROVENANCE •
        </div>
      </div>

      <!-- Seal and Certificate Heading -->
      <div style="text-align: center; margin: 20px 0 15px 0;">
        <div style="display: inline-block; padding: 5px 16px; border: 1px solid #c9a35b; border-radius: 20px; background: rgba(201, 163, 91, 0.12); color: #f5d77f; font-size: 10px; font-weight: bold; letter-spacing: 2.5px; text-transform: uppercase; margin-bottom: 10px;">
          ✦ OFFICIAL CERTIFICATE OF ACQUISITION ✦
        </div>
        <h2 style="font-family: 'Times New Roman', serif; font-size: 22px; color: #f5d77f; margin: 5px 0; font-weight: normal; letter-spacing: 1px;">
          Certificate of Provenance & Transfer
        </h2>
        <div style="font-family: monospace; font-size: 11px; color: #8c827a; letter-spacing: 1px;">
          REGISTRY REF: ${certRef}
        </div>
      </div>

      <!-- Proclamation Text -->
      <p style="font-family: 'Times New Roman', serif; font-style: italic; text-align: center; color: #ded8ce; font-size: 14px; line-height: 1.6; margin: 15px auto; max-width: 480px;">
        "This instrument certifies that legal title to the singular masterpiece described herein has been transferred to the verified winning patron under South African CPA Section 45 Escrow Trust provisions."
      </p>

      <!-- Specifications Grid -->
      <div style="background-color: #12100d; border: 1px solid #2a251b; border-radius: 8px; padding: 18px; margin: 20px 0;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #8c827a; width: 40%; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Catalogue Lot:</td>
            <td style="padding: 6px 0; color: #f5d77f; font-weight: bold; font-family: monospace;">LOT #${lotNumber}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #8c827a; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Masterpiece Title:</td>
            <td style="padding: 6px 0; color: #ffffff; font-weight: bold;">${auctionTitle}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #8c827a; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Winning Hammer Bid:</td>
            <td style="padding: 6px 0; color: #c9a35b; font-weight: bold; font-size: 16px;">R ${hammerPriceFormatted}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #8c827a; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Recorded Patron:</td>
            <td style="padding: 6px 0; color: #ded8ce; font-weight: bold;">${name}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #8c827a; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Date of Hammer Fall:</td>
            <td style="padding: 6px 0; color: #ded8ce;">${currentDate}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #8c827a; text-transform: uppercase; font-size: 11px; letter-spacing: 1px;">Statutory Escrow:</td>
            <td style="padding: 6px 0; color: #10b981; font-size: 12px;">✓ 100% CPA Section 45 Protected</td>
          </tr>
        </table>
      </div>

      <!-- Signatures Representation -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 20px; text-align: center; border-top: 1px solid #222; padding-top: 15px;">
        <tr>
          <td style="width: 50%; padding: 12px 10px; vertical-align: top;">
            <div style="font-family: 'Times New Roman', serif; font-style: italic; color: #ded8ce; font-size: 15px; margin-bottom: 4px;">
              Julian Vance-Montgomery
            </div>
            <div style="height: 1px; width: 80%; background-color: #c9a35b; margin: 0 auto 4px auto;"></div>
            <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #c9a35b; font-weight: bold;">
              Curator of Acquisitions
            </div>
            <div style="font-size: 9px; color: #777;">Grand Store Vaults</div>
          </td>
          <td style="width: 50%; padding: 12px 10px; vertical-align: top;">
            <div style="font-family: 'Times New Roman', serif; font-style: italic; color: #ded8ce; font-size: 15px; margin-bottom: 4px;">
              Eleanor St. Claire
            </div>
            <div style="height: 1px; width: 80%; background-color: #c9a35b; margin: 0 auto 4px auto;"></div>
            <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #c9a35b; font-weight: bold;">
              Chief Escrow Registrar
            </div>
            <div style="font-size: 9px; color: #777;">CPA Section 45 Division</div>
          </td>
        </tr>
      </table>

      <!-- Attachment Notice Badge -->
      <div style="margin-top: 18px; padding: 10px; background-color: rgba(16, 185, 129, 0.08); border: 1px dashed rgba(16, 185, 129, 0.35); border-radius: 6px; text-align: center;">
        <span style="font-size: 12px; color: #6ee7b7;">
          📎 <strong>Official PDF Attached:</strong> Your high-resolution, print-ready Certificate of Acquisition is attached to this email.
        </span>
      </div>

    </div>

    <!-- Action Buttons -->
    <div style="margin: 30px 0 20px 0; text-align: center;">
      <a href="${checkoutUrl}" style="display: inline-block; background: linear-gradient(135deg, #ffd700 0%, #d4af37 100%); color: #0a0a0a; font-weight: bold; text-decoration: none; padding: 15px 32px; border-radius: 8px; font-size: 13px; letter-spacing: 2px; text-transform: uppercase; box-shadow: 0 6px 25px rgba(212, 175, 55, 0.4); margin: 6px 4px;">
        Complete Vault Settlement & Checkout &rarr;
      </a>
      ${certDownloadUrl ? `
      <a href="${certDownloadUrl}" style="display: inline-block; background-color: #1a1712; color: #f5d77f; border: 1px solid #c9a35b; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; margin: 6px 4px;">
        📜 Download PDF Certificate
      </a>
      ` : ''}
    </div>

    <p style="font-size: 12px; color: #777; text-align: center; margin-top: 25px; line-height: 1.5;">
      In compliance with the South African Consumer Protection Act, all auction acquisitions must be settled within the statutory window. For white-glove logistics assistance, contact curatorial@grandstoreglobal.com.
    </p>
  `;
  return generateEmailTemplate(`Official Certificate of Acquisition: ${auctionTitle}`, content);
};

const bulkNewsletterTemplate = (subject, htmlContent) => {
  return generateEmailTemplate(subject, htmlContent);
};

const cleanStandardEmailTemplate = (subject, htmlContent) => {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject || 'The Grand Store'}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #ffffff !important;
      color: #1a1a1a !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      font-size: 15px;
      line-height: 1.65;
    }
    .email-wrapper {
      width: 100% !important;
      background-color: #ffffff !important;
      padding: 24px 16px;
    }
    .email-container {
      max-width: 620px;
      margin: 0 auto;
      background-color: #ffffff !important;
      color: #1a1a1a !important;
    }
    h1, h2, h3, h4 {
      color: #111111 !important;
      font-family: inherit;
      font-weight: 600;
      margin-top: 18px;
      margin-bottom: 8px;
    }
    h1 { font-size: 23px; }
    h2 { font-size: 19px; }
    h3 { font-size: 16px; }
    p {
      margin: 0 0 14px 0;
      line-height: 1.65;
      color: #222222 !important;
    }
    a {
      color: #b38628;
      text-decoration: underline;
    }
    blockquote {
      border-left: 3px solid #c9a35b;
      margin: 14px 0;
      padding: 8px 14px;
      background: #faf8f5;
      color: #444444;
      font-style: italic;
    }
    ul, ol {
      padding-left: 22px;
      margin: 10px 0 14px 0;
    }
    li {
      margin-bottom: 6px;
      color: #222222 !important;
    }
    hr {
      border: 0;
      border-top: 1px solid #e5e5e5;
      margin: 20px 0;
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; color: #1a1a1a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <div class="email-wrapper" style="width: 100%; background-color: #ffffff; padding: 24px 16px;">
    <div class="email-container" style="max-width: 620px; margin: 0 auto; background-color: #ffffff; color: #1a1a1a; font-size: 15px; line-height: 1.65;">
      ${htmlContent}
    </div>
  </div>
</body>
</html>
  `.trim();
};

const birthdayCelebrationEmailTemplate = ({
  name,
  discountEnabled = true,
  discountPercent = 15,
  promoCode = 'BDAY-LUXURY15',
  customMessage = '',
  storeUrl = process.env.CLIENT_URL || 'http://localhost:5173'
}) => {
  const celebrationMessage = customMessage || 'To commemorate another distinguished year, we invite you to indulge in South Africa’s finest reserve vintages, rare single malts, and hand-rolled artisanal cigars.';

  const discountBlock = discountEnabled ? `
    <div style="margin: 30px 0; padding: 25px; background: linear-gradient(145deg, #161410 0%, #0d0c0a 100%); border: 1px solid #c9a35b; border-radius: 12px; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #c9a35b; font-weight: bold; display: block; margin-bottom: 8px;">Exclusive Birthday Privilege</span>
      <h2 style="font-family: 'Times New Roman', serif; font-size: 36px; color: #fff; margin: 0 0 8px 0; font-weight: normal; letter-spacing: 1px;">${discountPercent}% OFF</h2>
      <p style="font-size: 13px; color: #a0998f; margin: 0 0 18px 0;">Use the private code below at checkout on your next luxury order.</p>
      <div style="display: inline-block; padding: 12px 28px; background: #000; border: 1px dashed #c9a35b; border-radius: 8px; font-family: monospace; font-size: 20px; font-weight: bold; color: #f5d77f; letter-spacing: 3px;">
        ${promoCode}
      </div>
      <p style="font-size: 11px; color: #777; margin: 12px 0 0 0; text-transform: uppercase; letter-spacing: 1px;">Valid for 30 days from your birthday</p>
    </div>
  ` : `
    <div style="margin: 25px 0; padding: 20px; background: #12100d; border-left: 3px solid #c9a35b; border-radius: 4px;">
      <p style="font-style: italic; color: #d0c8be; margin: 0; font-size: 15px;">
        "May your year ahead be as exceptional and refined as the rare vintages resting in our private reserve."
      </p>
    </div>
  `;

  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <span style="font-size: 32px;">🍾 🥂 ✦</span>
      <h1 style="color: #c9a35b; font-size: 28px; font-family: 'Times New Roman', serif; margin: 15px 0 5px 0; letter-spacing: 1px;">Happy Birthday, ${name || 'Valued Member'}!</h1>
      <p style="color: #8c827a; font-size: 13px; text-transform: uppercase; letter-spacing: 2px; margin: 0;">A Celebration of Distinction</p>
    </div>

    <p style="font-size: 16px; line-height: 1.7; color: #ded8ce; margin-bottom: 20px;">
      On behalf of everyone at <strong>The Grand Store</strong>, we wish you a joyous and memorable birthday filled with fine company and unforgettable moments.
    </p>

    <p style="font-size: 15px; line-height: 1.7; color: #b8b0a4;">
      ${celebrationMessage}
    </p>

    ${discountBlock}

    <div style="margin: 35px 0 25px 0; text-align: center;">
      <a href="${storeUrl}" style="display: inline-block; background: linear-gradient(135deg, #c9a35b 0%, #e5a93c 100%); color: #0a0a0a; font-weight: bold; text-decoration: none; padding: 16px 36px; border-radius: 8px; font-size: 13px; letter-spacing: 2px; text-transform: uppercase; box-shadow: 0 4px 20px rgba(201, 163, 91, 0.4);">
        Celebrate with The Grand Store &rarr;
      </a>
    </div>

    <div style="border-top: 1px solid #222; margin-top: 35px; padding-top: 20px; font-size: 12px; color: #666; text-align: center; line-height: 1.6;">
      <p style="margin: 0;">You are receiving this birthday greeting as a registered member of The Grand Store.</p>
      <p style="margin: 4px 0 0 0;">Strictly 18+ for wine, spirits, and tobacco products. Enjoy responsibly.</p>
    </div>
  `;

  return generateEmailTemplate(`Happy Birthday from The Grand Store! 🥂`, content);
};

const eventTicketConfirmationTemplate = ({ booking, event, user, qrCodeDataUrl, qrCodeCid }) => {
  const eventDateFormatted = new Date(event.date).toLocaleDateString('en-ZA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const qrImageSrc = qrCodeCid || 'cid:ticketqrcode';

  const content = `
    <div style="text-align: center; margin-bottom: 30px;">
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #c9a35b; font-weight: bold; display: block; margin-bottom: 6px;">Official Access Pass</span>
      <h1 style="color: #c9a35b; font-size: 26px; font-family: 'Times New Roman', serif; margin: 0 0 10px 0; letter-spacing: 1px;">VIP EVENT TICKET CONFIRMED</h1>
      <p style="color: #a0998f; font-size: 14px; margin: 0;">Dear ${user?.name || 'Grand Member'}, your reservation is active and secured with The Grand Store Vault.</p>
    </div>

    <!-- TICKET PASS CARD -->
    <div style="background: linear-gradient(145deg, #14120e 0%, #0d0c0a 100%); border: 2px solid #c9a35b; border-radius: 12px; padding: 25px; margin: 25px 0; box-shadow: 0 10px 30px rgba(0,0,0,0.6);">
      <div style="border-bottom: 1px dashed rgba(201, 163, 91, 0.4); padding-bottom: 18px; margin-bottom: 20px; text-align: center;">
        <span style="font-size: 10px; color: #c9a35b; text-transform: uppercase; letter-spacing: 2px; font-weight: bold;">Grand Store Private Reserve Experience</span>
        <h2 style="color: #ffffff; font-size: 22px; font-family: 'Times New Roman', serif; margin: 8px 0 0 0;">${event.title}</h2>
      </div>

      <!-- EVENT METRICS -->
      <table style="width: 100%; margin-bottom: 20px; font-size: 14px; border-collapse: collapse;">
        <tr>
          <td style="padding: 8px 0; color: #888; width: 35%;">DATE:</td>
          <td style="padding: 8px 0; color: #ffffff; font-weight: bold;">${eventDateFormatted}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">TIME:</td>
          <td style="padding: 8px 0; color: #ffffff; font-weight: bold;">${event.startTime || '18:00 Doors Open'}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">VENUE:</td>
          <td style="padding: 8px 0; color: #ffffff; font-weight: bold;">${event.location || 'The Grand Store Private Cellars'}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">PASS TIER:</td>
          <td style="padding: 8px 0; color: #f5d77f; font-weight: bold;">${booking.ticketType} &times; ${booking.quantity}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">TICKET ID:</td>
          <td style="padding: 8px 0; color: #f5d77f; font-family: monospace; font-size: 15px; font-weight: bold;">${booking.ticketId}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">TOTAL PAID:</td>
          <td style="padding: 8px 0; color: #4ade80; font-weight: bold; font-size: 16px;">R ${Number(booking.totalPrice || 0).toLocaleString('en-ZA')}</td>
        </tr>
      </table>

      <!-- REAL QR CODE CONTAINER -->
      <div style="background-color: #050505; border: 1px solid rgba(201,163,91,0.3); border-radius: 8px; padding: 20px; text-align: center; margin-top: 15px;">
        <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #c9a35b; margin: 0 0 14px 0; font-weight: bold;">Official Cellar Admission QR</p>
        <div style="display: inline-block; padding: 8px; background-color: #ffffff; border: 3px solid #c9a35b; border-radius: 10px;">
          <img src="${qrImageSrc}" alt="VIP Ticket QR Code" width="180" height="180" style="display: block; width: 180px; height: 180px; margin: 0 auto; border: 0;" />
        </div>
        <p style="font-size: 12px; color: #ccc; margin: 12px 0 0 0; font-weight: 500;">Present this QR code on arrival for instant white-glove cellar admission.</p>
        <p style="font-size: 11px; color: #c9a35b; margin: 6px 0 0 0;">✨ Your official printable VIP Pass PDF is attached to this email.</p>
      </div>
    </div>

    <!-- NOTICE -->
    <div style="background-color: #12100d; border-left: 3px solid #c9a35b; padding: 16px; margin: 25px 0; font-size: 13px; color: #c2bbb0; line-height: 1.6;">
      <strong>Cellar Protocol:</strong> Tasting experiences commence promptly. Strictly 18+ for entry. Smart elegant attire recommended.
    </div>

    <div style="text-align: center; margin-top: 30px;">
      <p style="font-size: 12px; color: #666; margin: 0;">The Grand Store • South Africa's Premier Fine Wine, Spirits & Tobacco Merchant</p>
    </div>
  `;

  return generateEmailTemplate(`Your VIP Event Ticket Pass - ${event.title}`, content);
};


const adminOrderMessageEmailTemplate = ({
  customerName,
  orderReference,
  message,
  type = 'info',
  storeUrl = 'https://grandstoreglobal.com'
}) => {
  const badgeConfig = {
    emergency: { text: '🚨 Critical Priority Notice', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.4)', color: '#f87171' },
    stock_issue: { text: '📦 Stock & Fulfilment Advisory', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.4)', color: '#fbbf24' },
    warning: { text: '⚠️ Delivery Notice', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.4)', color: '#fbbf24' },
    info: { text: '✨ Concierge Update', bg: 'rgba(201, 151, 66, 0.15)', border: 'rgba(201, 151, 66, 0.4)', color: '#f5c242' }
  };
  const badge = badgeConfig[type] || badgeConfig.info;

  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <h1 style="margin-bottom: 6px;">Order Advisory Notice</h1>
      <p style="margin: 0; font-size: 14px; color: #a0a0a0;">Regarding your order #${orderReference}</p>
      <div style="display: inline-block; margin-top: 10px; padding: 5px 16px; border-radius: 20px; background: ${badge.bg}; border: 1px solid ${badge.border}; color: ${badge.color}; font-size: 12px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase;">
        ${badge.text}
      </div>
    </div>

    <p>Dear ${customerName || 'Valued Customer'},</p>
    <p>Our concierge team has an important message regarding your purchase of order <strong>#${orderReference}</strong>:</p>

    <div style="background-color: #12100e; border: 1px solid ${BRAND_COLOR_GOLD}55; border-left: 4px solid ${badge.color}; padding: 20px; margin: 25px 0; border-radius: 6px;">
      <p style="font-size: 15px; line-height: 1.6; color: #fff; margin: 0; white-space: pre-line;">${message}</p>
    </div>

    <p style="font-size: 14px; color: #aaa;">You can also view this live update and track your order anytime directly inside your <a href="${storeUrl}/customer/orders" style="color: ${BRAND_COLOR_GOLD}; font-weight: bold;">My Orders</a> dashboard.</p>
    <div style="text-align: center; margin-top: 25px;">
      <a href="${storeUrl}/customer/orders" class="btn">View My Orders</a>
    </div>
  `;

  return generateEmailTemplate(`Important Update regarding Order #${orderReference}`, content);
};

const giftOrderAdminNotificationTemplate = (order) => {
  const orderRef = order.invoiceNumber || order.orderId || order._id;
  const buyerName = order.guestInfo?.name || order.shippingAddress?.name || (order.user && order.user.name) || 'Customer';
  const buyerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user && order.user.email) || 'N/A';
  const buyerPhone = order.guestInfo?.phone || order.shippingAddress?.phone || order.shippingAddress?.phoneNumber || (order.user && order.user.phone) || 'N/A';
  const recipientName = order.giftRecipientName || 'Not Specified';
  const giftMessage = order.giftMessage || 'No personal message provided';
  const isPostNet = order.deliveryPreference === 'postnet' || Boolean(order.selectedPostnetStore);
  const items = order.orderItems || order.items || [];

  const itemsList = items.map(it => {
    const supplierName = it.supplierName || it.vendorName || it.storeName || (it.vendorId ? 'Verified Partner Estate' : 'Grand Store Vault');
    const supplierLink = it.supplierUrl
      ? ` (<a href="${it.supplierUrl}" target="_blank" style="color: ${BRAND_COLOR_GOLD}; text-decoration: underline;">Source</a>)`
      : '';
    return `
    <li style="margin-bottom: 6px; color: #ddd;">
      <strong>${Number(it.quantity || it.qty || 1)}x</strong> ${it.name} ${it.option ? `(${it.option})` : ''} - ${formatRand(it.price || 0)}
      <div style="font-size: 11px; color: #a1a1aa; margin-top: 2px;">Supplier: <strong style="color: #e4e4e7;">${supplierName}</strong>${supplierLink}</div>
    </li>
  `;
  }).join('');

  const destinationHtml = isPostNet && order.selectedPostnetStore ? `
    <p style="margin: 3px 0; color: #fff;"><strong>PostNet Branch:</strong> ${order.selectedPostnetStore.name}</p>
    <p style="margin: 3px 0; color: #bbb;">${order.selectedPostnetStore.address}</p>
    <p style="margin: 3px 0; color: #bbb;">${order.selectedPostnetStore.city || ''} ${order.selectedPostnetStore.postalCode || ''}</p>
  ` : `
    <p style="margin: 3px 0; color: #fff;">${order.shippingAddress?.address || 'Address on file'}</p>
    <p style="margin: 3px 0; color: #bbb;">${order.shippingAddress?.city || ''}, ${order.shippingAddress?.postalCode || ''}</p>
    <p style="margin: 3px 0; color: #bbb;">${order.shippingAddress?.country || 'South Africa'}</p>
  `;

  const content = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h1 style="color: ${BRAND_COLOR_GOLD}; margin-bottom: 4px;">🎁 Special Gift Order Alert</h1>
      <p style="color: #bbb; font-size: 14px; margin: 0;">Order #${orderRef} requires luxury gift wrapping and card enclosure</p>
    </div>

    <div class="details-box" style="border-left: 4px solid #f59e0b; background: #18140c; margin-bottom: 20px;">
      <h3 style="margin-top: 0; color: ${BRAND_COLOR_GOLD}; font-size: 15px; text-transform: uppercase; letter-spacing: 1px;">
        🎁 Gift Recipient & Message Card
      </h3>
      <p style="font-size: 14px; margin: 6px 0; color: #fff;">
        <strong>Recipient Name:</strong> <span style="color: #fcd34d; font-weight: bold; font-size: 15px;">${recipientName}</span>
      </p>
      <div style="margin-top: 10px; background: #0c0a06; padding: 14px; border-radius: 6px; border: 1px dashed rgba(201, 163, 91, 0.4);">
        <div style="font-size: 11px; text-transform: uppercase; color: #888; letter-spacing: 1px; margin-bottom: 5px;">Personalized Card Message to Print / Handwrite:</div>
        <div style="font-size: 14px; color: #fff; font-style: italic; line-height: 1.5;">"${giftMessage}"</div>
      </div>
    </div>

    <div class="details-box" style="margin-bottom: 20px;">
      <h3 style="margin-top: 0; font-size: 14px; color: #aaa; text-transform: uppercase; letter-spacing: 1px;">
        Buyer / Billing Customer
      </h3>
      <p style="margin: 3px 0; color: #eee;"><strong>Name:</strong> ${buyerName}</p>
      <p style="margin: 3px 0; color: #eee;"><strong>Email:</strong> ${buyerEmail}</p>
      <p style="margin: 3px 0; color: #eee;"><strong>Phone:</strong> ${buyerPhone}</p>
      <p style="margin: 3px 0; color: #eee;"><strong>Payment Method:</strong> ${order.paymentMethod || 'Instant Card / EFT'}</p>
      <p style="margin: 3px 0; color: #eee;"><strong>Payment Status:</strong> <span style="color: ${order.isPaid ? '#10b981' : '#f59e0b'}; font-weight: bold;">${order.isPaid ? 'PAID' : 'PENDING'}</span></p>
    </div>

    <div class="details-box" style="margin-bottom: 20px;">
      <h3 style="margin-top: 0; font-size: 14px; color: #aaa; text-transform: uppercase; letter-spacing: 1px;">
        Delivery Destination
      </h3>
      ${destinationHtml}
    </div>

    <div class="details-box" style="margin-bottom: 25px;">
      <h3 style="margin-top: 0; font-size: 14px; color: #aaa; text-transform: uppercase; letter-spacing: 1px;">
        Items in this Gift Parcel
      </h3>
      <ul style="padding-left: 20px; margin: 5px 0;">
        ${itemsList}
      </ul>
      <p style="margin-top: 10px; font-size: 14px; color: ${BRAND_COLOR_GOLD}; font-weight: bold;">
        Order Total: ${formatRand(order.totalPrice || order.total || 0)}
      </p>
    </div>

    <div style="text-align: center;">
      <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/admin/orders/${order._id}" class="btn" style="background: linear-gradient(135deg, #c9a35b 0%, #b58b38 100%); color: #000; font-weight: bold;">
        Open Order in Admin Portal
      </a>
    </div>
  `;

  return generateEmailTemplate(`Gift Order Alert #${orderRef}`, content);
};

// ============================================================================
// COMPREHENSIVE AUTOMATED ADMIN ORDER NOTIFICATION TEMPLATE
// Fully aligned with client specification:
// - Local vs International Order Identification
// - 1. Order Information
// - 2. Customer Details
// - 3. Delivery Information
// - 4. Order Summary (Itemized)
// - 5. Payment Summary
// - 6. Order Processing & Logistics
// - PDF Invoice Attachment notice & Direct Admin Access
// ============================================================================
const orderReceivedAdminNotificationTemplate = (order, paymentMethod = 'Online Gateway', notificationType = 'received') => {
  const orderRef = order.invoiceNumber || order.orderId || order._id;
  const buyerName = order.guestInfo?.name || order.shippingAddress?.name || order.shippingAddress?.fullName || (order.user && order.user.name) || 'Customer';
  const buyerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user && order.user.email) || 'N/A';
  const buyerPhone = order.guestInfo?.phone || order.shippingAddress?.phone || order.shippingAddress?.phoneNumber || (order.user && order.user.phone) || 'N/A';

  const destCountry = (order.shippingAddress?.country || 'South Africa').trim();
  const isLocal = ['south africa', 'za', 'rsa'].includes(destCountry.toLowerCase());
  const orderCategory = (order.orderItems || []).some(it => it.category?.toLowerCase()?.includes('cigar'))
    ? 'Fine Cigars & Luxury Accoutrements'
    : 'Fine Wine, Rare Spirits & Luxury Consignments';
  const originCountry = 'South Africa (Stellenbosch / Franschhoek / Western Cape)';
  const destinationDisplay = isLocal ? 'South Africa (Domestic)' : destCountry;

  // Date formatted to SAST (Africa/Johannesburg)
  let orderDateStr = '';
  try {
    orderDateStr = new Date(order.createdAt || Date.now()).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }) + ' SAST';
  } catch (dErr) {
    orderDateStr = new Date(order.createdAt || Date.now()).toLocaleString('en-ZA') + ' SAST';
  }

  const isPaid = Boolean(order.isPaid || order.paymentStatus === 'Paid');
  const paymentStatusDisplay = isPaid ? 'Paid' : (order.paymentStatus || 'Pending Clearance');
  const paymentMethodDisplay = order.paymentMethod || paymentMethod || 'Online (PayFast)';

  let depositRef = order.depositReference;
  try {
    if (!depositRef && typeof getOrderDepositReference === 'function') {
      depositRef = getOrderDepositReference(order);
    }
  } catch (e) {
    depositRef = order.invoiceNumber || order.orderId || String(order._id);
  }
  const paymentRefDisplay = order.transactionId || depositRef || order.payfastPaymentId || orderRef;

  const isPostNet = order.deliveryPreference === 'postnet' || Boolean(order.selectedPostnetStore?.name);
  const streetAddress = order.shippingAddress?.address || 'Address on file';
  const suburb = order.shippingAddress?.suburb || order.shippingAddress?.city || 'N/A';
  const city = order.shippingAddress?.city || 'N/A';
  const province = order.shippingAddress?.province || order.shippingAddress?.state || 'N/A';
  const postalCode = order.shippingAddress?.postalCode || 'N/A';
  const deliveryInstructions = isPostNet && order.selectedPostnetStore
    ? `PostNet Branch Collection: ${order.selectedPostnetStore.name} (${order.selectedPostnetStore.address || ''})`
    : (order.deliveryInstructions || order.notes || (order.isGift ? `Gift Order: "${order.giftMessage || ''}"` : 'Standard Door Delivery'));

  const items = order.orderItems || order.items || [];
  const itemsHtml = items.map((it, idx) => {
    const qty = Number(it.quantity || it.qty || 1);
    const unitPrice = Number(it.price || 0);
    const lineTotal = qty * unitPrice;
    const vendorName = it.supplierName || it.vendorName || it.storeName || (it.vendorId ? 'Verified Partner Estate' : 'Grand Store Vault');
    const supplierLinkHtml = it.supplierUrl
      ? ` <a href="${it.supplierUrl}" target="_blank" style="color: #c9a35b; text-decoration: underline;">(Source)</a>`
      : '';
    const brandName = it.brand || it.producer || (it.name?.split(' ')?.[0] || 'The Grand Store');

    return `
      <tr style="border-bottom: 1px solid #222222;">
        <td style="padding: 10px 8px; color: #ffffff; font-weight: 500; vertical-align: top;">
          <div style="font-size: 13px; font-weight: bold; color: #ffffff;">${it.name}</div>
          ${it.option ? `<div style="font-size: 11px; color: #a1a1aa; margin-top: 2px;">Option/Vintage: ${it.option}</div>` : ''}
          <div style="font-size: 11px; color: #888888; margin-top: 2px;">
            Brand: <span style="color: #c9a35b;">${brandName}</span> &bull; Supplier: <span style="color: #e4e4e7; font-weight: 600;">${vendorName}</span>${supplierLinkHtml}
          </div>
        </td>
        <td style="padding: 10px 8px; color: #ffffff; text-align: center; font-weight: bold; vertical-align: top; font-size: 13px;">
          ${qty}
        </td>
        <td style="padding: 10px 8px; color: #d4d4d8; text-align: right; vertical-align: top; font-size: 13px; white-space: nowrap;">
          ${formatRand(unitPrice)}
        </td>
        <td style="padding: 10px 8px; color: #c9a35b; text-align: right; font-weight: bold; vertical-align: top; font-size: 13px; white-space: nowrap;">
          ${formatRand(lineTotal)}
        </td>
      </tr>
    `;
  }).join('');

  // Financial calculations
  const totalOrder = Number(order.totalPrice || order.total || 0);
  const shippingCost = Number(order.shippingCost || order.shippingFee || 0);
  const productsSubtotal = Math.max(0, totalOrder - shippingCost);
  const vatAmount = Number(order.vatAmount || (productsSubtotal > 0 ? (productsSubtotal * (15 / 115)).toFixed(2) : 0));
  const subTotalExclVat = Math.max(0, Number((productsSubtotal - vatAmount).toFixed(2)));
  const discounts = Number(order.discount || order.appliedWelcomeDiscount || order.superCoinsDiscount || 0);

  // Vendor & Courier logistics summary
  const vendorNamesSet = new Set();
  items.forEach(it => {
    const vName = it.supplierName || it.vendorName || it.storeName || (it.vendorId ? 'Verified Partner Estate' : 'The Grand Store Vault');
    vendorNamesSet.add(vName);
  });
  const assignedVendors = Array.from(vendorNamesSet).join(', ') || 'The Grand Store Vault Direct';
  const courierMethod = isPostNet
    ? `PostNet Store Collection (${order.selectedPostnetStore?.name || 'Local Branch'})`
    : (order.driver?.courierCompany ? `${order.driver.courierCompany} (${order.driver.serviceType || 'Priority Express'})` : 'Aramex South Africa (Insured Door-to-Door)');

  const statusBadge = isPaid
    ? `<span style="display: inline-block; padding: 4px 14px; border-radius: 14px; background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; color: #34d399; font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">✓ PAYMENT CONFIRMED</span>`
    : `<span style="display: inline-block; padding: 4px 14px; border-radius: 14px; background: rgba(245, 158, 11, 0.15); border: 1px solid #f59e0b; color: #fbbf24; font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">⏳ AWAITING PAYMENT (${paymentMethodDisplay})</span>`;

  const headerTitle = notificationType === 'paid'
    ? '💰 Order Payment Confirmed'
    : '🔔 New Store Order Received';
  const headerSubtitle = notificationType === 'paid'
    ? `Official Payment Clearance & Dispatch Docket for Order #${orderRef}`
    : `New Order Placed via Checkout - Order #${orderRef}`;

  const content = `
    <!-- TOP HEADER -->
    <div style="text-align: center; margin-bottom: 22px;">
      <h1 style="color: ${BRAND_COLOR_GOLD}; margin-bottom: 4px; font-size: 24px;">${headerTitle}</h1>
      <p style="color: #bbb; font-size: 14px; margin: 0 0 10px 0;">${headerSubtitle}</p>
      ${statusBadge}
    </div>

    <!-- CLASSIFICATION: LOCAL VS INTERNATIONAL HIGHLIGHT BANNER -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 20px; background: ${isLocal ? '#07170f' : '#0a1322'}; border: 1.5px solid ${isLocal ? '#10b981' : '#3b82f6'}; border-radius: 8px;">
      <tr>
        <td style="padding: 14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="width: 32px; vertical-align: top; font-size: 22px; line-height: 1;">
                ${isLocal ? '🇿🇦' : '🌍'}
              </td>
              <td style="vertical-align: top; padding-left: 10px;">
                <div style="font-size: 13px; font-weight: bold; color: ${isLocal ? '#34d399' : '#60a5fa'}; text-transform: uppercase; letter-spacing: 1px;">
                  ORDER CLASSIFICATION: ${isLocal ? 'LOCAL SOUTH AFRICA ORDER (DOMESTIC)' : 'INTERNATIONAL EXPORT ORDER'}
                </div>
                <div style="font-size: 12px; color: #d4d4d8; margin-top: 4px; line-height: 1.4;">
                  <strong>Order Category:</strong> ${orderCategory}<br>
                  <strong>Country of Origin:</strong> ${originCountry}<br>
                  <strong>Destination Country:</strong> <span style="color: #ffffff; font-weight: bold;">${destinationDisplay}</span>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <p style="font-size: 13px; color: #ddd; margin: 0 0 16px 0;">
      Dear Grandstore Admin,<br>
      A new order has been successfully placed on Grandstore. Please find the complete order details below for your attention and processing.
    </p>

    <!-- SECTION 1: ORDER INFORMATION -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 18px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        1. ORDER INFORMATION
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888; width: 38%;">Order Number:</td>
          <td style="padding: 8px 14px; color: ${BRAND_COLOR_GOLD}; font-weight: bold; font-family: monospace;">#${orderRef}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Order Date & Time:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${orderDateStr}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Order Status:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-weight: 600;">${order.orderStatus || order.status || (isPaid ? 'Processing / Ready for Dispatch' : 'New / Awaiting Payment')}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Payment Status:</td>
          <td style="padding: 8px 14px; color: ${isPaid ? '#34d399' : '#fbbf24'}; font-weight: bold;">${paymentStatusDisplay}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Payment Method:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${paymentMethodDisplay}</td>
        </tr>
        <tr>
          <td style="padding: 8px 14px; color: #888888;">Payment Reference:</td>
          <td style="padding: 8px 14px; color: #e4e4e7; font-family: monospace;">${paymentRefDisplay}</td>
        </tr>
      </table>
    </div>

    <!-- SECTION 2: CUSTOMER DETAILS -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 18px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        2. CUSTOMER DETAILS
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888; width: 38%;">Customer Name:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-weight: 600;">${buyerName}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Email Address:</td>
          <td style="padding: 8px 14px; color: #60a5fa;"><a href="mailto:${buyerEmail}" style="color: #60a5fa; text-decoration: none;">${buyerEmail}</a></td>
        </tr>
        <tr>
          <td style="padding: 8px 14px; color: #888888;">Contact Number:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-weight: 600;">
            <a href="tel:${buyerPhone}" style="color: #ffffff; text-decoration: none;">${buyerPhone}</a>
          </td>
        </tr>
      </table>
    </div>

    <!-- SECTION 3: DELIVERY INFORMATION -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 18px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        3. DELIVERY INFORMATION
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888; width: 38%;">Delivery Address:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${streetAddress}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Suburb:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${suburb}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">City:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${city}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Province / State:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${province}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Postal Code:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-family: monospace;">${postalCode}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Country:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-weight: 600;">${destinationDisplay}</td>
        </tr>
        <tr>
          <td style="padding: 8px 14px; color: #888888;">Delivery Instructions:</td>
          <td style="padding: 8px 14px; color: #e4e4e7; font-style: italic;">${deliveryInstructions}</td>
        </tr>
      </table>
    </div>

    <!-- SECTION 4: ORDER SUMMARY -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 18px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        4. ORDER SUMMARY (${items.length} ${items.length === 1 ? 'ITEM' : 'ITEMS'})
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <thead>
          <tr style="background-color: #141416; border-bottom: 2px solid #27272a; color: #a1a1aa; font-size: 11px; text-transform: uppercase;">
            <th style="padding: 8px; text-align: left;">Product Item & Supplier</th>
            <th style="padding: 8px; text-align: center; width: 10%;">Qty</th>
            <th style="padding: 8px; text-align: right; width: 22%;">Unit Price</th>
            <th style="padding: 8px; text-align: right; width: 22%;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>
    </div>

    <!-- SECTION 5: PAYMENT SUMMARY -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 18px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        5. PAYMENT SUMMARY
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888; width: 50%;">Subtotal (Excl. VAT):</td>
          <td style="padding: 8px 14px; color: #ffffff; text-align: right; white-space: nowrap;">${formatRand(subTotalExclVat)}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">VAT (15% South African Included):</td>
          <td style="padding: 8px 14px; color: ${BRAND_COLOR_GOLD}; text-align: right; white-space: nowrap;">${formatRand(vatAmount)}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Delivery Charges (${isPostNet ? 'PostNet Branch' : 'Door Courier'}):</td>
          <td style="padding: 8px 14px; color: #ffffff; text-align: right; white-space: nowrap;">${shippingCost > 0 ? formatRand(shippingCost) : '<span style="color: #34d399; font-weight: bold;">FREE</span>'}</td>
        </tr>
        ${discounts > 0 ? `
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #34d399;">Discounts / Coupons / Coins Applied:</td>
          <td style="padding: 8px 14px; color: #34d399; text-align: right; white-space: nowrap;">- ${formatRand(discounts)}</td>
        </tr>
        ` : ''}
        <tr style="background-color: #18181b; border-top: 2px solid ${BRAND_COLOR_GOLD};">
          <td style="padding: 12px 14px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; font-size: 14px;">
            Grand Total:
          </td>
          <td style="padding: 12px 14px; text-align: right; font-weight: bold; color: ${BRAND_COLOR_GOLD}; font-size: 18px; white-space: nowrap;">
            ${formatRand(totalOrder)}
          </td>
        </tr>
        <tr>
          <td style="padding: 8px 14px; color: #888888;">Currency:</td>
          <td style="padding: 8px 14px; color: #ffffff; text-align: right; font-weight: 600;">ZAR (South African Rand)</td>
        </tr>
      </table>
    </div>

    <!-- SECTION 6: ORDER PROCESSING & LOGISTICS -->
    <div style="background-color: #111111; border: 1px solid #27272a; border-radius: 8px; margin-bottom: 22px; overflow: hidden;">
      <div style="background-color: #18181b; padding: 10px 14px; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; text-transform: uppercase; letter-spacing: 1px;">
        6. ORDER PROCESSING
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888; width: 38%;">Assigned Vendor:</td>
          <td style="padding: 8px 14px; color: #ffffff; font-weight: 600;">${assignedVendors}</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Vendor Notification Status:</td>
          <td style="padding: 8px 14px; color: #34d399; font-weight: 600;">Sent (Logged & Queued)</td>
        </tr>
        <tr style="border-bottom: 1px solid #1c1c1f;">
          <td style="padding: 8px 14px; color: #888888;">Courier / Delivery Method:</td>
          <td style="padding: 8px 14px; color: #ffffff;">${courierMethod}</td>
        </tr>
        <tr>
          <td style="padding: 8px 14px; color: #888888;">Shipping Status:</td>
          <td style="padding: 8px 14px; color: ${isPaid ? '#34d399' : '#fbbf24'}; font-weight: bold;">
            ${isPaid ? 'Awaiting Dispatch (Payment Confirmed)' : 'Awaiting Payment Clearance'}
          </td>
        </tr>
      </table>
    </div>

    <!-- ATTACHMENT NOTICE & ACTION CALLOUT -->
    <div style="background: linear-gradient(135deg, rgba(201, 163, 91, 0.1) 0%, rgba(0, 0, 0, 0.3) 100%); border: 1px dashed ${BRAND_COLOR_GOLD}; border-radius: 8px; padding: 16px; margin-bottom: 24px; text-align: center;">
      <div style="font-size: 13px; font-weight: bold; color: ${BRAND_COLOR_GOLD}; margin-bottom: 6px;">
        📎 ATTACHMENT: Official PDF Tax Invoice
      </div>
      <p style="font-size: 12px; color: #d4d4d8; margin: 0 0 14px 0; line-height: 1.5;">
        Please find the customer's official order invoice attached in PDF format for your records, physical packaging slip, and courier handover docket.
      </p>
      <a href="${process.env.FRONTEND_URL || 'https://grandstoreglobal.com'}/admin/orders/${order._id}" style="background: linear-gradient(135deg, #c9a35b 0%, #b58b38 100%); color: #000000; font-weight: bold; padding: 11px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">
        Log into Grandstore Admin Dashboard &rarr;
      </a>
    </div>

    <p style="font-size: 12px; color: #888888; margin: 0; line-height: 1.4;">
      Regards,<br>
      <strong style="color: #ffffff;">Grandstore Automated Order Notification</strong>
    </p>
  `;

  return generateEmailTemplate(`${headerTitle} #${orderRef}`, content);
};

const newOrderAdminNotificationTemplate = (order, paymentMethod = 'Direct Bank Transfer') => {
  return orderReceivedAdminNotificationTemplate(order, paymentMethod, 'new');
};

const proofOfPaymentAdminNotificationTemplate = (order, proofUrl) => {
  const orderRef = order.invoiceNumber || order.orderId || order._id;
  const buyerName = order.guestInfo?.name || order.shippingAddress?.name || order.shippingAddress?.fullName || (order.user && order.user.name) || 'Customer';
  const buyerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user && order.user.email) || 'N/A';
  let depositRef = order.depositReference;
  try {
    if (!depositRef && typeof getOrderDepositReference === 'function') {
      depositRef = getOrderDepositReference(order);
    }
  } catch (e) {
    depositRef = order.invoiceNumber || order.orderId || String(order._id);
  }

  const content = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h1 style="color: ${BRAND_COLOR_GOLD}; margin-bottom: 4px;">🧾 Proof of Payment Uploaded</h1>
      <p style="color: #bbb; font-size: 14px; margin: 0;">A customer uploaded payment proof for Order #${orderRef}</p>
    </div>

    <div style="background: linear-gradient(145deg, #161410 0%, #0a0a09 100%); border: 1.5px solid ${BRAND_COLOR_GOLD}; border-radius: 12px; padding: 20px; margin: 20px 0; text-align: center;">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #a1a1aa; margin-bottom: 4px;">Total Due to Verify</div>
      <div style="font-size: 30px; font-weight: 700; color: #ffffff; letter-spacing: 0.5px; margin-bottom: 8px;">
        ${formatRand(order.totalPrice || order.total || 0)}
      </div>
      <div style="font-size: 13px; color: #f59e0b; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">
        Deposit Reference: <span style="font-family: monospace; color: #fff;">${depositRef}</span>
      </div>
    </div>

    <div class="details-box" style="margin-bottom: 20px;">
      <h3 style="margin-top: 0; font-size: 14px; color: #aaa; text-transform: uppercase; letter-spacing: 1px;">
        Customer Information
      </h3>
      <p style="margin: 3px 0; color: #eee;"><strong>Name:</strong> ${buyerName}</p>
      <p style="margin: 3px 0; color: #eee;"><strong>Email:</strong> ${buyerEmail}</p>
    </div>

    ${proofUrl ? `
    <div class="details-box" style="margin-bottom: 25px; text-align: center;">
      <h3 style="margin-top: 0; font-size: 14px; color: #aaa; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px;">
        Proof of Payment Attachment / Link
      </h3>
      <a href="${proofUrl}" target="_blank" style="color: ${BRAND_COLOR_GOLD}; word-break: break-all; font-size: 13px; text-decoration: underline;">
        Click to View / Download Proof File
      </a>
    </div>
    ` : ''}

    <div style="text-align: center; margin-top: 25px;">
      <a href="${process.env.FRONTEND_URL || 'https://grandstoreglobal.com'}/admin/orders/${order._id}" class="btn" style="background: linear-gradient(135deg, #c9a35b 0%, #b58b38 100%); color: #000; font-weight: bold; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block;">
        Review & Approve Payment in Admin
      </a>
    </div>
  `;

  return generateEmailTemplate(`Proof of Payment Uploaded #${orderRef}`, content);
};

const orderPaidAdminNotificationTemplate = (order) => {
  return orderReceivedAdminNotificationTemplate(order, order.paymentMethod, 'paid');
};

const vendorMaintenanceFeePaidTemplate = ({
  vendorName = 'Vendor Partner',
  businessName = '',
  amount = 500,
  paymentMethod = 'PayFast / Card',
  reference = '',
  paidAt = new Date(),
  nextDueAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
}) => {
  const formattedPaidAt = new Date(paidAt).toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  const formattedNextDue = new Date(nextDueAt).toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const content = `
    <h1>Monthly Maintenance Fee Receipt</h1>
    <p>Dear ${vendorName},</p>
    <p>Thank you for your payment. Your recurring monthly platform maintenance fee for <strong>${businessName || 'your storefront'}</strong> has been received and cleared. Your storefront, catalog listings, and order fulfillment remain fully active.</p>
    
    <div class="details-box" style="margin: 24px 0; padding: 20px; background: rgba(255,255,255,0.03); border: 1px solid rgba(201, 163, 91, 0.3); border-radius: 8px;">
      <h3 style="margin-top: 0; color: ${BRAND_COLOR_GOLD}; font-size: 15px; letter-spacing: 1px; text-transform: uppercase;">Payment Receipt</h3>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 12px;">
        <tr>
          <td style="padding: 8px 0; color: #888;">Transaction Reference:</td>
          <td style="padding: 8px 0; text-align: right; font-family: monospace; color: #fff; font-weight: bold;">${reference}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">Amount Paid:</td>
          <td style="padding: 8px 0; text-align: right; color: ${BRAND_COLOR_GOLD}; font-weight: bold; font-size: 16px;">R ${Number(amount).toFixed(2)}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">Payment Method:</td>
          <td style="padding: 8px 0; text-align: right; color: #eee;">${paymentMethod}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #888;">Payment Date:</td>
          <td style="padding: 8px 0; text-align: right; color: #eee;">${formattedPaidAt}</td>
        </tr>
        <tr style="border-top: 1px solid rgba(255,255,255,0.1);">
          <td style="padding: 10px 0 0; color: #aaa; font-weight: 500;">Next Renewal Due Date:</td>
          <td style="padding: 10px 0 0; text-align: right; color: #55efc4; font-weight: bold;">${formattedNextDue}</td>
        </tr>
      </table>
    </div>
    
    <p style="color: #aaa; font-size: 13px; line-height: 1.5;">
      Your active listing and merchant privileges are extended for the next 30 days. You can review your transaction history, statements, and payouts anytime in your Vendor Dashboard.
    </p>

    <div style="text-align: center; margin-top: 25px;">
      <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/vendor/dashboard" class="btn">View Vendor Dashboard</a>
    </div>
  `;

  return generateEmailTemplate('Monthly Vendor Maintenance Fee Receipt', content);
};

const paymentFailedEmailTemplate = ({ customerName, reference, itemName, amount, retryUrl, reason }) => {
  const content = `
    <p style="margin: 0 0 6px 0; font-size: 11px; letter-spacing: 1.8px; text-transform: uppercase; color: #78716c;">
      Payment Notice
    </p>
    <h1 style="margin: 0 0 16px 0; font-family: Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: normal; color: #1c1917; letter-spacing: 0.3px;">
      Payment Not Completed
    </h1>
    <p style="margin: 0 0 18px 0; color: #44403c; font-size: 14px; line-height: 1.6;">
      Dear <strong>${customerName || 'Valued Patron'}</strong>, your recent payment attempt was not completed.
    </p>

    <div style="background-color: #faf8f5; border: 1px solid #e7e0d4; border-left: 3px solid #8c6823; padding: 14px 16px; margin: 0 0 20px 0;">
      <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #1c1917;">
        No Funds Have Been Debited
      </p>
      <p style="margin: 0; font-size: 13px; color: #57534e; line-height: 1.55;">
        ${reason || 'The transaction was cancelled or could not be completed by the payment gateway. No amount has been charged to your card or bank account.'}
      </p>
    </div>

    <table role="presentation" style="width: 100%; border-collapse: collapse; background-color: #ffffff; border: 1px solid #e7e0d4; margin: 0 0 22px 0; font-size: 13.5px;" cellpadding="0" cellspacing="0">
      <tr>
        <td style="padding: 12px 16px; color: #78716c; border-bottom: 1px solid #f0ece3; width: 34%;">Reference</td>
        <td style="padding: 12px 16px; text-align: right; color: #1c1917; font-family: monospace; font-weight: 600; border-bottom: 1px solid #f0ece3;">${reference || 'N/A'}</td>
      </tr>
      <tr>
        <td style="padding: 12px 16px; color: #78716c; border-bottom: 1px solid #f0ece3;">Item / Service</td>
        <td style="padding: 12px 16px; text-align: right; color: #1c1917; border-bottom: 1px solid #f0ece3;">${itemName || 'Grand Store Selection'}</td>
      </tr>
      ${amount ? `
      <tr>
        <td style="padding: 12px 16px; color: #78716c; border-bottom: 1px solid #f0ece3;">Amount</td>
        <td style="padding: 12px 16px; text-align: right; color: #1c1917; font-weight: 600; border-bottom: 1px solid #f0ece3;">${formatRand(amount)}</td>
      </tr>
      ` : ''}
      <tr>
        <td style="padding: 12px 16px; color: #78716c;">Status</td>
        <td style="padding: 12px 16px; text-align: right; color: #57534e; font-weight: 600;">Cancelled / Unpaid</td>
      </tr>
    </table>

    <p style="margin: 0 0 20px 0; color: #57534e; font-size: 13.5px; line-height: 1.6;">
      You may retry your payment whenever convenient, or contact our concierge desk if you prefer assistance or an alternative payment option.
    </p>

    ${retryUrl ? `
    <div style="text-align: center; margin: 22px 0 6px 0;">
      <a href="${retryUrl}" target="_blank" style="background-color: #1c1917; color: #ffffff; padding: 12px 28px; font-weight: 600; text-decoration: none; border-radius: 4px; display: inline-block; font-size: 12px; text-transform: uppercase; letter-spacing: 1.4px;">
        Retry Payment Now
      </a>
    </div>
    ` : ''}
  `;

  return generateEmailTemplate('Payment Unsuccessful Notice', content, { theme: 'light' });
};

module.exports = {
  generateEmailTemplate,
  welcomeEmailTemplate,
  verificationEmailTemplate,
  passwordResetTemplate,
  newsletterWelcomeTemplate,
  millionaireNewsletterWelcomeTemplate,
  cigarNewsletterWelcomeTemplate,
  orderConfirmationTemplate,
  paymentFailedEmailTemplate,
  bankTransferInstructionsTemplate,
  eventBankTransferInstructionsTemplate,
  vendorApprovalTemplate,
  vendorMaintenanceFeePaidTemplate,
  hostApplicationApprovalTemplate,
  hostApplicationRejectionTemplate,
  eventReminderTemplate,
  auctionReminderTemplate,
  auctionWinTemplate,
  bulkNewsletterTemplate,
  cleanStandardEmailTemplate,
  genericNotificationTemplate,
  birthdayCelebrationEmailTemplate,
  eventTicketConfirmationTemplate,
  adminOrderMessageEmailTemplate,
  giftOrderAdminNotificationTemplate,
  newOrderAdminNotificationTemplate,
  orderReceivedAdminNotificationTemplate,
  proofOfPaymentAdminNotificationTemplate,
  orderPaidAdminNotificationTemplate,
};
