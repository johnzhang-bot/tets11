import { useEffect, useState, useCallback } from 'react'
import { loadConfig, type TemplateConfig } from '../config'

/**
 * Hook to load config file once on mount
 * Provides a reload function for manual updates when needed
 */
export const useConfigWatcher = () => {
    const [config, setConfig] = useState<TemplateConfig | null>(null)
    const [lastUpdate, setLastUpdate] = useState<number>(Date.now())

    // Load config function
    const reloadConfig = useCallback(async () => {
        const cfg = await loadConfig()
        setConfig(cfg)
        setLastUpdate(Date.now())
        return cfg
    }, [])

    useEffect(() => {
        // Load config once on mount
        reloadConfig()
    }, [reloadConfig])

    return { config, lastUpdate, reloadConfig }
}

