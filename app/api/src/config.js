// All runtime settings come from the environment, so the same image runs in every environment.
const env = process.env;

export const config = {
  port: Number(env.PORT || 8080),
  // DATABASE_URL wins; otherwise the parts are read separately, which is how the
  // Kubernetes Secret (or the External Secret synced from AWS Secrets Manager) provides them.
  databaseUrl: env.DATABASE_URL || null,
  db: {
    host: env.PGHOST || 'localhost',
    port: Number(env.PGPORT || 5432),
    database: env.PGDATABASE || 'courses',
    user: env.PGUSER || 'courses',
    password: env.PGPASSWORD || '',
    ssl: env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : false,
  },
  release: {
    version: env.APP_VERSION || 'dev',
    commit: env.GIT_SHA || 'local',
    environment: env.APP_ENV || 'local',
    pod: env.POD_NAME || env.HOSTNAME || 'local',
    node: env.NODE_NAME || 'local',
    cluster: env.CLUSTER_NAME || 'local',
  },
  // How long to keep serving in-flight requests after SIGTERM. Must stay below the pod's
  // terminationGracePeriodSeconds.
  shutdownGraceMs: Number(env.SHUTDOWN_GRACE_MS || 10000),
  logLevel: env.LOG_LEVEL || 'info',
};
