// Database configuration for modules backend
// Uses environment variables to avoid hard-coded credentials.

const databaseConfig = {
    url: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USER ?? '',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? '',
};

export default databaseConfig;
