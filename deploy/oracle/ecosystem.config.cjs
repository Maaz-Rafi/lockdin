module.exports = {
  apps: [
    {
      name: 'lockdin-web',
      cwd: '/var/www/lockdin',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -H 127.0.0.1 -p 3000',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '650M',
      env: {
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
        NODE_OPTIONS: '--max-old-space-size=512',
      },
    },
    // Uncomment if you also want the background document processor running 24/7 on this VM:
    // {
    //   name: 'lockdin-worker',
    //   cwd: '/var/www/lockdin',
    //   script: 'scripts/run-learning-worker.mjs',
    //   instances: 1,
    //   exec_mode: 'fork',
    //   max_memory_restart: '768M',
    //   env: {
    //     NODE_ENV: 'production',
    //     VERCEL_ENV: 'production',
    //   },
    // },
  ],
};
