export type NavItem = { href: string; label: string; icon: string; admin?: boolean; mobile?: boolean }

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Train',
    items: [
      { href: '/overview', label: 'Overview', icon: 'overview', mobile: true },
      { href: '/practice', label: 'Practice', icon: 'practice', mobile: true },
      { href: '/challenges', label: 'Challenges', icon: 'challenges', mobile: true },
    ],
  },
  {
    section: 'Progress',
    items: [
      { href: '/analytics', label: 'Analytics', icon: 'analytics', mobile: true },
      { href: '/achievements', label: 'Achievements', icon: 'achievements' },
      { href: '/roadmap', label: 'Roadmap', icon: 'roadmap' },
    ],
  },
  {
    section: 'Account',
    items: [
      { href: '/profile', label: 'Profile', icon: 'profile' },
      { href: '/settings', label: 'Settings', icon: 'settings' },
      { href: '/admin', label: 'Admin', icon: 'admin', admin: true },
    ],
  },
]
