const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Load environment variables from supabase/.env
function loadEnv() {
  const envPath = path.resolve(__dirname, '../.env');
  if (!fs.existsSync(envPath)) {
    throw new Error(`Environment file not found at: ${envPath}`);
  }
  const envContent = fs.readFileSync(envPath, 'utf8');
  const env = {};
  envContent.split(/\r?\n/).forEach((line) => {
    const match = line.match(/^\s*([^#=]+)\s*=\s*(.*)$/);
    if (match) {
      let val = match[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      env[match[1].trim()] = val;
    }
  });

  const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_URL'];
  for (const req of required) {
    if (!env[req]) throw new Error(`Missing required R2 config variable: ${req}`);
  }

  // Ensure public URL has no trailing slash
  env.R2_PUBLIC_URL = env.R2_PUBLIC_URL.replace(/\/+$/, '');
  return env;
}

const env = loadEnv();

function hmac(key, string) {
  return crypto.createHmac('sha256', key).update(string).digest();
}

function hash(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

/**
 * Upload a file directly to Cloudflare R2 via S3 PUT API.
 * Uses AWS Signature V4 with SHA-256 HMAC.
 */
async function uploadToR2(key, bodyBuffer, contentType = 'image/webp') {
  const host = `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const endpoint = `https://${host}`;
  const date = new Date();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const canonicalUri = `/${env.R2_BUCKET_NAME}/${key}`;
  const payloadHash = hash(bodyBuffer);
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const algorithm = 'AWS4-HMAC-SHA256';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = `${algorithm}\n${amzDate}\n${credentialScope}\n${hash(canonicalRequest)}`;

  const kDate = hmac(`AWS4${env.R2_SECRET_ACCESS_KEY}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorizationHeader = `${algorithm} Credential=${env.R2_ACCESS_KEY_ID}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `${endpoint}/${env.R2_BUCKET_NAME}/${key}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Host: host,
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorizationHeader,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: bodyBuffer,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`R2 PUT failed for key "${key}": ${res.status} ${res.statusText} - ${errText}`);
  }

  const publicUrl = `${env.R2_PUBLIC_URL}/${key}`;
  return { key, publicUrl };
}

module.exports = {
  uploadToR2,
  getR2PublicUrl: (key) => `${env.R2_PUBLIC_URL}/${key}`,
  env,
};
