require('dotenv').config();
const express = require('express');
const redis = require('./redis');
const nowMs = require('./time');

const app = express();
app.use(express.json());

// ---------------- HEALTH CHECK ----------------
app.get('/api/healthz', async (req, res) => {
  try {
   await redis.ping();
   res.json({ ok: true });
} catch (e) {
   res.status(500).json({ ok: false });
}
});

// ---------------- CREATE PASTE ----------------
app.post('/api/pastes', async (req, res) => {
  const { content, ttl_seconds, max_views } = req.body;


  if (typeof content !== 'string' || content.trim() === '') {
  return res.status(400).json({ error: 'Invalid content' });
 }


  if (ttl_seconds !== undefined && (!Number.isInteger(ttl_seconds) || ttl_seconds < 1)) {
  return res.status(400).json({ error: 'Invalid ttl_seconds' });
 }


  if (max_views !== undefined && (!Number.isInteger(max_views) || max_views < 1)) {
  return res.status(400).json({ error: 'Invalid max_views' });
 }


  const id = nanoid(8);
  const now = nowMs(req);


  const paste = {
   content,
   created_at: now,
   expires_at: ttl_seconds ? now + ttl_seconds * 1000 : null,
   max_views: max_views ?? null,
   views: 0,
 };


  await redis.set(`paste:${id}`, paste);


   res.json({
    id,
    url: `${process.env.BASE_URL}/p/${id}`,
  });
});

// ---------------- FETCH PASTE (API) ----------------
app.get('/api/pastes/:id', async (req, res) => {
  const key = `paste:${req.params.id}`;
  const paste = await redis.get(key);


  if (!paste) return res.status(404).json({ error: 'Not found' });


  const now = nowMs(req);


  if (paste.expires_at && now > paste.expires_at)
  return res.status(404).json({ error: 'Not found' });


  if (paste.max_views !== null && paste.views >= paste.max_views)
  return res.status(404).json({ error: 'Not found' });


  paste.views += 1;
  await redis.set(key, paste);


  res.json({
   content: paste.content,
   remaining_views:
   paste.max_views === null ? null : paste.max_views - paste.views,
   expires_at: paste.expires_at
   ? new Date(paste.expires_at).toISOString()
   : null,
  });
});

// ---------------- HTML VIEW ----------------
app.get('/p/:id', async (req, res) => {
const paste = await redis.get(`paste:${req.params.id}`);


if (!paste) return res.status(404).send('Not Found');


res.setHeader('Content-Type', 'text/html');
res.send(`
<html>
<body>
<pre style="white-space: pre-wrap">${escapeHtml(paste.content)}</pre>
</body>
</html>
`);
});


function escapeHtml(str) {
return str
.replace(/&/g, '&amp;')
.replace(/</g, '&lt;')
.replace(/>/g, '&gt;')
.replace(/"/g, '&quot;')
.replace(/'/g, '&#039;');
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on ${PORT}`));