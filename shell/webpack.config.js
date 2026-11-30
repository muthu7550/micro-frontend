const { ModuleFederationPlugin } = require("webpack").container;
const HtmlWebpackPlugin = require("html-webpack-plugin");
const path = require("path");

const isProd = process.env.NODE_ENV === "production";

module.exports = {
  entry: "./src/index.js",
  mode: isProd ? "production" : "development",
  output: {
    publicPath: "/",
    clean: true,
  },
  devServer: {
    port: 3000,
    historyApiFallback: true,
    headers: { "Access-Control-Allow-Origin": "*" },
    client: { overlay: false },
  },
  resolve: { extensions: [".js", ".jsx"] },
  module: {
    rules: [
      { test: /\.(js|jsx)$/, exclude: /node_modules/, use: "babel-loader" },
      { test: /\.css$/, use: ["style-loader", "css-loader"] },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "shell",
      remotes: {
        mfeAuth: `mfeAuth@${process.env.MFE_AUTH_URL || (isProd ? "https://micro-frontend-red.vercel.app/mfe-auth" : "http://localhost:3001")}/remoteEntry.js`,
        mfeProducts: `mfeProducts@${process.env.MFE_PRODUCTS_URL || (isProd ? "https://micro-frontend-red.vercel.app/mfe-products" : "http://localhost:3002")}/remoteEntry.js`,
        mfeOrders: `mfeOrders@${process.env.MFE_ORDERS_URL || (isProd ? "https://micro-frontend-red.vercel.app/mfe-orders" : "http://localhost:3003")}/remoteEntry.js`,
        mfeAdmin: `mfeAdmin@${process.env.MFE_ADMIN_URL || (isProd ? "https://micro-frontend-red.vercel.app/mfe-admin" : "http://localhost:3004")}/remoteEntry.js`,
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.2.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.2.0" },
        "react-router-dom": { singleton: true, requiredVersion: "^6.21.0" },
      },
    }),
    new HtmlWebpackPlugin({ template: "./public/index.html" }),
  ],
};
