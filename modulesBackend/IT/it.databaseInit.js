/**
 * IT module database initialisation.
 *
 * Ensures IT tables exist in the shared `agilon_db` database before
 * the IT API is exposed. This mirrors the HR initialisation pattern
 * but creates only the IT-specific tables.
 */

import mysql from 'mysql2/promise';
import databaseConfig from '../databaseConfig.js';
import { validateItDatabaseConfig } from './it.schema.js';

const IT_DATABASE_NAME = 'agilon_db';

function withTimeout(promise, timeoutMs, label) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const error = new Error(
                `[IT_DB][TIMEOUT] Operation "${label}" exceeded ${timeoutMs}ms`
            );
            error.code = 'IT_DB_TIMEOUT';
            reject(error);
        }, timeoutMs);

        promise
            .then((value) => {
                clearTimeout(timer);
                resolve(value);
            })
            .catch((error) => {
                clearTimeout(timer);
                reject(error);
            });
    });
}

async function retryWithBackoff(operation, { attempts, baseDelayMs }) {
    let attempt = 0;
    let lastError;

    while (attempt < attempts) {
        try {
            // eslint-disable-next-line no-await-in-loop
            await operation();
            return;
        } catch (error) {
            lastError = error;
            attempt += 1;

            if (attempt >= attempts) {
                break;
            }

            const delay = baseDelayMs * 2 ** (attempt - 1);
            console.warn('[IT_DB][WARN] Operation failed, will retry', {
                attempt,
                remainingAttempts: attempts - attempt,
                delayMs: delay,
                code: error.code,
                message: error.message,
            });

            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }

    throw lastError;
}

function buildConnectionConfig() {
    return {
        host: databaseConfig.url,
        port: databaseConfig.port,
        user: databaseConfig.username || undefined,
        password: databaseConfig.password || undefined,
        multipleStatements: true,
    };
}

async function ensureItDatabaseExists(connection) {
    console.info('[IT_DB][INFO] Ensuring IT database exists', {
        database: IT_DATABASE_NAME,
    });

    await connection.query(
        `CREATE DATABASE IF NOT EXISTS \`${IT_DATABASE_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
}

async function ensureItTablesExist(connection) {
    console.info('[IT_DB][INFO] Ensuring IT tables exist');

    const statements = [
        // IT devices
        `
    CREATE TABLE IF NOT EXISTS it_devices (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      label VARCHAR(64) NOT NULL,
      owner VARCHAR(128) NOT NULL,
      type VARCHAR(128) NOT NULL,
      status ENUM('in_use', 'available', 'retired') NOT NULL DEFAULT 'in_use',
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_it_devices_owner (owner),
      KEY idx_it_devices_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
        // IT tickets
        `
    CREATE TABLE IF NOT EXISTS it_tickets (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      title VARCHAR(256) NOT NULL,
      owner VARCHAR(128) NOT NULL,
      status ENUM('open', 'in_progress', 'closed') NOT NULL DEFAULT 'open',
      priority ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'low',
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_it_tickets_status (status),
      KEY idx_it_tickets_priority (priority)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
    ];

    // eslint-disable-next-line no-restricted-syntax
    for (const sql of statements) {
        // eslint-disable-next-line no-await-in-loop
        await connection.query(sql);
    }
}

/**
 * Initialise the IT database schema if the IT module is enabled.
 *
 * @param {{ timeoutMs?: number, maxRetries?: number }} [options]
 * @returns {Promise<void>}
 */
export async function initializeItDatabase(options = {}) {
    const { timeoutMs = 15000, maxRetries = 3 } = options;

    // Preconditions: base database configuration must be valid.
    validateItDatabaseConfig();

    if (databaseConfig.database && databaseConfig.database !== IT_DATABASE_NAME) {
        console.warn('[IT_DB][WARN] DB_NAME does not match expected IT database', {
            configuredDatabase: databaseConfig.database,
            expectedDatabase: IT_DATABASE_NAME,
        });
    }

    console.info('[IT_DB][INFO] Starting IT database initialisation');

    const operation = async () => {
        const connectionConfig = buildConnectionConfig();
        let connection;

        try {
            connection = await mysql.createConnection(connectionConfig);

            await ensureItDatabaseExists(connection);
            await connection.query(`USE \`${IT_DATABASE_NAME}\``);
            await ensureItTablesExist(connection);

            console.info('[IT_DB][INFO] IT database initialised successfully', {
                database: IT_DATABASE_NAME,
            });
        } finally {
            if (connection) {
                try {
                    await connection.end();
                } catch {
                    // Safe to ignore close errors; connection is being discarded.
                }
            }
        }
    };

    try {
        await withTimeout(
            retryWithBackoff(operation, {
                attempts: maxRetries,
                baseDelayMs: 500,
            }),
            timeoutMs,
            'initializeItDatabase',
        );
    } catch (error) {
        console.error('[IT_DB][ERROR] Failed to initialise IT database', {
            code: error.code,
            message: error.message,
        });
        throw error;
    }
}

export default {
    initializeItDatabase,
};


