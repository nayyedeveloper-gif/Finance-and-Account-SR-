module.exports = {
  apps: [
    {
      name: "finance-frontend",
      cwd: "/var/www/finance/frontend",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3100 -H 127.0.0.1",
      env: {
        NODE_ENV: "production",
        PORT: "3100",
      },
      max_memory_restart: "512M",
    },
  ],
};
