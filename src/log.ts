import { createLogger } from './util/logger';

// The shared logger. It writes to stdout, but only for the CLI, which unmutes it.
const log = createLogger();
log.muted = true;

export = log;
