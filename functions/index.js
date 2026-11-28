import { onRequest } from 'firebase-functions/v2/https';
import { handleApi } from './proxy.js';

// Served at /api/** through the Firebase Hosting rewrite in firebase.json.
export const api = onRequest(
  { region: 'europe-west2', memory: '256MiB', timeoutSeconds: 20, maxInstances: 3, concurrency: 40 },
  async (req, res) => {
    if (req.method !== 'GET') {
      res.status(405).set('Allow', 'GET').json({ error: 'Method not allowed' });
      return;
    }
    const result = await handleApi(req.path);
    res.status(result.status).set(result.headers).json(result.body);
  },
);
