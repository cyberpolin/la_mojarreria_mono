module.exports = {
  apps: [
    {
      name: "mojarreria-bot-service",
      script: "dist/index.js",
      // Set by the deploy to the Node from .nvmrc; falls back to PM2's own.
      interpreter: process.env.APP_NODE_BIN || "node",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "256M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
