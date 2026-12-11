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
    {
      name: 'lockdin-worker',
      cwd: '/var/www/lockdin',
      script: '/var/www/lockdin/.venv-worker/bin/python',
      args: 'worker/oracle_worker.py',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '550M',
      env: {
        PYTHONUNBUFFERED: '1',
      },
    },
  ],
};
