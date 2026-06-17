const https = require('https');
const fs = require('fs');
const path = require('path');

// Load .env key
let apiKey = process.env.DEEPSEEK_API_KEY;
try {
  const envPath = path.join(__dirname, '.env');
  if (!apiKey && fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const l of lines) {
      const m = l.match(/^\s*([^#][^=]*)=(.*)$/);
      if (m && m[1].trim() === 'DEEPSEEK_API_KEY') {
        apiKey = m[2].trim().replace(/^\"|\"$/g, '');
      }
    }
  }
} catch (e) {
  // ignore
}

if (!apiKey) {
  console.error('No DEEPSEEK_API_KEY found in environment or .env');
  process.exit(2);
}

const payload = JSON.stringify({ model: 'deepseek-v4', prompt: 'Say hello from Deepseek test.' });
const options = {
  hostname: 'api.deepseek.ai',
  path: '/v4/generate',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
    'Authorization': `Bearer ${apiKey}`,
  },
};

const req = https.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => (body += chunk));
  res.on('end', () => {
    console.log('HTTP', res.statusCode);
    try {
      const parsed = JSON.parse(body);
      console.log('RESPONSE:', parsed);
    } catch (e) {
      console.log('RAW RESPONSE:', body);
    }
  });
});

req.on('error', (err) => {
  console.error('REQUEST ERROR:', err.message);
});

req.write(payload);
req.end();
