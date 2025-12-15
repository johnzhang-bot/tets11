/**
 * HR module database initialisation.
 *
 * Connects to the configured MySQL-compatible database server and ensures
 * that the `agilon_db` database and core HR tables exist before the HR
 * API is exposed.
 *
 * This module performs only schema-level operations and does not keep any
 * long‑lived connections open.
 */

import mysql from 'mysql2/promise';
import databaseConfig from '../databaseConfig.js';
import { validateHrDatabaseConfig } from './hr.schema.js';

const HR_DATABASE_NAME = 'agilon_db';

/**
 * Wrap a promise with a timeout so long‑running operations can be cancelled.
 *
 * @param {Promise<any>} promise - Operation to execute.
 * @param {number} timeoutMs - Timeout in milliseconds.
 * @param {string} label - Human‑readable label for logging.
 * @returns {Promise<any>}
 */
function withTimeout(promise, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error(
        `[HR_DB][TIMEOUT] Operation "${label}" exceeded ${timeoutMs}ms`
      );
      error.code = 'HR_DB_TIMEOUT';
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

/**
 * Generic retry helper with exponential backoff.
 *
 * @param {() => Promise<void>} operation - Async operation to execute.
 * @param {{ attempts: number, baseDelayMs: number }} options - Retry options.
 * @returns {Promise<void>}
 */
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
      console.warn('[HR_DB][WARN] Operation failed, will retry', {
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

/**
 * Build a minimal, non‑sensitive connection configuration from
 * the shared databaseConfig.
 *
 * @returns {import('mysql2/promise').ConnectionOptions}
 */
function buildConnectionConfig() {
  return {
    host: databaseConfig.url,
    port: databaseConfig.port,
    user: databaseConfig.username || undefined,
    password: databaseConfig.password || undefined,
    multipleStatements: true,
  };
}

/**
 * Create the `agilon_db` database if it does not already exist.
 *
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<void>}
 */
async function ensureHrDatabaseExists(connection) {
  console.info('[HR_DB][INFO] Ensuring HR database exists', {
    database: HR_DATABASE_NAME,
  });

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${HR_DATABASE_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
}

/**
 * Create the core HR tables required by the module.
 *
 * NOTE: These statements intentionally use IF NOT EXISTS so the
 * operation is idempotent and safe to run on every startup.
 *
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<void>}
 */
async function ensureHrTablesExist(connection) {
  console.info('[HR_DB][INFO] Ensuring HR tables exist');

  const statements = [
    // Employees
    `
    CREATE TABLE IF NOT EXISTS employees (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      firstName VARCHAR(128) NOT NULL,
      lastName VARCHAR(128) NOT NULL,
      email VARCHAR(256) NOT NULL,
      department VARCHAR(128) NOT NULL,
      position VARCHAR(128) NOT NULL,
      status ENUM('active', 'inactive', 'terminated', 'on_leave') NOT NULL DEFAULT 'active',
      hiredAt DATETIME NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY idx_employees_email (email),
      KEY idx_employees_department (department)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
    // Benefits
    `
    CREATE TABLE IF NOT EXISTS benefits (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(256) NOT NULL,
      type ENUM('medical', 'dental', 'vision', 'retirement', 'other') NOT NULL,
      description TEXT NULL,
      isActive TINYINT(1) NOT NULL DEFAULT 1,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_benefits_name (name),
      KEY idx_benefits_type (type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
    // Onboarding flows
    `
    CREATE TABLE IF NOT EXISTS onboarding_flows (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      employeeId INT UNSIGNED NOT NULL,
      position VARCHAR(128) NOT NULL,
      status ENUM('not_started', 'in_progress', 'completed', 'blocked') NOT NULL DEFAULT 'not_started',
      startedAt DATETIME NULL,
      completedAt DATETIME NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_onboarding_employee (employeeId),
      CONSTRAINT fk_onboarding_employee
        FOREIGN KEY (employeeId) REFERENCES employees(id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
    // Job postings / recruitment
    `
    CREATE TABLE IF NOT EXISTS job_postings (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      title VARCHAR(256) NOT NULL,
      department VARCHAR(128) NOT NULL,
      status ENUM('draft', 'active', 'closed', 'on_hold') NOT NULL DEFAULT 'draft',
      location VARCHAR(256) NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_job_postings_status (status),
      KEY idx_job_postings_department (department)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
    // Absences
    `
    CREATE TABLE IF NOT EXISTS absences (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      employeeId INT UNSIGNED NOT NULL,
      type ENUM('vacation', 'sick', 'unpaid', 'other') NOT NULL,
      status ENUM('requested', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'requested',
      startDate DATE NOT NULL,
      endDate DATE NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_absences_employee (employeeId),
      KEY idx_absences_status (status),
      CONSTRAINT fk_absences_employee
        FOREIGN KEY (employeeId) REFERENCES employees(id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `,
  ];

  // Run statements sequentially to make error reporting predictable.
  // eslint-disable-next-line no-restricted-syntax
  for (const sql of statements) {
    // eslint-disable-next-line no-await-in-loop
    await connection.query(sql);
  }
}

/**
 * Initialise the HR database schema if the HR module is enabled.
 *
 * This should be called once during backend startup, before the HR routes
 * are mounted.
 *
 * @param {{ timeoutMs?: number, maxRetries?: number }} [options]
 * @returns {Promise<void>}
 */
export async function initializeHrDatabase(options = {}) {
  const { timeoutMs = 15000, maxRetries = 3 } = options;

  // Preconditions: base database configuration must be valid.
  validateHrDatabaseConfig();

  if (databaseConfig.database && databaseConfig.database !== HR_DATABASE_NAME) {
    console.warn('[HR_DB][WARN] DB_NAME does not match expected HR database', {
      configuredDatabase: databaseConfig.database,
      expectedDatabase: HR_DATABASE_NAME,
    });
  }

  console.info('[HR_DB][INFO] Starting HR database initialisation');

  const operation = async () => {
    const connectionConfig = buildConnectionConfig();
    let connection;

    try {
      connection = await mysql.createConnection(connectionConfig);

      await ensureHrDatabaseExists(connection);
      await connection.query(`USE \`${HR_DATABASE_NAME}\``);
      await ensureHrTablesExist(connection);

      console.info('[HR_DB][INFO] HR database initialised successfully', {
        database: HR_DATABASE_NAME,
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
      'initializeHrDatabase'
    );
  } catch (error) {
    console.error('[HR_DB][ERROR] Failed to initialise HR database', {
      code: error.code,
      message: error.message,
    });
    throw error;
  }
}

export default {
  initializeHrDatabase,
};


