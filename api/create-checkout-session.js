import Stripe from 'stripe';
import { getCorsHeaders } from './lib/cors.js';

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia',
    })
  : null;

const allowedOrigin = process.env.ALLOWED_ORIGIN || process.env.FRONTEND_URL || 'https://quinncp.github.io';
const frontendUrl = process.env.FRONTEND_URL || 'https://quinncp.github.io';
const requiredProductId = 'prod_VSy5UgpcPdCiie';
const requiredPrice = 2000;

function errorResponse(res, statusCode, message, origin) {
  const cors = getCorsHeaders(origin, allowedOrigin);
  return res.status(statusCode).json({ error: message, ...(Object.keys(cors).length ? cors : {}) });
}

function resolveBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }

  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }

  return {};
}

function validateDesignPayload(design) {
  if (!design || typeof design !== 'object') {
    return 'Design payload is required.';
  }

  const width = Number(design.widthMm);
  const height = Number(design.heightMm);
  const c1 = design.curve?.control1;
  const c2 = design.curve?.control2;

  if (!Number.isFinite(width) || width < 10 || width > 180) {
    return 'Design width must be between 10 and 180 mm.';
  }

  if (!Number.isFinite(height) || height < 10 || height > 180) {
    return 'Design height must be between 10 and 180 mm.';
  }

  if (!c1 || !c2) {
    return 'Curve control points are required.';
  }

  const dx1 = Number(c1.x);
  const dy1 = Number(c1.y);
  const dx2 = Number(c2.x);
  const dy2 = Number(c2.y);

  if (!Number.isFinite(dx1) || !Number.isFinite(dy1) || !Number.isFinite(dx2) || !Number.isFinite(dy2)) {
    return 'Curve control points must be numeric.';
  }

  if (Math.abs(dx1) + Math.abs(dx2) < 0.12) {
    return 'The curve is too close to a flat line.';
  }

  if (Math.hypot(dx1 - dx2, dy1 - dy2) < 0.08) {
    return 'Control handles must be distinct.';
  }

  return null;
}

export default async function handler(req, res) {
  const origin = req.headers.origin || frontendUrl;
  const cors = getCorsHeaders(origin, allowedOrigin);

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', cors['Access-Control-Allow-Origin'] || '*');
    res.setHeader('Access-Control-Allow-Methods', cors['Access-Control-Allow-Methods']);
    res.setHeader('Access-Control-Allow-Headers', cors['Access-Control-Allow-Headers']);
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const requestedOrigin = req.headers.origin;
  if (requestedOrigin && requestedOrigin !== allowedOrigin && !requestedOrigin.startsWith('http://localhost:')) {
    res.status(403).json({ error: 'Origin not allowed.' });
    return;
  }

  if (!process.env.STRIPE_SECRET_KEY || !stripe) {
    res.status(500).json({ error: 'Stripe secret key is not configured in the server environment.' });
    return;
  }

  const payload = resolveBody(req);
  const design = payload.design ?? {};
  const validationError = validateDesignPayload(design);

  if (validationError) {
    res.status(400).json({ error: validationError });
    return;
  }

  try {
    const price = await stripe.prices.retrieve(process.env.STRIPE_PRICE_ID ?? '');

    if (price.unit_amount !== requiredPrice || price.currency !== 'usd') {
      res.status(400).json({
        error: 'The configured Stripe Price ID must be set to $20 USD before checkout is enabled.',
      });
      return;
    }

    if (price.product !== requiredProductId) {
      res.status(400).json({
        error: `The configured Stripe Price ID does not match product ${requiredProductId}.`,
      });
      return;
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
      success_url: `${frontendUrl}/?checkout=success`,
      cancel_url: `${frontendUrl}/?checkout=cancelled`,
      allow_promotion_codes: false,
      metadata: {
        product_id: requiredProductId,
        design_schema_version: String(design.schemaVersion ?? 1),
        width_mm: String(design.widthMm),
        height_mm: String(design.heightMm),
      },
    });

    res.setHeader('Access-Control-Allow-Origin', cors['Access-Control-Allow-Origin'] || '*');
    res.setHeader('Access-Control-Allow-Methods', cors['Access-Control-Allow-Methods']);
    res.setHeader('Access-Control-Allow-Headers', cors['Access-Control-Allow-Headers']);

    res.status(200).json({
      checkoutUrl: session.url,
      sessionId: session.id,
      orderId: `rib-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create the checkout session.';
    res.status(500).json({ error: message });
  }
}
