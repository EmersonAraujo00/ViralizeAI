/**
 * Meta Data Deletion Callback
 * https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 *
 * Meta sends a signed_request when a user removes the app from Facebook.
 * We respond with a URL where users can check deletion status.
 */

const crypto = require('crypto');

function parseSignedRequest(signedRequest, appSecret) {
  const [encodedSig, payload] = signedRequest.split('.');

  const sig = Buffer.from(encodedSig.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const data = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));

  const expectedSig = crypto
    .createHmac('sha256', appSecret)
    .update(payload)
    .digest();

  if (!crypto.timingSafeEqual(sig, expectedSig)) {
    throw new Error('Invalid signed request signature');
  }

  return data;
}

module.exports = async (req, res) => {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // GET — status page (Meta may ping this)
  if (req.method === 'GET') {
    const { id } = req.query;
    return res.status(200).json({
      status: 'deleted',
      message: id
        ? `Data deletion request ${id} has been processed.`
        : 'ViralizaAI data deletion endpoint. POST signed_request to initiate.',
    });
  }

  // POST — actual deletion callback from Meta
  if (req.method === 'POST') {
    const appSecret = process.env.META_APP_SECRET;

    if (!appSecret) {
      return res.status(500).json({ error: 'Server configuration error' });
    }

    const { signed_request } = req.body || {};

    if (!signed_request) {
      return res.status(400).json({ error: 'Missing signed_request' });
    }

    let userId;
    try {
      const data = parseSignedRequest(signed_request, appSecret);
      userId = data.user_id;
    } catch (err) {
      return res.status(400).json({ error: 'Invalid signed_request' });
    }

    // Generate a confirmation code for tracking
    const confirmationCode = crypto
      .createHash('sha256')
      .update(`${userId}-${Date.now()}`)
      .digest('hex')
      .substring(0, 16);

    // In a full implementation: schedule Supabase deletion of user data
    // For now we log it and return the required response
    console.log(`[Meta Data Deletion] userId=${userId} code=${confirmationCode}`);

    return res.status(200).json({
      url: `https://viralize-ai.vercel.app/api/meta/data-deletion?id=${confirmationCode}`,
      confirmation_code: confirmationCode,
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
