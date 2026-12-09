module.exports = {
  apps: [
    {
      name: "mojarreria-wa-service",
      cwd: __dirname,
      script: "dist/index.js",
      // Set by the deploy to the Node from .nvmrc; falls back to PM2's own.
      interpreter: process.env.WA_NODE_BIN || "node",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      kill_timeout: 10000,
      max_memory_restart: "300M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
