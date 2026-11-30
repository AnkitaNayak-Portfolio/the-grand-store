const axios = require('axios');
const Order = require('../models/Order');
const { processOrderPayment } = require('./orderController');

const getBaseUrl = () => {
  return process.env.PAYPAL_MODE === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
};

// 1. Generate OAuth2 Token from PayPal
const getAccessToken = async () => {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('PayPal Client ID or Secret is not configured in .env');
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const response = await axios.post(
    `${getBaseUrl()}/v1/oauth2/token`,
    'grant_type=client_credentials',
    {
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      timeout: 10000,
    }
  );
  return response.data.access_token;
};

// Helper: Convert ZAR to USD (PayPal does not support ZAR currency)
const convertZarToUsd = (zarAmount) => {
  const rate = 0.055; // 1 ZAR ≈ $0.055 USD (~18.18 ZAR/USD)
  const usd = Math.max(0.01, Number(zarAmount || 0) * rate);
  return usd.toFixed(2);
};

// 2. Create Order in PayPal
// @route   POST /api/paypal/create-order
// @access  Public / Optional Auth
exports.createOrder = async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ message: 'Order ID is required' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const usdAmount = convertZarToUsd(order.totalPrice);
    const accessToken = await getAccessToken();

    const response = await axios.post(
      `${getBaseUrl()}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: `GS-${order._id}`,
            description: `The Grand Store Order #${order.orderId || order._id}`,
            amount: {
              currency_code: 'USD',
              value: usdAmount,
            },
          },
        ],
        application_context: {
          brand_name: 'The Grand Store',
          landing_page: 'NO_PREFERENCE',
          user_action: 'PAY_NOW',
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    res.json({
      id: response.data.id,
      usdAmount,
      currency: 'USD',
      orderId: order._id
    });
  } catch (error) {
    console.error('PayPal createOrder error:', error.response?.data || error.message);
    res.status(500).json({
      message: 'Failed to create PayPal order',
      error: error.response?.data?.message || error.message
    });
  }
};

// 3. Capture Payment once customer approves
// @route   POST /api/paypal/capture-order
// @access  Public / Optional Auth
exports.captureOrder = async (req, res) => {
  try {
    const { orderId, paypalOrderId } = req.body;
    if (!orderId || !paypalOrderId) {
      return res.status(400).json({ message: 'orderId and paypalOrderId are required' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.isPaid) {
      return res.json({ success: true, message: 'Order is already paid', order });
    }

    const accessToken = await getAccessToken();

    const response = await axios.post(
      `${getBaseUrl()}/v2/checkout/orders/${paypalOrderId}/capture`,
      {},
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    const captureData = response.data;

    if (captureData.status === 'COMPLETED') {
      order.paymentMethod = 'PayPal';
      order.paymentId = paypalOrderId;
      await order.save();

      // Automatically handles stock decrement, SuperCoins, accounting & email confirmation
      await processOrderPayment(order._id);

      const updatedOrder = await Order.findById(order._id);
      return res.json({
        success: true,
        orderId: order._id,
        captureData,
        order: updatedOrder
      });
    } else {
      return res.status(400).json({
        message: 'PayPal payment not completed',
        status: captureData.status
      });
    }
  } catch (error) {
    console.error('PayPal captureOrder error:', error.response?.data || error.message);
    res.status(500).json({
      message: 'Failed to capture PayPal payment',
      error: error.response?.data?.message || error.message
    });
  }
};
