import Stripe from 'stripe';

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia',
    })
  : null;

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET ?? '';

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  if (!stripe || !endpointSecret) {
    res.status(500).json({ error: 'Stripe webhook environment variables are not configured.' });
    return;
  }

  try {
    const raw = await readRawBody(req);
    const signature = req.headers['stripe-signature'];

    if (!signature || !endpointSecret) {
      res.status(400).json({ error: 'Missing Stripe signature or webhook secret.' });
      return;
    }

    const event = stripe.webhooks.constructEvent(raw, signature, endpointSecret);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const paid = session.payment_status === 'paid' || session.status === 'complete';

      if (!paid) {
        res.status(200).json({ received: true, status: 'pending' });
        return;
      }

      res.status(200).json({
        received: true,
        sessionId: session.id,
        paymentIntent: session.payment_intent,
      });
      return;
    }

    res.status(200).json({ received: true, type: event.type });
  } catch (error) {
    console.error('Stripe webhook error', error);
    res.status(400).json({ error: 'Invalid Stripe webhook payload.' });
  }
}
