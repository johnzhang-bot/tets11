/**
 * Template configuration loader
 * Loads configuration from template_1_config.json
 */

export interface HeaderConfig {
    companyName: string
    logo: {
        url: string
        show: boolean
    }
    headerLinks: Array<{
        name: string
        path: string
        show: boolean
    }>
}

export interface DashboardConfig {
    calendar: {
        show: boolean
        showUpcomingEvents: boolean
    }
    analytics: {
        show: boolean
        showAddAnalytics: boolean
    }
    departments: {
        show: boolean
        showAddDepartments: boolean
    }
}

export interface ThemeConfig {
    primaryColor: string
    secondaryColor: string
    backgroundColor: string
    cardBackground: string
    textColor: string
    textSecondary: string
    borderColor: string
    accentPurple: string
    accentCyan: string
    accentGreen: string
    accentOrange: string
    accentPink: string
    borderRadius: string
    borderWidth: string
    lightDarkModeToggle: boolean
}

export interface ModuleConfig {
    name: string
    enabled?: boolean
    // Auth base URL (new key basicUrl; keep basicUser for backward compatibility)
    basicUrl?: string
    basicUser?: string
    company_id?: string | number
    testingAccount?: {
        email: string
        password: string
    }
}

export interface TemplateConfig {
    header: HeaderConfig
    theme: ThemeConfig
    dashboard: DashboardConfig
    defaultModules: ModuleConfig[]
}

/**
 * Load configuration with real-time updates
 */
export const loadConfig = async (): Promise<TemplateConfig> => {
    try {
        // Add cache busting to force reload every time
        const timestamp = new Date().getTime()
        const response = await fetch(`/template_1_config.json?t=${timestamp}`, {
            cache: 'no-cache',
            headers: {
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            }
        })
        
        if (response.ok) {
            const config = await response.json()
            // Only log on initial load or significant changes to reduce console noise
            // console.log('✅ Config loaded successfully:', config.header.companyName, 
            //            '| Nav:', config.header.headerLinks.map((l: any) => l.name).join(', '))
            return config
        } else {
            console.warn('Config file not found, using defaults')
        }
    } catch (error) {
        console.warn('Could not load config from parent, using defaults:', error)
    }

    // Default configuration if file not found
    return {
        header: {
            companyName: 'Agilon',
            logo: {
                url: '/logo.png',
                show: true
            },
            headerLinks: [
                { name: 'Dashboard', path: '/dashboard', show: true },
                { name: 'HR', path: '/hr', show: true },
                { name: 'Accounting', path: '/accounting', show: true },
                { name: 'R&D', path: '/rd', show: true },
                { name: 'IT', path: '/it', show: true },
                { name: 'Corporate Legal', path: '/corporate-legal', show: true }
            ]
        },
        theme: {
            primaryColor: '#8b5cf6',
            secondaryColor: '#06b6d4',
            backgroundColor: '#0a0a0a',
            cardBackground: '#1a1a1a',
            textColor: '#ffffff',
            textSecondary: '#9ca3af',
            borderColor: '#2a2a2a',
            accentPurple: '#8b5cf6',
            accentCyan: '#06b6d4',
            accentGreen: '#10b981',
            accentOrange: '#f59e0b',
            accentPink: '#ec4899',
            borderRadius: '12px',
            borderWidth: '1px',
            lightDarkModeToggle: false
        },
        dashboard: {
            calendar: {
                show: true,
                showUpcomingEvents: true
            },
            analytics: {
                show: true,
                showAddAnalytics: true
            },
            departments: {
                show: true,
                showAddDepartments: true
            }
        },
        defaultModules: [
            { name: 'authentication', enabled: true },
            { name: 'dashboard', enabled: true }
        ]
    }
}

