// One JSON object per line, so Loki, CloudWatch or any collector can parse it without rules.
import { config } from './config.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const min = LEVELS[config.logLevel] ?? LEVELS.info;

function write(level, msg, fields = {}) {
  if (LEVELS[level] < min) return;
  const line = { time: new Date().toISOString(), level, msg, env: config.release.environment, version: config.release.version, ...fields };
  (level === 'error' ? process.stderr : process.stdout).write(`${JSON.stringify(line)}\n`);
}

export const log = {
  debug: (msg, f) => write('debug', msg, f),
  info: (msg, f) => write('info', msg, f),
  warn: (msg, f) => write('warn', msg, f),
  error: (msg, f) => write('error', msg, f),
};
