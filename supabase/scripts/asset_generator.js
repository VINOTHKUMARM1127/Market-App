const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

/**
 * Domain-specific themes, color palettes, and iconography for Indian retail & services.
 */
const CATEGORY_THEMES = {
  'rice': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#d97706', badge: '#15803d', icon: '🌾', type: 'pouch' },
  'grain': { bg1: '#fefce8', bg2: '#fef08a', accent: '#ca8a04', badge: '#15803d', icon: '🌾', type: 'pouch' },
  'dal': { bg1: '#fff7ed', bg2: '#ffedd5', accent: '#ea580c', badge: '#c2410c', icon: '🥣', type: 'pouch' },
  'pulse': { bg1: '#fff7ed', bg2: '#ffedd5', accent: '#ea580c', badge: '#c2410c', icon: '🥣', type: 'pouch' },
  'atta': { bg1: '#fafaf9', bg2: '#f5f5f4', accent: '#78716c', badge: '#15803d', icon: '🌾', type: 'sack' },
  'flour': { bg1: '#fafaf9', bg2: '#f5f5f4', accent: '#78716c', badge: '#15803d', icon: '🌾', type: 'sack' },
  'oil': { bg1: '#fefce8', bg2: '#fef08a', accent: '#eab308', badge: '#854d0e', icon: '🌻', type: 'bottle' },
  'ghee': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#f59e0b', badge: '#b45309', icon: '🧈', type: 'jar' },
  'spice': { bg1: '#fff1f2', bg2: '#ffe4e6', accent: '#e11d48', badge: '#9f1239', icon: '🌶️', type: 'box' },
  'masala': { bg1: '#fff1f2', bg2: '#ffe4e6', accent: '#e11d48', badge: '#9f1239', icon: '🌶️', type: 'box' },
  'snack': { bg1: '#fef2f2', bg2: '#fee2e2', accent: '#ef4444', badge: '#b91c1c', icon: '🍿', type: 'pouch' },
  'biscuit': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#d97706', badge: '#92400e', icon: '🍪', type: 'box' },
  'cookie': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#d97706', badge: '#92400e', icon: '🍪', type: 'box' },
  'dairy': { bg1: '#f0fdf4', bg2: '#dcfce7', accent: '#16a34a', badge: '#15803d', icon: '🥛', type: 'bottle' },
  'milk': { bg1: '#f0fdf4', bg2: '#dcfce7', accent: '#16a34a', badge: '#15803d', icon: '🥛', type: 'bottle' },
  'egg': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#f59e0b', badge: '#b45309', icon: '🥚', type: 'box' },
  'fruit': { bg1: '#fef2f2', bg2: '#fee2e2', accent: '#dc2626', badge: '#15803d', icon: '🍎', type: 'fresh' },
  'vegetable': { bg1: '#f0fdf4', bg2: '#dcfce7', accent: '#16a34a', badge: '#15803d', icon: '🥬', type: 'fresh' },
  'chicken': { bg1: '#fff1f2', bg2: '#ffe4e6', accent: '#e11d48', badge: '#be123c', icon: '🍗', type: 'meat' },
  'mutton': { bg1: '#fff1f2', bg2: '#ffe4e6', accent: '#be123c', badge: '#881337', icon: '🥩', type: 'meat' },
  'fish': { bg1: '#f0f9ff', bg2: '#e0f2fe', accent: '#0284c7', badge: '#0369a1', icon: '🐟', type: 'meat' },
  'seafood': { bg1: '#f0f9ff', bg2: '#e0f2fe', accent: '#0284c7', badge: '#0369a1', icon: '🦐', type: 'meat' },
  'clothing': { bg1: '#f5f3ff', bg2: '#ede9fe', accent: '#7c3aed', badge: '#6d28d9', icon: '👔', type: 'fashion' },
  'footwear': { bg1: '#fafaf9', bg2: '#f5f5f4', accent: '#44403c', badge: '#292524', icon: '👞', type: 'fashion' },
  'jewellery': { bg1: '#fffbeb', bg2: '#fef3c7', accent: '#d97706', badge: '#b45309', icon: '💍', type: 'luxury' },
  'beauty': { bg1: '#fdf2f8', bg2: '#fce7f3', accent: '#db2777', badge: '#be185d', icon: '💄', type: 'cosmetic' },
  'mobile': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#2563eb', badge: '#1d4ed8', icon: '📱', type: 'tech' },
  'electronic': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#2563eb', badge: '#1d4ed8', icon: '⚡', type: 'tech' },
  'headphone': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#0f172a', badge: '#0284c7', icon: '🎧', type: 'tech' },
  'appliance': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#475569', badge: '#334155', icon: '🔌', type: 'tech' },
  'furniture': { bg1: '#fefce8', bg2: '#fef08a', accent: '#854d0e', badge: '#713f12', icon: '🛋️', type: 'home' },
  'kitchen': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#0284c7', badge: '#0369a1', icon: '🍳', type: 'home' },
  'bicycle': { bg1: '#ecfdf5', bg2: '#d1fae5', accent: '#059669', badge: '#047857', icon: '🚲', type: 'vehicle' },
  'scooter': { bg1: '#eff6ff', bg2: '#dbeafe', accent: '#2563eb', badge: '#1d4ed8', icon: '🛵', type: 'vehicle' },
  'tyre': { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#1e293b', badge: '#0f172a', icon: '🛞', type: 'vehicle' },
  'battery': { bg1: '#fef2f2', bg2: '#fee2e2', accent: '#dc2626', badge: '#b91c1c', icon: '🔋', type: 'tech' },
  'restaurant': { bg1: '#fff7ed', bg2: '#ffedd5', accent: '#ea580c', badge: '#c2410c', icon: '🍲', type: 'food' },
  'biryani': { bg1: '#fff7ed', bg2: '#ffedd5', accent: '#c2410c', badge: '#9a3412', icon: '🍛', type: 'food' },
  'service': { bg1: '#f0fdfa', bg2: '#ccfbf1', accent: '#0d9488', badge: '#0f766e', icon: '🛠️', type: 'service' },
  'repair': { bg1: '#f0fdfa', bg2: '#ccfbf1', accent: '#0d9488', badge: '#0f766e', icon: '🔧', type: 'service' },
  'cleaning': { bg1: '#f0fdf4', bg2: '#dcfce7', accent: '#16a34a', badge: '#15803d', icon: '✨', type: 'service' },
};

function getThemeForName(name, parentName = '') {
  const text = `${name} ${parentName}`.toLowerCase();
  for (const [key, theme] of Object.entries(CATEGORY_THEMES)) {
    if (text.includes(key)) {
      return theme;
    }
  }
  // Default clean neutral studio theme
  return { bg1: '#f8fafc', bg2: '#f1f5f9', accent: '#3b82f6', badge: '#1d4ed8', icon: '📦', type: 'general' };
}

/**
 * Generate a clean, modern, neutral studio image (1200x1200 WebP + 400x400 thumb).
 */
async function generateProductStudioAsset(product, categoryName = '', sectionName = '', viewIndex = 1) {
  const theme = getThemeForName(product.name, `${categoryName} ${sectionName}`);
  const width = 1200;
  const height = 1200;

  // Sanitize name for display
  const cleanName = (product.name || 'Demo Product')
    .replace(/[<>&'"]/g, '')
    .slice(0, 36);
  const cleanCategory = (categoryName || 'Quality Assured')
    .replace(/[<>&'"]/g, '')
    .slice(0, 28);
  const brandLabel = (product.brand || 'DemoMart Selection')
    .replace(/[<>&'"]/g, '')
    .slice(0, 24);
  const unitText = (product.unit || 'Standard Pack')
    .replace(/[<>&'"]/g, '');

  const isAngleView = viewIndex === 2;

  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="studioLighting" cx="50%" cy="42%" r="70%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="65%" stop-color="${theme.bg1}"/>
          <stop offset="100%" stop-color="${theme.bg2}"/>
        </radialGradient>
        <radialGradient id="softGroundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(15, 23, 42, 0.22)"/>
          <stop offset="60%" stop-color="rgba(15, 23, 42, 0.07)"/>
          <stop offset="100%" stop-color="rgba(15, 23, 42, 0)"/>
        </radialGradient>
        <linearGradient id="packGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="40%" stop-color="${theme.bg1}"/>
          <stop offset="100%" stop-color="${theme.bg2}"/>
        </linearGradient>
      </defs>

      <!-- Seamless Studio Background -->
      <rect width="${width}" height="${height}" fill="url(#studioLighting)"/>

      <!-- Radial Ground Shadow -->
      <ellipse cx="600" cy="980" rx="${isAngleView ? '320' : '360'}" ry="48" fill="url(#softGroundShadow)"/>

      <!-- Center Product Pack Graphic -->
      <g transform="translate(600, 580) ${isAngleView ? 'scale(0.95) rotate(-3)' : ''} translate(-600, -580)">

        <!-- Main Product Container (Modern Rounded Studio Box/Pouch) -->
        <rect x="360" y="240" width="480" height="680" rx="42" fill="url(#packGradient)" stroke="#e2e8f0" stroke-width="3"/>

        <!-- Header Brand Banner -->
        <path d="M 360 282 Q 360 240 402 240 L 798 240 Q 840 240 840 282 L 840 370 L 360 370 Z" fill="${theme.accent}"/>

        <text x="600" y="325" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="28" font-weight="700" fill="#ffffff" letter-spacing="2" text-anchor="middle">
          ${brandLabel.toUpperCase()}
        </text>

        <!-- Product Icon Motif -->
        <circle cx="600" cy="500" r="85" fill="#ffffff" stroke="${theme.bg2}" stroke-width="4"/>
        <text x="600" y="530" font-size="76" text-anchor="middle">${theme.icon}</text>

        <!-- Category Chip -->
        <rect x="470" y="615" width="260" height="34" rx="17" fill="#f1f5f9"/>
        <text x="600" y="638" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600" fill="#475569" text-anchor="middle">
          ${cleanCategory.toUpperCase()}
        </text>

        <!-- Product Title -->
        <text x="600" y="700" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="32" font-weight="700" fill="#0f172a" text-anchor="middle">
          ${cleanName}
        </text>

        <!-- Pack Spec / Unit -->
        <text x="600" y="745" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="22" font-weight="500" fill="#64748b" text-anchor="middle">
          Net Quantity: ${unitText}
        </text>

        <!-- Verified Badge Footer -->
        <rect x="440" y="810" width="320" height="46" rx="23" fill="${theme.badge}"/>
        <text x="600" y="840" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="18" font-weight="700" fill="#ffffff" text-anchor="middle">
          ✓ 100% GENUINE DEMO
        </text>
      </g>
    </svg>
  `;

  const fullBuffer = await sharp(Buffer.from(svg))
    .webp({ quality: 80 })
    .toBuffer();

  const thumbBuffer = await sharp(fullBuffer)
    .resize(400, 400, { fit: 'inside' })
    .webp({ quality: 75 })
    .toBuffer();

  return { fullBuffer, thumbBuffer };
}

/**
 * Generate a clean 1:1 Category Tile graphic (1200x1200 WebP + 400x400 thumb).
 * Perfectly designed for CategoryTile.js pastel background presentation.
 */
async function generateCategoryStudioAsset(category, sectionName = '') {
  const theme = getThemeForName(category.name, sectionName);
  const width = 1200;
  const height = 1200;

  const cleanName = (category.name || 'Category')
    .replace(/[<>&'"]/g, '')
    .slice(0, 32);

  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="catBg" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="65%" stop-color="${theme.bg1}"/>
          <stop offset="100%" stop-color="${theme.bg2}"/>
        </radialGradient>
        <radialGradient id="shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(15, 23, 42, 0.16)"/>
          <stop offset="60%" stop-color="rgba(15, 23, 42, 0.05)"/>
          <stop offset="100%" stop-color="rgba(15, 23, 42, 0)"/>
        </radialGradient>
      </defs>

      <!-- Clean Background -->
      <rect width="${width}" height="${height}" fill="url(#catBg)"/>

      <!-- Shadow -->
      <ellipse cx="600" cy="940" rx="320" ry="42" fill="url(#shadow)"/>

      <!-- Centered Modern Card Display -->
      <g transform="translate(600, 560) translate(-600, -560)">
        <!-- Circle Backdrop -->
        <circle cx="600" cy="500" r="230" fill="#ffffff" stroke="${theme.accent}" stroke-width="12" opacity="0.95"/>
        <circle cx="600" cy="500" r="200" fill="${theme.bg1}"/>

        <!-- Category Emoji Motif -->
        <text x="600" y="555" font-size="140" text-anchor="middle">${theme.icon}</text>

        <!-- Category Label Banner -->
        <rect x="300" y="770" width="600" height="84" rx="42" fill="${theme.accent}"/>
        <text x="600" y="825" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="36" font-weight="700" fill="#ffffff" text-anchor="middle">
          ${cleanName}
        </text>
      </g>
    </svg>
  `;

  const fullBuffer = await sharp(Buffer.from(svg))
    .webp({ quality: 80 })
    .toBuffer();

  const thumbBuffer = await sharp(fullBuffer)
    .resize(400, 400, { fit: 'inside' })
    .webp({ quality: 75 })
    .toBuffer();

  return { fullBuffer, thumbBuffer };
}

module.exports = {
  generateProductStudioAsset,
  generateCategoryStudioAsset,
  getThemeForName,
};
