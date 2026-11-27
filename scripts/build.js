const fs = require('fs');
const path = require('path');
const webpack = require('webpack');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildApp(appName) {
  return new Promise((resolve, reject) => {
    console.log(`📦 Building ${appName}...`);
    const appDir = path.join(rootDir, appName);
    process.chdir(appDir);
    const configPath = path.join(appDir, 'webpack.config.js');
    const config = require(configPath);
    config.mode = 'production';
    if (appName !== 'shell') {
      config.output = config.output || {};
      config.output.publicPath = 'auto';
    }

    webpack(config, (err, stats) => {
      if (err) {
        return reject(err);
      }
      if (stats.hasErrors()) {
        const info = stats.toJson();
        return reject(new Error(info.errors.map(e => e.message).join('\n')));
      }
      console.log(`✓ ${appName} compiled successfully.`);
      resolve();
    });
  });
}

async function main() {
  console.log('🚀 Starting Unified Micro Frontend Production Build for Vercel...');

  const apps = ['mfe-auth', 'mfe-products', 'mfe-orders', 'mfe-admin', 'shell'];
  for (const app of apps) {
    await buildApp(app);
  }

  process.chdir(rootDir);

  console.log('📂 Merging dist directories into root /dist for Vercel deployment...');
  if (fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Copy shell dist to root dist
  copyDir(path.join(rootDir, 'shell', 'dist'), distDir);

  // 2. Copy remote MFEs into dist/mfe-*
  for (const app of ['mfe-auth', 'mfe-products', 'mfe-orders', 'mfe-admin']) {
    copyDir(path.join(rootDir, app, 'dist'), path.join(distDir, app));
  }

  // 3. Create vercel.json
  const vercelConfig = {
    version: 2,
    framework: null,
    buildCommand: "npm run build",
    outputDirectory: "dist",
    rewrites: [
      { source: "/mfe-auth/:match*", destination: "/mfe-auth/:match*" },
      { source: "/mfe-products/:match*", destination: "/mfe-products/:match*" },
      { source: "/mfe-orders/:match*", destination: "/mfe-orders/:match*" },
      { source: "/mfe-admin/:match*", destination: "/mfe-admin/:match*" },
      { source: "/(.*)", destination: "/index.html" }
    ]
  };

  fs.writeFileSync(path.join(distDir, 'vercel.json'), JSON.stringify(vercelConfig, null, 2));
  fs.writeFileSync(path.join(rootDir, 'vercel.json'), JSON.stringify(vercelConfig, null, 2));

  console.log('🎉 Build complete! All micro frontends bundled cleanly in /dist for Vercel!');
}

main().catch(err => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
