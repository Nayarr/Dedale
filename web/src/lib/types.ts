export type BuildingId = 'INFO' | 'RT' | 'CHIMIE' | 'GEA'
export type RoomState = 'free' | 'shared' | 'dnd' | 'occupied' | 'class'
export type PresenceMode = 'open' | 'dnd'

export interface Room {
  id: string
  building_id: BuildingId
  floor: number | null
  label: string | null
  bookable: boolean
}

export interface RoomStatus {
  room_id: string
  building_id: BuildingId
  floor: number | null
  status: RoomState
  class_module: string | null
  class_ends_at: string | null
  people: number
  dnd_until: string | null
  free_until: string | null
}

export interface FreeRoom {
  room_id: string
  building_id: BuildingId
  floor: number | null
  people: number
  free_until: string | null
}

export interface ClassRow {
  id: number
  room_id: string | null
  starts_at: string
  ends_at: string
  module: string
  kind: string | null
  cancelled: boolean
  promo_name?: string | null
}

export interface Presence {
  id: string
  user_id: string
  room_id: string
  mode: PresenceMode
  group_size: number
  note: string | null
  starts_at: string
  ends_at: string
  checked_in_at: string | null
  ended_at: string | null
  end_reason: 'left' | 'cancelled' | 'contested' | 'no_checkin' | null
}

export interface LivePresence extends Presence {
  display_name: string
  effective_end: string
}

export interface Report {
  id: number
  room_id: string
  kind: 'occupied' | 'empty'
  note: string | null
  created_at: string
  expires_at: string
}

export interface Announcement {
  id: number
  message: string
  level: 'info' | 'warning'
  starts_at: string
  ends_at: string | null
}

export interface Profile {
  id: string
  display_name: string
  dnd_banned_until: string | null
}
