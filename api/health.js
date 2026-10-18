export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  res.status(200).json({
    status: 'ok',
    service: 'pottery-rib-checkout',
    productId: process.env.STRIPE_PRODUCT_ID || 'prod_VSy5UgpcPdCiie',
    configuredPrice: process.env.STRIPE_PRICE_ID || 'not-configured',
  });
}
