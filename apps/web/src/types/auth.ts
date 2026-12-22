export interface AuthUser {
  id: string
  username: string
  /** Display name; missing while an older API version is running. */
  name?: string
  roleId: string
  roleName: string
  permissions: string[]
  zoneIds: string[]
  isSuperScope: boolean
  mustChangePassword: boolean
  /** Menu pages kept at the top, in order; missing while an older API version is running. */
  pinnedNavPaths?: string[]
}

export interface AuthResponse {
  accessToken: string
  user: AuthUser
}
