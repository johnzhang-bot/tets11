// express server for the modules backend
// This file is the central entrypoint where individual module routers (e.g. HR) are mounted.
import 'dotenv/config';
import express from 'express';
import bodyParser from 'body-parser';
import cors from 'cors';
import fs from 'fs';
import hrRouter from './HR/hr.routes.js';
import { initializeHrDatabase } from './HR/hr.databaseInit.js';
import itRouter from './IT/it.routes.js';
import { initializeItDatabase } from './IT/it.databaseInit.js';
const app = express();
/**
 * Global middleware
 * - CORS
 * - JSON parsing
 * - Basic request logging
 */
app.use(cors());
app.use(bodyParser.json());
app.use((req, _res, next) => {
    // Basic, non-sensitive request log
    console.info('[MODULES_BACKEND][INFO]', {
        method: req.method,
        path: req.path,
    });
    next();
});
/**
 * Health check for the modules backend.
 */
app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
});
/**
 * Load modules backend configuration from template_1_config.json.
 * Only non-sensitive data is read, and missing/invalid config fails closed (modules disabled).
 */
const loadModulesBackendConfig = () => {
    try {
        // Resolve config path relative to this module in ESM-safe way
        const configUrl = new URL('../public/template_1_config.json', import.meta.url);
        const configPath = configUrl.pathname;
        if (!fs.existsSync(configPath)) {
            console.warn('[MODULES_BACKEND][WARN] Config file not found, no modules will be enabled');
            return [];
        }
        const raw = fs.readFileSync(configPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.modulesBackend)) {
            console.warn('[MODULES_BACKEND][WARN] modulesBackend config is missing or not an array');
            return [];
        }
        return parsed.modulesBackend;
    }
    catch (error) {
        console.error('[MODULES_BACKEND][ERROR] Failed to load modulesBackend config', {
            message: error.message,
        });
        return [];
    }
};
const startServer = async () => {
    const modulesBackendConfig = loadModulesBackendConfig();
    /**
     * Mount HR module routes under /api/hr only when enabled in template_1_config.json.
     * When enabled, initialise the HR database (agilon_db) and tables before exposing the API.
     */
    const isHrEnabled = modulesBackendConfig.some((entry) => entry.name === 'hr' && entry.enabled === true);
    if (isHrEnabled) {
        try {
            await initializeHrDatabase();
            app.use('/api/hr', hrRouter);
            console.info('[MODULES_BACKEND][INFO] HR module enabled at /api/hr');
        }
        catch (error) {
            console.error('[MODULES_BACKEND][ERROR] Failed to initialise HR module', {
                message: error.message,
                code: error.code,
            });
            // Fail closed: do not start server in a partially initialised state.
            process.exitCode = 1;
            return;
        }
    }
    else {
        console.info('[MODULES_BACKEND][INFO] HR module disabled by config');
    }
    /**
     * Mount IT module routes under /api/it only when enabled in template_1_config.json.
     * This module currently serves static data suitable for a very small company.
     */
    const isItEnabled = modulesBackendConfig.some((entry) => entry.name === 'it' && entry.enabled === true);
    if (isItEnabled) {
        try {
            await initializeItDatabase();
            app.use('/api/it', itRouter);
            console.info('[MODULES_BACKEND][INFO] IT module enabled at /api/it');
        }
        catch (error) {
            console.error('[MODULES_BACKEND][ERROR] Failed to initialise IT module', {
                message: error.message,
                code: error.code,
            });
            // Fail closed: do not start server in a partially initialised state.
            process.exitCode = 1;
            return;
        }
    }
    else {
        console.info('[MODULES_BACKEND][INFO] IT module disabled by config');
    }
    /**
     * Global error handler for all modules.
     * Ensures structured error responses and avoids leaking sensitive details.
     * This must be registered after all route and middleware registrations.
     */
    app.use(
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        (err, _req, res, _next) => {
            console.error('[MODULES_BACKEND][ERROR]', {
                message: err.message,
            });
            res.status(500).json({
                error: 'Internal server error',
            });
        });
    const PORT = 3008;
    app.listen(PORT, () => {
        console.log(`Modules backend server is running on port ${PORT}`);
    });
};
startServer().catch((error) => {
    console.error('[MODULES_BACKEND][ERROR] Unhandled error during startup', {
        message: error.message,
        code: error.code,
    });
    process.exitCode = 1;
});
